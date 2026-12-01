import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';

const storefrontFiles = [
  'index.html',
  'about.html',
  'contact.html',
  'privacy.html',
  'returns.html',
  'shipping.html',
  'terms.html',
  'src/store.js',
  'src/styles.css',
  'assets/winteraura-logo.svg',
  'assets/winteraura-winter-hero.jpg',
  'assets/winteraura-jacket-collage.png',
  'assets/winteraura-home-banner-v2.png',
];

for (const file of [
  ...storefrontFiles,
  'api/products.js',
  'api/initiate-payment.js',
  'api/verify-payment.js',
  'public/robots.txt',
  'public/sitemap.xml',
]) {
  if (!existsSync(file)) throw new Error('Missing file: ' + file);
}

const html = readFileSync('index.html', 'utf8');
if (!html.includes('src/store.js')) throw new Error('Missing client script');

mkdirSync('public/src', { recursive: true });
mkdirSync('public/assets', { recursive: true });
for (const file of storefrontFiles) copyFileSync(file, `public/${file}`);

console.log('Static storefront validated and copied to public/');
