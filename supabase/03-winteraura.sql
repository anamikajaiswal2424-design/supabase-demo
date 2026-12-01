-- Run 01 and 02 first. Existing receipt and Meta outbox data is preserved.
begin;
create table if not exists public.winteraura_reference_state (
  singleton boolean primary key default true check(singleton),
  last_reference integer check(last_reference between 9999 and 99999)
);
insert into public.winteraura_reference_state(singleton,last_reference) values(true,null) on conflict do nothing;
create table if not exists public.winteraura_store_orders (
 txnid text primary key check(txnid ~ '^[0-9]{5}$'),
 "tokenHash" text not null check("tokenHash" ~ '^[a-f0-9]{64}$'),
 address jsonb not null, lines jsonb not null, subtotal numeric(14,2) not null,
 "offerSavings" numeric(14,2) not null, amount numeric(14,2) not null check(amount>0),
 "offerEndsAt" timestamptz, status text not null default 'pending' check(status in ('pending','paid')),
 "createdAt" timestamptz not null default now(), "expiresAt" timestamptz not null,
 "updatedAt" timestamptz not null default now(), "paidAt" timestamptz,
 "transactionId" text unique references public.transactions("orderId"), utr text not null default '',
 "pixelId" text not null check("pixelId" ~ '^[0-9]{5,30}$'), "userData" jsonb not null,
 "sourceUrl" text not null, "metaEnabled" boolean not null default true
);
create index if not exists winteraura_orders_phone_idx on public.winteraura_store_orders((address->>'phone'),"createdAt");
create index if not exists winteraura_orders_pending_idx on public.winteraura_store_orders(status,"pixelId","expiresAt");
create index if not exists winteraura_orders_paid_idx on public.winteraura_store_orders("paidAt") where status='paid';
create table if not exists public.winteraura_offer_sessions (_id text primary key,"startedAt" timestamptz not null,"offerEndsAt" timestamptz not null,"deleteAfter" timestamptz not null);
create index if not exists winteraura_offer_expiry_idx on public.winteraura_offer_sessions("deleteAfter");
create table if not exists public.winteraura_product_view_sessions (_id text primary key,handle text not null,"lastSeen" timestamptz not null,"expiresAt" timestamptz not null);
create index if not exists winteraura_view_idx on public.winteraura_product_view_sessions(handle,"lastSeen");
create index if not exists winteraura_view_expiry_idx on public.winteraura_product_view_sessions("expiresAt");
alter table public.winteraura_reference_state enable row level security;
alter table public.winteraura_store_orders enable row level security;
alter table public.winteraura_offer_sessions enable row level security;
alter table public.winteraura_product_view_sessions enable row level security;
revoke all on public.winteraura_reference_state,public.winteraura_store_orders,public.winteraura_offer_sessions,public.winteraura_product_view_sessions from public,anon,authenticated;
grant select,insert,update,delete on public.winteraura_reference_state,public.winteraura_store_orders,public.winteraura_offer_sessions,public.winteraura_product_view_sessions to service_role;
-- Do not guess missing/invalid receipt timestamps. Local timestamps use IST.
create or replace function public.winteraura_payment_time(p_text text) returns timestamptz
language plpgsql stable security invoker set search_path='' set timezone='Asia/Kolkata' as $$
declare v text:=btrim(p_text);
begin
 if v ~ '^[0-9]{13}$' then return to_timestamp(v::numeric/1000); end if;
 if v ~ '^[0-9]{10}$' then return to_timestamp(v::numeric); end if;
 if v ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}(:?[0-9]{2})?)?$' then return v::timestamptz; end if;
 return null;
 exception when others then return null;
end $$;
create or replace function public.winteraura_create_checkout(p_checkout jsonb,p_token_hash text,p_meta jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare n integer; code text; t timestamptz:=clock_timestamp(); r public.winteraura_store_orders%rowtype;
begin
 -- Global allocator lock protects rate limit, allocation and order insertion together.
 select last_reference into n from public.winteraura_reference_state where singleton for update;
 if n is null then raise exception 'Initialize reference counter from verified historical high-water mark before enabling checkout'; end if;
 if (select count(*) from public.winteraura_store_orders o where o.address->>'phone'=p_checkout->'address'->>'phone' and o."createdAt">=t-interval '1 hour')>=6 then raise exception 'Checkout rate limit' using errcode='J4290'; end if;
 loop
  n:=n+1; if n>99999 then raise exception 'Five-digit reference pool exhausted'; end if; code:=n::text;
  exit when not exists(select 1 from public.transactions x where x.comment=code or x."claimedOrderId"=code)
   and not exists(select 1 from public.winteraura_store_orders o where o.txnid=code)
   and not exists(select 1 from public.meta_purchase_outbox o where o.website_order_id=code or (o.pixel_id=p_meta->>'pixelId' and o.event_id=code));
 end loop;
 update public.winteraura_reference_state set last_reference=n where singleton;
 insert into public.winteraura_store_orders(txnid,"tokenHash",address,lines,subtotal,"offerSavings",amount,"offerEndsAt","createdAt","expiresAt","updatedAt","pixelId","userData","sourceUrl","metaEnabled")
 values(code,p_token_hash,p_checkout->'address',p_checkout->'lines',(p_checkout->>'subtotal')::numeric,(p_checkout->>'offerSavings')::numeric,(p_checkout->>'amount')::numeric,(p_checkout->>'offerEndsAt')::timestamptz,t,t+interval '24 hours',t,p_meta->>'pixelId',coalesce(p_meta->'userData','{}'::jsonb),p_meta->>'sourceUrl',coalesce((p_meta->>'enabled')::boolean,false)) returning * into r;
 return jsonb_build_object('txnid',r.txnid,'createdAt',r."createdAt",'expiresAt',r."expiresAt");
end $$;
-- One transaction, one order, one outbox item; a verified receipt must match exact note and amount.
create or replace function public.winteraura_confirm_order(p_reference text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare o public.winteraura_store_orders%rowtype; r public.transactions%rowtype; ids text[]; event_at timestamptz; event_payload jsonb; q public.meta_purchase_outbox%rowtype;
begin
 select * into o from public.winteraura_store_orders where txnid=p_reference for update;
 if not found then return jsonb_build_object('status','pending'); end if;
 if o.status='paid' then
  select * into q from public.meta_purchase_outbox where transaction_id=o."transactionId";
  return jsonb_build_object('status','success','utr',o.utr,'paidAt',o."paidAt",'metaState',q.state);
 end if;
 select array_agg(x."orderId") into ids from (select t."orderId" from public.transactions t
  where t.source='paytm_listener_v2' and t.status='SUCCESS' and t.amount=o.amount and t.comment=o.txnid and (t."claimedOrderId" is null or t."claimedOrderId"=o.txnid)
  and public.winteraura_payment_time(t."orderCreatedTime")>=(date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
  and public.winteraura_payment_time(t."orderCreatedTime")>=o."createdAt"-interval '1 second'
  and public.winteraura_payment_time(t."orderCreatedTime")<=least(o."expiresAt",now())
  limit 2 for update) x;
 if coalesce(cardinality(ids),0)<>1 then return jsonb_build_object('status','pending'); end if;
 update public.transactions t set "claimedOrderId"=o.txnid where t."orderId"=ids[1] and t.status='SUCCESS' and t.amount=o.amount and t.comment=o.txnid and (t."claimedOrderId" is null or t."claimedOrderId"=o.txnid) returning * into r;
 if not found then return jsonb_build_object('status','pending'); end if;
 event_at:=public.winteraura_payment_time(r."orderCreatedTime");
 if o."metaEnabled" then
  event_payload:=jsonb_build_object('event_name','Purchase','event_id',o.txnid,'event_time',floor(extract(epoch from event_at))::bigint,'action_source','website','event_source_url',o."sourceUrl",'user_data',o."userData",'custom_data',jsonb_build_object('currency','INR','value',o.amount,'order_id',o.txnid));
  insert into public.meta_purchase_outbox(transaction_id,website_order_id,pixel_id,event_id,event_time,payload,state)
  values(r."orderId",o.txnid,o."pixelId",o.txnid,event_at,event_payload,case when o."userData"='{}'::jsonb or event_at<now()-interval '47 hours' then 'review' else 'pending' end)
  on conflict(transaction_id) do nothing;
  select * into q from public.meta_purchase_outbox where transaction_id=r."orderId";
  if q.website_order_id<>o.txnid or q.pixel_id<>o."pixelId" or q.event_id<>o.txnid or q.payload->'custom_data'->>'value' is distinct from event_payload->'custom_data'->>'value' then raise exception 'Existing Meta event differs; manual reconciliation required'; end if;
 end if;
 update public.winteraura_store_orders set status='paid',"paidAt"=event_at,"transactionId"=r."orderId","updatedAt"=now() where txnid=o.txnid;
 return jsonb_build_object('status','success','utr','','paidAt',event_at,'metaState',q.state);
end $$;
-- Cron finds real imported receipts even when the customer never visits Thank You.
create or replace function public.winteraura_pending_paid_references(p_pixel text,p_limit integer default 100) returns table(txnid text)
language sql security invoker set search_path='' as $$
 select o.txnid from public.winteraura_store_orders o where o.status='pending' and o."pixelId"=p_pixel and o."metaEnabled"
 and o."createdAt">=now()-interval '7 days'
 and exists(select 1 from public.transactions t where t.source='paytm_listener_v2' and t.comment=o.txnid and t.amount=o.amount and t.status='SUCCESS' and (t."claimedOrderId" is null or t."claimedOrderId"=o.txnid)
 and public.winteraura_payment_time(t."orderCreatedTime")>=(date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
  and public.winteraura_payment_time(t."orderCreatedTime")>=o."createdAt"-interval '1 second' and public.winteraura_payment_time(t."orderCreatedTime")<=least(o."expiresAt",now()))
 order by o."createdAt" limit greatest(0,least(p_limit,100));
$$;
-- Same shared outbox lease as the listener; keep the listener's current-IST-day RPC unchanged.
-- Website only recovers current IST day receipts.
create or replace function public.winteraura_claim_meta_purchase(p_pixel text)
returns setof public.meta_purchase_outbox language sql security invoker set search_path='' as $$
 with candidate as (
 select o.transaction_id from public.meta_purchase_outbox o join public.transactions t on t."orderId"=o.transaction_id
 join public.winteraura_store_orders j on j.txnid=o.website_order_id and j."transactionId"=o.transaction_id
 where o.pixel_id=p_pixel and t.source='paytm_listener_v2' and t.status='SUCCESS' and t.amount>0 and t."claimedOrderId"=o.website_order_id
 and t.amount=(o.payload->'custom_data'->>'value')::numeric
 and o.event_time>=(date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') and o.event_time<=now() and o.attempts<12 and o.next_attempt<=now()
 and (o.state='pending' or (o.state='sending' and o.lease_until<now()))
 order by (o.event_time >= (date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')) desc,o.event_time
 limit 1 for update of o skip locked
 ) update public.meta_purchase_outbox o set state='sending',attempts=o.attempts+1,lease_until=now()+interval '2 minutes',lease_token=gen_random_uuid()
 from candidate c where o.transaction_id=c.transaction_id returning o.*;
$$;
create or replace function public.winteraura_cleanup() returns void language sql security invoker set search_path='' as $$
 delete from public.winteraura_product_view_sessions where "expiresAt"<now();
 delete from public.winteraura_offer_sessions where "deleteAfter"<now();
 update public.meta_purchase_outbox o set state='review',last_error='Automatic retry window expired or retry limit reached; reconcile manually',lease_token=null,lease_until=null
 where (o.event_time<(date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') or o.attempts>=12) and (o.state='pending' or (o.state='sending' and o.lease_until<now()))
 and exists(select 1 from public.winteraura_store_orders j where j.txnid=o.website_order_id and j."transactionId"=o.transaction_id);
$$;
revoke all on function public.winteraura_payment_time(text),public.winteraura_create_checkout(jsonb,text,jsonb),public.winteraura_confirm_order(text),public.winteraura_pending_paid_references(text,integer),public.winteraura_claim_meta_purchase(text),public.winteraura_cleanup() from public,anon,authenticated;
grant execute on function public.winteraura_payment_time(text),public.winteraura_create_checkout(jsonb,text,jsonb),public.winteraura_confirm_order(text),public.winteraura_pending_paid_references(text,integer),public.winteraura_claim_meta_purchase(text),public.winteraura_cleanup() to service_role;
commit;

-- Preserve successful receipt facts on repeated polling.
create or replace function public.winteraura_preserve_receipt() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='SUCCESS' and (old.source='paytm_listener_v2' or old."claimedOrderId" is not null) then
 new.source:=old.source; new.status:=old.status; new.amount:=old.amount; new.comment:=old.comment; new."orderCreatedTime":=old."orderCreatedTime";
 end if;
 return new;
end $$;
drop trigger if exists winteraura_preserve_receipt on public.transactions;
create trigger winteraura_preserve_receipt before update on public.transactions for each row execute function public.winteraura_preserve_receipt();

-- The new RDP worker calls the authenticated website reporter; retire the legacy generic claim endpoint.
revoke execute on function public.claim_meta_purchase(text) from service_role;
