# WinterAura + Paytm Listener — Supabase FINAL setup

Both packages must use ONE dedicated Supabase project for this website and its actual receiving merchant account. Do not mix unrelated merchant profiles or independently allocated five-digit references. No MongoDB runtime dependency remains. All tests here are local/mocked; live database SQL, Paytm, Vercel and Meta acceptance still require testing.

## 1. Before cutover
Back up MongoDB `store_orders`, `transactions`, `payment_comment_counters`, `meta_purchase_orders` including sent event IDs and existing claims. Disable old checkout and stop old listener/reporters. Reconcile outstanding orders and today's historical Meta sent ledger before switching; this delivery does NOT import old MongoDB orders or replay old campaigns. Existing checkout tokens will not validate in an empty Supabase order table. Do not delete the backup. Uncertain old events must not be replayed. Prefer a new dedicated Supabase project unless existing records have been audited.

## 2. Supabase SQL
Supabase Dashboard > New Project (or dedicated audited project) > SQL Editor > New Query. Run website ZIP `supabase/01-listener.sql`, `02-recovery.sql`, then `03-winteraura.sql` in that order. Do not run DROP/TRUNCATE against data. The final file disables the old generic recovery RPC: the new listener calls the website reporter instead. Tables: transactions, winteraura_store_orders, winteraura_reference_state, winteraura_offer_sessions, winteraura_product_view_sessions, meta_purchase_outbox. Only server-side secret keys may access the tables.

Initialize reference counter BEFORE enabling payments. Original Mongo counter document `_id: five_digit_payment_comment` in `payment_comment_counters` has last allocated reference `9999 + sequence`. Compare with all previous issued references, receipt comments, and Meta event IDs; use the verified maximum. Only use 9999 for a genuinely new reference namespace with no historical issued references. Example TEMPLATE (replace 9999 if there is history):

```sql
update public.winteraura_reference_state set last_reference=9999 where singleton and last_reference is null;
```
Never reset an initialized counter or reuse old reference IDs. If exhausted at 99999, redesign the reference scheme before further payments.

## 3. Vercel
Project > Settings > Environment Variables (Production): add SUPABASE_URL (Dashboard > Connect > Project URL), SUPABASE_SECRET_KEY (Project Settings > API Keys > Secret keys). Retain actual existing PAYTM_UPI_ID, META_PIXEL_ID, META_CAPI_ACCESS_TOKEN, CRON_SECRET, and merchant name. PUBLIC_BASE_URL should be the actual HTTPS storefront. Set PAYMENT_ENABLED=false initially. Deploy website source. Only remove old MONGODB_URI after successful cutover. Per-minute Vercel cron is retained; it requires a compatible plan. RDP can also call the same authenticated /api/report-purchases endpoint every 30 seconds, independently of Chrome.

## 4. RDP
Install Node 22 recommended. Stop/delete ONLY the old Paytm PM2 processes that you actually use, e.g. `pm2 delete listener-1`; if old listener-2/3/4 are running for this project, delete them too. Preserve other PM2 apps. Extract new listener ZIP, open CMD in its folder, copy `.env.example` to `.env`, edit privately. Same SUPABASE_URL and SUPABASE_SECRET_KEY as Vercel. PAYTM_AMOUNT_UNIT must be confirmed using actual Paytm response and a known receipt; set `paise` if e.g. 29900 represents ₹299, or `rupees` if 299 represents ₹299. Empty or invalid unit deliberately rejects receipts. Do not guess; mixed field units require source-specific parsing. Set WEBSITE_RECOVERY_URL to actual deployed HTTPS storefront and CRON_SECRET equal to Vercel. Set WEBSITE_RECOVERY_ENABLED=true only after safe cutover and historical reconciliation. No Meta token needed on RDP. 

```cmd
npm install
npm test
pm2 start ecosystem.config.js --update-env
pm2 save
pm2 logs listener-1
```
Default PM2 runs listener-1, using existing C:\chrome-debug profile. To choose another verified profile, set `PAYTM_LISTENER_PROFILE=listener-2` in CMD before starting PM2. Do not run different merchant profiles into one database. `npm run listener` is an alternative single foreground process; don't run it simultaneously with PM2 for the same profile.

## 5. Verify before enabling production
Use staging or a controlled authorized checkout. First check actual receipt timestamp and units. Test unmatched, wrong amount and failed payments remain pending. For a genuine payment, check `transactions` (source paytm_listener_v2, status SUCCESS, exact amount/note/time), `winteraura_store_orders` (paid), `meta_purchase_outbox` (one row with actual event ID and state sent after Meta acceptance). Repeat checkout verification and reporter; sent row remains sent. Test closing checkout before returning: reporter should confirm automatically. No test payments are sent by unit tests. Only enable PAYMENT_ENABLED=true when verified. Keep a rollback plan.

## Behavior and limits
Paytm scan requests only the current IST calendar day (00:00 inclusive to next 00:00 exclusive; no future timestamps accepted); filter actual `orderCreatedTime` again before storing. Missing or invalid timestamp and unverified amounts are rejected. Failed/pending receipts may be stored for audit, never generate Purchase. Only matched genuine SUCCESS receipt and exact note/amount within checkout validity can claim a purchase. Database unique keys and leases coordinate retries; Meta Purchase is server-only, with original checkout reference as stable event ID. No browser Meta Purchase call remains; other tracking is retained. Old receipts and old unsent events are not automatically replayed; if today ends before recovery succeeds, the event goes to manual review. Meta network acceptance/deduplication and campaign performance are not guaranteed. The listener retains 10-second normal polling and 150-second authenticated dashboard refresh, uses backoff for temporary HTTP failures and honors 429, and restarts/reopens Chrome if available. The intrusive login overlay was removed. A valid existing session can resume automatically; Paytm-required password/OTP must be completed normally. HTTP 500 or expired sessions cannot be eliminated by client code. No live tests were performed.
