-- Run after setup.sql. Only the trusted website backend may enqueue verified purchases.
create table if not exists public.meta_purchase_outbox (
 transaction_id text primary key references public.transactions("orderId"),
 website_order_id text not null unique,
 pixel_id text not null check (pixel_id ~ '^[0-9]+$'),
 event_id text not null check (length(event_id)>0),
 event_time timestamptz not null,
 payload jsonb not null,
 state text not null default 'pending' check (state in ('pending','sending','sent','review')),
 attempts integer not null default 0,
 next_attempt timestamptz not null default now(),
 lease_until timestamptz,
 lease_token uuid,
 sent_at timestamptz,
 last_error text,
 unique(pixel_id,event_id)
);
alter table public.meta_purchase_outbox enable row level security;
revoke all on public.meta_purchase_outbox from public, anon, authenticated;
grant select,insert,update on public.meta_purchase_outbox to service_role;
create or replace function public.claim_meta_purchase(p_pixel text)
returns setof public.meta_purchase_outbox language sql security invoker set search_path='' as $$
 with candidate as (
 select o.transaction_id from public.meta_purchase_outbox o join public.transactions t on t."orderId"=o.transaction_id
 where o.pixel_id=p_pixel and t.status='SUCCESS' and t.amount>0 and t."claimedOrderId"=o.website_order_id
 and o.event_time >= (date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')
 and o.event_time < ((date_trunc('day',now() at time zone 'Asia/Kolkata') + interval '1 day') at time zone 'Asia/Kolkata')
 and o.event_time <= now() and o.attempts<12 and o.next_attempt<=now()
 and (o.state='pending' or (o.state='sending' and o.lease_until<now()))
 order by o.event_time limit 1 for update of o skip locked
 ) update public.meta_purchase_outbox o set state='sending',attempts=o.attempts+1,lease_until=now()+interval '2 minutes',lease_token=gen_random_uuid()
 from candidate c where o.transaction_id=c.transaction_id returning o.*;
$$;
revoke all on function public.claim_meta_purchase(text) from public, anon, authenticated;
grant execute on function public.claim_meta_purchase(text) to service_role;
