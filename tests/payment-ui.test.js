import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const storeSource = await readFile(new URL('../src/store.js', import.meta.url), 'utf8');
const stylesSource = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const indexSource = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const logoSource = await readFile(new URL('../assets/winteraura-logo.svg', import.meta.url), 'utf8');

test('WinterAura logo and poster-style hero banner are wired into the storefront', () => {
  assert.match(indexSource, /assets\/winteraura-logo\.svg/);
  assert.match(indexSource, /class="footer-logo"/);
  assert.match(logoSource, /WinterAura black mountain wordmark/);
  assert.match(logoSource, /#111111/);
  assert.match(logoSource, />WinterAura<\/text>/);
  assert.match(storeSource, /assets\/winteraura-home-banner-v2\.png/);
  assert.match(storeSource, /eight homepage products/);
  assert.match(stylesSource, /\.poster-hero/);
  assert.match(stylesSource, /aspect-ratio:25\/32/);
});

test('home collections follow the reference storefront product order', () => {
  const newDropOrder = [
    'landscape-jacquard-padded-jacket-men',
    'house-of-jackets-modern-contrast-panel-bomber-jacket',
    'house-of-jackets-trendy-relaxed-fit-printed-winter-jacket',
    'house-of-jackets-trendy-jacquard-printed-padded-jacket'
  ];
  const hotSellingOrder = [
    'valence-heritage-knit',
    'marseille-classic-wool-cardigan',
    'kingswell-classic-shearling-jacket',
    'huxley-classic-fleece-jacket'
  ];
  for (const order of [newDropOrder, hotSellingOrder]) {
    let cursor = -1;
    for (const handle of order) {
      const next = storeSource.indexOf(`'${handle}'`, cursor + 1);
      assert.ok(next > cursor, `${handle} should appear in the configured sequence`);
      cursor = next;
    }
  }
  assert.match(storeSource, /sortHomeProducts\(products\.filter/);
});

test('product card titles wrap fully instead of being cut off', () => {
  assert.match(stylesSource, /\.card h3\{[^}]*display:block[^}]*overflow:visible[^}]*overflow-wrap:anywhere/);
  assert.doesNotMatch(stylesSource, /\.card h3\{[^}]*-webkit-line-clamp/);
});

test('home header centers the logo and exposes the requested navigation menu', () => {
  assert.match(indexSource, /class="topbar topbar-home"/);
  assert.match(indexSource, /data-menu-toggle/);
  assert.match(indexSource, /New Drop/);
  assert.match(indexSource, /Hot Selling/);
  assert.match(indexSource, /Contact Us/);
  assert.match(indexSource, /href="\/collections\/premium-jackets" data-link data-menu-link/);
  assert.match(indexSource, /href="\/collections\/classic-winterwear" data-link data-menu-link/);
  assert.match(storeSource, /closeSiteMenu/);
  assert.match(stylesSource, /grid-template-columns:84px minmax\(0,1fr\) 84px/);
  assert.match(stylesSource, /\.topbar-home \.brand\{transform:translateX\(9px\)\}/);
});

test('View All opens a dedicated category page instead of expanding the homepage', () => {
  assert.match(storeSource, /href="'\+collectionPath\+'" aria-label="View all/);
  assert.match(storeSource, /VIEW ALL PRODUCTS/);
  assert.match(storeSource, /view-all-arrow/);
  assert.match(storeSource, /function collectionPage\(slug\)/);
  assert.match(storeSource, /path\.startsWith\('\/collections\/'\)/);
  assert.match(storeSource, /items\.slice\(0,4\)/);
  assert.doesNotMatch(storeSource, /expandedCollections/);
  assert.doesNotMatch(storeSource, /data-viewall/);
  assert.match(stylesSource, /\.collection-page-head/);
  assert.match(stylesSource, /@keyframes viewAllAttention/);
  assert.match(stylesSource, /@keyframes viewAllShine/);
});

test('cart drawer shows the active bundle terms and automatic application', () => {
  assert.match(storeSource, /BUY 3 GET 2 FREE · BUY 2 GET 1 FREE/);
  assert.match(storeSource, /Applied automatically · Cheapest eligible items are FREE/);
  assert.match(storeSource, /Bundle savings/);
});

test('product page uses real catalog details without rendering fabricated activity', () => {
  assert.match(storeSource, /class="productdesc"/);
  assert.match(storeSource, /Product details/);
  assert.doesNotMatch(storeSource, /socialProofPanel\(\)\+detailBundlePanel/);
  assert.doesNotMatch(storeSource, /reviewSection\(\)\+'<hr class="rule"/);
});

test('product page follows the reference gallery and purchase layout', () => {
  assert.match(storeSource, /class="pdp-media-track"/);
  assert.match(storeSource, /class="pdp-media-card/);
  assert.match(storeSource, /class="sale-badge sale-badge-pdp"/);
  assert.match(storeSource, /class="pdp-gallery-next"/);
  assert.match(storeSource, /Add to cart/);
  assert.match(storeSource, /Buy it now/);
  assert.match(storeSource, /You May Also Like/);
  assert.match(stylesSource, /\.pdp-media-track\{[^}]*scroll-snap-type:x mandatory/);
  assert.match(stylesSource, /\.sale-badge\{[^}]*background:#d6272c/);
  assert.match(stylesSource, /\.product-page \.detail-sale/);
  assert.doesNotMatch(storeSource, /Free shipping across India/);
});

test('payment reference and receiver details are not rendered to customers', () => {
  assert.doesNotMatch(storeSource, /Payment comment \/ reference/);
  assert.doesNotMatch(storeSource, /Payment note:/);
  assert.doesNotMatch(storeSource, /Receiver:/);
  assert.doesNotMatch(storeSource, /payment\.merchantName/);
  assert.doesNotMatch(storeSource, /payment\.upiId/);
});

test('private order reference still powers verification and payment links', () => {
  assert.match(storeSource, /verify-payment'.*txnid:payment\.txnid/);
  assert.match(storeSource, /payment\??\.phonepeIntent/);
  assert.match(storeSource, /payment\??\.paytmIntent/);
  assert.match(storeSource, /payment\.qrCodeUrl/);
});

test('payment methods use branded logos and an animated verification state', () => {
  assert.match(storeSource, /brand-phonepe/);
  assert.match(storeSource, /brand-paytm/);
  assert.match(storeSource, /showPaymentVerification/);
  assert.match(storeSource, /data-reopen-payment/);
  assert.match(storeSource, /Verifying your payment/);
  assert.match(storeSource, /Pay Now/);
  assert.match(stylesSource, /@keyframes paymentVerifySpin/);
  assert.match(stylesSource, /payment-verify-ring/);
});

test('returning from a payment app restores polling and the selected app modal', () => {
  assert.match(storeSource, /remembered\.trackingActive/);
  assert.match(storeSource, /showPaymentVerification\(\);startPolling\(\)/);
  assert.match(storeSource, /payment\??\.phonepeIntent/);
  assert.match(storeSource, /payment\??\.paytmIntent/);
});
