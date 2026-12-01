/**
 * Production-friendly Node HTTP adapter for the existing serverless API handlers.
 * Deploy on a Node-capable host (Render, Railway, a VPS, etc.).
 * GitHub Pages alone cannot process orders or verify payments.
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY_BYTES = 32 * 1024;
const API_HANDLERS = {
  '/api/products': () => import('./api/products.js'),
  '/api/offer-session': () => import('./api/offer-session.js'),
  '/api/product-activity': () => import('./api/product-activity.js'),
  '/api/initiate-payment': () => import('./api/initiate-payment.js'),
  '/api/verify-payment': () => import('./api/verify-payment.js'),
  '/api/public-config': () => import('./api/public-config.js'),
  '/api/report-purchases': () => import('./api/report-purchases.js'),
};
const STATIC = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/src/store.js': 'src/store.js',
  '/src/styles.css': 'src/styles.css',
  '/assets/winteraura-logo.svg': 'assets/winteraura-logo.svg',
  '/assets/winteraura-winter-hero.jpg': 'assets/winteraura-winter-hero.jpg',
  '/assets/winteraura-jacket-collage.png': 'assets/winteraura-jacket-collage.png',
  '/assets/winteraura-home-banner-v2.png': 'assets/winteraura-home-banner-v2.png',
  '/about': 'about.html',
  '/about.html': 'about.html',
  '/contact': 'contact.html',
  '/contact.html': 'contact.html',
  '/privacy': 'privacy.html',
  '/privacy.html': 'privacy.html',
  '/returns': 'returns.html',
  '/returns.html': 'returns.html',
  '/shipping': 'shipping.html',
  '/shipping.html': 'shipping.html',
  '/terms': 'terms.html',
  '/terms.html': 'terms.html',
};
const contentType = filename => filename.endsWith('.js') ? 'text/javascript; charset=utf-8'
  : filename.endsWith('.css') ? 'text/css; charset=utf-8'
  : filename.endsWith('.svg') ? 'image/svg+xml'
  : filename.endsWith('.png') ? 'image/png'
  : filename.endsWith('.jpg') || filename.endsWith('.jpeg') ? 'image/jpeg'
  : filename.endsWith('.xml') ? 'application/xml; charset=utf-8'
  : filename.endsWith('.txt') ? 'text/plain; charset=utf-8'
  : 'text/html; charset=utf-8';

function origin(req) {
  // Set PUBLIC_BASE_URL to your REAL domain in production; avoid relying on Host.
  const deploymentHost=process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const configured=process.env.PUBLIC_BASE_URL?.trim()||(deploymentHost?`https://${deploymentHost}`:'');
  if (configured) {
    const value = new URL(configured);
    if (value.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(value.hostname)) {
      throw Error('Production PUBLIC_BASE_URL must be HTTPS');
    }
    return value.origin;
  }
  if (process.env.NODE_ENV === 'production') return '';
  return `http://localhost:${PORT}`;
}

function setHeaders(res) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options','SAMEORIGIN');
  res.setHeader('Permissions-Policy','geolocation=(), microphone=(), camera=()');
}
function finish(res, status, type, text) {
  res.writeHead(status, {'Content-Type':type});
  res.end(text);
}
async function readBody(req) {
  const chunks=[];
  let total=0;
  for await (const chunk of req) {
    total+=chunk.length;
    if (total>MAX_BODY_BYTES) {
      const err=new Error('Request body exceeds size limit');err.httpStatus=413;
      throw err;
    }
    chunks.push(chunk);
  }
  const str=Buffer.concat(chunks).toString('utf8');
  try { return str ? JSON.parse(str) : {}; }
  catch { const err=new Error('Invalid JSON body');err.httpStatus=400;throw err; }
}
async function api(req,res,url){
  if (!['GET','POST'].includes(req.method)) return finish(res,405,'application/json; charset=utf-8',JSON.stringify({error:'Method not allowed'}));
  if (['/api/products','/api/public-config','/api/offer-session'].includes(url.pathname) && req.method!=='GET')
    return finish(res,405,'application/json; charset=utf-8',JSON.stringify({error:'Method not allowed'}));
  if (['/api/initiate-payment','/api/verify-payment','/api/product-activity'].includes(url.pathname) && req.method!=='POST')
    return finish(res,405,'application/json; charset=utf-8',JSON.stringify({error:'Method not allowed'}));
  if (url.pathname==='/api/report-purchases' && req.method!=='GET')
    return finish(res,405,'application/json; charset=utf-8',JSON.stringify({error:'Method not allowed'}));
  try {
    req.query=Object.fromEntries(url.searchParams.entries());
    if (req.method==='POST')req.body=await readBody(req);
    const {default:handler}=await API_HANDLERS[url.pathname]();
    res.status=function(code){res.statusCode=code;return res};
    res.json=function(object){if(!res.headersSent)res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(object));return res};
    res.send=function(text){res.end(text);return res};
    await handler(req,res);
  } catch(err) {
    console.error('API request failed',url.pathname,err?.name,err?.code || '');
    if(!res.headersSent)finish(res,err.httpStatus||503,'application/json; charset=utf-8',JSON.stringify({success:false,error:err.httpStatus?err.message:'Service is temporarily unavailable'}));
    else res.end();
  }
}
function robots(req) {
  const base=origin(req);
  return `User-agent: *\nAllow: /\nDisallow: /api/offer-session\nDisallow: /api/initiate-payment\nDisallow: /api/verify-payment\nDisallow: /api/report-purchases\nDisallow: /api/product-activity\nDisallow: /cart\nDisallow: /address\nDisallow: /summary\nDisallow: /payment\nDisallow: /PaymentConfirmation\nDisallow: /thank-you\n${base ? `\nSitemap: ${base}/sitemap.xml\n` : ''}`;
}
let sitemapCache = {value:'',timestamp:0,base:''};
async function sitemap(req) {
  const base=origin(req);
  if (!base) return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>';
  if (sitemapCache.base===base && Date.now()-sitemapCache.timestamp<3600_000) return sitemapCache.value;
  const urls = new Set(['/','/collections/premium-jackets','/collections/classic-winterwear','/about','/contact','/privacy','/returns','/shipping','/terms']);
  try {
    const {fetchCatalog}=await import('./lib/catalog.js');
    const products=await fetchCatalog();
    for (const p of products) if(typeof p.handle==='string' && p.handle.length<=180) urls.add('/product/'+encodeURIComponent(p.handle));
  } catch(err) {
    console.warn('Sitemap product refresh temporarily unavailable',err?.name || 'unknown');
  }
  const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
    [...urls].map(p=>'<url><loc>'+base+p.replace(/&/g,'&amp;')+'</loc></url>').join('\n')+'\n</urlset>\n';
  sitemapCache={base,value:xml,timestamp:Date.now()};
  return xml;
}
async function serveStatic(res,relative){
  // Files selected from a hardcoded allowlist only. No arbitrary paths.
  const filename=path.join(BASE,relative);
  try {
    if (!(await stat(filename)).isFile()) throw Error('Not file');
    const buf=await readFile(filename);
    res.setHeader('Cache-Control',relative.startsWith('src/')?'public, max-age=120':'public, max-age=0, must-revalidate');
    res.setHeader('Content-Type',contentType(filename));
    res.statusCode=200;
    res.end(buf);
  } catch {
    finish(res,404,'text/plain; charset=utf-8','File not found');
  }
}
export function createServer() {
  return http.createServer(async(req,res)=>{
    setHeaders(res);
    let url;
    try { url=new URL(req.url||'/',`http://localhost:${PORT}`); }
    catch { return finish(res,400,'text/plain; charset=utf-8','Invalid URL'); }
    if (Object.hasOwn(API_HANDLERS,url.pathname)) return api(req,res,url);
    if (!['GET','HEAD'].includes(req.method)) return finish(res,405,'text/plain; charset=utf-8','Method not allowed');
    if (url.pathname==='/health')return finish(res,200,'application/json; charset=utf-8',JSON.stringify({ok:true}));
    if (url.pathname==='/robots.txt') {
      try { return finish(res,200,'text/plain; charset=utf-8',robots(req)); }
      catch { return finish(res,503,'text/plain; charset=utf-8','Site origin is not configured correctly'); }
    }
    if (url.pathname==='/sitemap.xml') {
      try { return finish(res,200,'application/xml; charset=utf-8',await sitemap(req)); }
      catch { return finish(res,503,'text/plain; charset=utf-8','Sitemap is not configured correctly'); }
    }
    const pathname = url.pathname;
    const allowedPage=STATIC[pathname] || (/^\/product\/[A-Za-z0-9%._-]{1,240}$/.test(pathname)?'index.html':null)
      || (['/collections/premium-jackets','/collections/classic-winterwear'].includes(pathname)?'index.html':null)
      || (['/cart','/address','/summary','/payment','/PaymentConfirmation','/thank-you'].includes(pathname)?'index.html':null);
    if (!allowedPage) return finish(res,404,'text/plain; charset=utf-8','Page not found');
    if (req.method==='HEAD') { res.setHeader('Content-Type',contentType(allowedPage));return res.end(); }
    return serveStatic(res,allowedPage);
  });
}
if (process.argv[1] && fileURLToPath(import.meta.url)===path.resolve(process.argv[1])) {
  createServer().listen(PORT,'0.0.0.0',()=>console.log(`WinterAura listening on http://localhost:${PORT}`));
}
