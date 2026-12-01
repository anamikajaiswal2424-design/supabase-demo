# WinterAura — mobile-first clothing store

Production-oriented source-code handoff for an Indian mobile clothing storefront, adapted from the supplied `kitchenhomepage-main(1).zip` payment helpers. **Vercel is not required:** this repository has its own Node.js HTTP server, and a `render.yaml` for deployment to a Git-connected Node host. The site was not deployed to the suspended Vercel account.

## Pages and design

- `/` — small clean banner, two-column lazy-loading Shopify product grid, price/MRP, Add to Cart.
- `/product/:handle` — un-cropped images (`object-fit: contain`), original rich product descriptions, available S–4XL sizes, price/MRP, eight product suggestions, sticky mobile **Add to Cart + Buy Now** buttons in white and black.
- `/cart`, `/address`, `/summary` — functional mobile cart, quantities, delivery address and order summary, black/white sticky bottom buttons.
- `/payment` — default PhonePe, Paytm and QR; native deep links and prefilled amount plus five-digit payment note.
- `/PaymentConfirmation?transactionId=NNNNN` and `/thank-you` — server-rechecked status, verified receipt, no Purchase event for unconfirmed URLs.
- `/about`, `/contact`, `/privacy`, `/returns`, `/shipping`, `/terms` — editable static informational pages. **You must fill in your real business details and terms before advertising or taking payments.**
- `/robots.txt`, `/sitemap.xml` — generated dynamically using your actual `PUBLIC_BASE_URL` by `server.js`. Sitemap includes Shopify products when reachable, otherwise public store/policy pages.

## Run on a Node.js host (Render, Railway, VPS)

```bash
npm install
npm test
npm run build
npm start
```

Open `http://localhost:3000`. Host requires Node.js 20+ and outbound network access to Shopify and Supabase; HTTPS must be enabled by the production hosting provider. This is a plain Node server and needs no Vercel service. `render.yaml` is included to connect this repo to Render from GitHub; it sets payments disabled initially.

**GitHub Pages alone cannot run Node functions, verify Supabase transactions, or securely process payments.** Deploy this GitHub repository on a compatible application host, not just a static-page host. No host or GitHub repo has been created or deployed automatically by these files.

## Environment variables

Set these on the deployment host dashboard. Use `.env.example` as a reference and put local secrets into ignored `.env.local`, loading them with your preferred local environment loader. `node server.js` reads `process.env`, it **does not** automatically import `.env` files.

| Name | Required | Example / purpose |
|---|---|---|
| `NODE_ENV` | Production | `production` |
| `PORT` | Optional | `3000`, host usually supplies |
| `PUBLIC_BASE_URL` | Production | `https://your-real-domain.com` (for sitemap/robots), **not** old Vercel domain |
| `PAYMENT_ENABLED` | Yes | `false` by default. Only use `true` after real receipt importer is verified |
| `PAYTM_UPI_ID` | Before enabling payments | Your receiving UPI VPA, e.g. `seller@bank` |
| `PAYTM_MERCHANT_NAME` | Before enabling payments | Your verified business name |
| `PHONEPE_MERCHANT_NAME` | Optional | Merchant name in PhonePe link, defaults to Paytm name |
| `SUPABASE_URL and SUPABASE_SECRET_KEY` | Before enabling payments | Secret database connection string; **never commit it** |
| `PAYTM_MID` | Not needed for Mongo verification | Reserved from ZIP for future Paytm integrations; not used by current verification |
| `PAYTM_ENV` | Optional | Reserved (`production` or `test`) |
| `GOOGLE_TAG_ID` | Optional | Google tag ID like `AW-...` |
| `GOOGLE_ADS_PURCHASE_SEND_TO` | Optional | Confirmed purchase conversion label like `AW-.../LABEL` |
| `META_PIXEL_ID` | Optional | Purchase fires only when a Pixel library is separately initialized |

**Example**: On Render, connect this GitHub repository, use a Node Web Service (`npm install --omit=dev && npm run build` then `npm start`), set above environment values and your custom HTTPS domain. Payment endpoints safely respond unavailable while `PAYMENT_ENABLED` is not `true`.

## Payment flow and verification — important

The included flow is based on the supplied ZIP's **PhonePe native COLLECT**, **Paytm cash_wallet**, **UPI/QR**, and **five-digit payment comment** pattern. A complete checkout generates and stores an order with an unpredictable payment token, server-calculated product total (never client price), shipping address, reference, and order state in Supabase `paytm_db.store_orders`.

`/api/verify-payment` checks `paytm_db.transactions` for exactly one imported record with `status=SUCCESS`, the **same five-digit payment comment** (`remark` fallback only if comment is missing), exact amount, and a receipt not claimed by another order. It atomically claims the receipt then marks the order paid. The app polls approximately every two seconds and sends the shopper to the Thank You page after verification. Reloading the Thank You URL with a forged `status=success` does **not** mark an order successful.

**The supplied ZIP did not contain the payment-receipt importer or authenticated Paytm/PhonePe server-to-server status-check credentials.** Your **existing and trusted external importer must write actual confirmed bank transactions to the same Supabase database**. The UPI deep links are only payment initiation; a callback or success indication from the browser cannot verify that money arrived. Until that importer is working, keep payments disabled to avoid receiving funds with no usable confirmation. The historic Paytm intent carries a static `sign` field from the ZIP; app support for your particular VPA must be tested, and it is not a gateway-authentication signature.

The entire codebase never requires a UPI PIN. No Supabase connection string is sent to the browser. Receipt data and customer address are stored on the order in Supabase and should be handled according to your finalized privacy/retention policy.

## Analytics

Optional Google Ads `conversion` event is emitted only after **successful API verification** and includes `transaction_id`/value/currency. Local dedup avoids duplicate conversion requests on refresh. The code does **not** count Proceed to Pay as a Purchase, and no URL query parameter alone triggers a purchase. Google/Meta IDs are public tags, not private credentials.

## Website / policy launch checklist

Read [SITE_LAUNCH_CHECKLIST.md](SITE_LAUNCH_CHECKLIST.md) and complete all checkboxes. Google Ads approval is not guaranteed by the presence of policy pages, sitemap, or robots.txt. **Do not point ads at a test/incomplete storefront.** All crawlers and ordinary customers must see the same content; no cloaking, bot redirects, or status tricks.

## Source layout

```
index.html               Frontend shell
src/store.js             Home, product, cart, checkout, payments and Thank You
src/styles.css           Mobile-first white/black design
api/*.js                 Shopify catalog and payment endpoints (serverless compatible)
lib/*.js                 Server-side product pricing, Supabase and payment verification
server.js                Node production web server and dynamic SEO endpoints
render.yaml              Example Git-connected Node deployment
about.html ...           Public policy pages
robots.txt sitemap.xml   Minimal static fallbacks; Node serves dynamic versions
.env.example             Environment variable names and safe placeholders
SITE_LAUNCH_CHECKLIST.md Mandatory merchant-specific completion tasks
tests/                  Payment and routing tests
```

`npm test` runs local tests without sending money. Authorized real transactions and receipt-importer health are still necessary before commercial launch.
