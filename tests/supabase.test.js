import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createSupabaseDb,supabaseConfigured } from '../lib/supabase.js';
import { createCheckout,confirmPayment } from '../lib/paymentDatabase.js';
import { validateOrder } from '../api/verify-payment.js';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_test_only'};
test('server adapter sends secret in apikey, not bearer for sb_secret keys',async()=>{
 let req;const db=createSupabaseDb(env,async(url,options)=>{req={url,options};return new Response(JSON.stringify([{txnid:'12345'}]),{status:200})});
 assert.deepEqual(await db.one('winteraura_store_orders',{txnid:'eq.12345'}),{txnid:'12345'});
 assert.equal(req.url.pathname,'/rest/v1/winteraura_store_orders');assert.equal(req.url.searchParams.get('txnid'),'eq.12345');assert.equal(req.options.headers.apikey,env.SUPABASE_SECRET_KEY);assert.equal(req.options.headers.Authorization,undefined);
 assert.equal(supabaseConfigured({...env,SUPABASE_SECRET_KEY:'sb_publishable_x'}),false);
});
test('checkout and verification use atomic RPC, never a browser-supplied success flag',async()=>{
 const calls=[];const db={rpc:async(name,body)=>{calls.push({name,body});return name==='winteraura_create_checkout'?{txnid:'12345'}:{status:'pending'}}};
 await createCheckout(db,{amount:279},'a'.repeat(64),{pixelId:'12345'});
 assert.equal((await confirmPayment('12345',db)).status,'pending');assert.deepEqual(calls.map(c=>c.name),['winteraura_create_checkout','winteraura_confirm_order']);assert.deepEqual(calls[1].body,{p_reference:'12345'});
 await assert.rejects(confirmPayment('x',db));
});
test('verification requires matching private checkout token',async()=>{
 const token='a'.repeat(64);const order={txnid:'12345',tokenHash:createHash('sha256').update(token).digest('hex')};const db={one:async()=>order};
 assert.equal(await validateOrder(db,'12345',token),order);assert.equal(await validateOrder(db,'12345','b'.repeat(64)),null);assert.equal(await validateOrder(db,'bad',token),null);
});
