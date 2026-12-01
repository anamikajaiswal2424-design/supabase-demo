import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.js';

async function withServer(run) {
  const server=createServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  try { await run(base); }
  finally { await new Promise(resolve=>server.close(resolve)); }
}

test('Node host serves mobile storefront, checkout routes and real policy pages',async()=>withServer(async base=>{
  for(const route of ['/','/collections/premium-jackets','/collections/classic-winterwear','/product/example-sweater','/cart','/address','/summary','/payment','/PaymentConfirmation','/about','/privacy','/contact','/terms','/shipping','/returns']){
    const r=await fetch(base+route);
    assert.equal(r.status,200,route);
    const html=await r.text();
    assert.match(html,/<html/i);
  }
  const robots=await fetch(base+'/robots.txt');
  assert.equal(robots.status,200);
  assert.match(await robots.text(),/User-agent: \*/);
  const logo=await fetch(base+'/assets/winteraura-logo.svg');
  assert.equal(logo.status,200);
  assert.match(logo.headers.get('content-type'),/image\/svg\+xml/);
  const hero=await fetch(base+'/assets/winteraura-winter-hero.jpg');
  assert.equal(hero.status,200);
  assert.match(hero.headers.get('content-type'),/image\/jpeg/);
  const missing=await fetch(base+'/missing');
  assert.equal(missing.status,404);
}));

test('Node host refuses unsupported API methods and large JSON',async()=>withServer(async base=>{
  const badMethod=await fetch(base+'/api/verify-payment',{method:'GET'});
  assert.equal(badMethod.status,405);
  const badOfferMethod=await fetch(base+'/api/offer-session',{method:'POST'});
  assert.equal(badOfferMethod.status,405);
  const protectedReporter=await fetch(base+'/api/report-purchases');
  assert.equal(protectedReporter.status,401);
  const badBody=await fetch(base+'/api/verify-payment',{
    method:'POST',headers:{'Content-Type':'application/json'},body:'x'
  });
  assert.equal(badBody.status,400);
  const oversized=await fetch(base+'/api/verify-payment',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({test:'a'.repeat(34000)})
  });
  assert.equal(oversized.status,413);
}));
