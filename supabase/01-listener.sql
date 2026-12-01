create table if not exists public.transactions (
  "orderId" text primary key,
  "merchantTransId" text not null default '',
  "bizOrderId" text not null default '',
  amount numeric(14,2) not null default 0,
  comment text not null default '',
  "orderCreatedTime" text not null,
  "customerName" text not null default 'Customer',
  status text not null default 'UNKNOWN',
  "payMode" text not null default 'UPI',
  source text not null default 'paytm_listener',
  "ingestSynced" boolean not null default false,
  processed boolean not null default true,
  "lastSeenAt" timestamptz not null default now(),
  "createdAt" timestamptz not null default now(),
  "claimedOrderId" text unique
);
create index if not exists transactions_reference_idx on public.transactions ("merchantTransId", "orderCreatedTime");
create index if not exists transactions_comment_idx on public.transactions (comment, status, amount);
alter table public.transactions enable row level security;
revoke all on public.transactions from anon, authenticated;
grant select, insert, update on public.transactions to service_role;
-- Atomically claim an explicitly identified transaction for one website order.
-- Backend must first match the expected payment reference and verify the merchant account.
create or replace function public.claim_payment(p_transaction_id text, p_reference text, p_amount numeric, p_website_order text)
returns setof public.transactions language sql security invoker set search_path = '' as $$
  update public.transactions t set "claimedOrderId" = p_website_order
  where t."orderId" = p_transaction_id and t.status = 'SUCCESS'
    and p_amount > 0 and t.amount = p_amount
    and p_reference <> '' and t.comment = p_reference
    and p_website_order <> '' and (t."claimedOrderId" is null or t."claimedOrderId" = p_website_order)
  returning t.*;
$$;
revoke all on function public.claim_payment(text,text,numeric,text) from public, anon, authenticated;
grant execute on function public.claim_payment(text,text,numeric,text) to service_role;
