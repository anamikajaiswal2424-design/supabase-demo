import test from 'node:test';
import assert from 'node:assert/strict';
import {metaPurchaseConfigured,reportPendingPurchases} from '../lib/metaPurchases.js';
const pixel='1063264713385866';
test('checkout requires a private Meta token and valid pixel',()=>{
 assert.equal(metaPurchaseConfigured({META_CAPI_ACCESS_TOKEN:'token',META_PIXEL_ID:pixel}),true);
 assert.equal(metaPurchaseConfigured({META_CAPI_ACCESS_TOKEN:'',META_PIXEL_ID:pixel}),false);
 assert.equal(metaPurchaseConfigured({META_CAPI_ACCESS_TOKEN:'token',META_PIXEL_ID:'invalid'}),false);
});
function fixture(){
 const time=new Date(Math.floor(Date.now()/1000)*1000).toISOString();
 const row={transaction_id:'paytm-1',website_order_id:'12345',pixel_id:pixel,event_id:'12345',event_time:time,payload:{event_name:'Purchase',event_id:'12345',event_time:Math.floor(Date.parse(time)/1000),action_source:'website',user_data:{fbp:'fb.1.test'},custom_data:{currency:'INR',value:279}},state:'pending',attempts:0};
 let available=false,confirmed=false;
 return {row,setAvailable(){available=true},db:{async rpc(name,body){
  if(name==='winteraura_pending_paid_references')return available&&!confirmed?[{txnid:'12345'}]:[];
  if(name==='winteraura_confirm_order'){assert.equal(body.p_reference,'12345');confirmed=available;return{status:available?'success':'pending'};}
  if(name==='winteraura_claim_meta_purchase'){if(!confirmed||row.state!=='pending')return[];row.state='sending';row.attempts++;row.lease_token='lease-'+row.attempts;return[structuredClone(row)];}
  if(name==='winteraura_cleanup')return null;
  throw Error(name);
 },async patch(table,filter,patch){assert.equal(table,'meta_purchase_outbox');assert.equal(filter.lease_token,'eq.'+row.lease_token);assert.equal(filter.state,'eq.sending');Object.assign(row,patch);return[row];}}};
}
const accepted=async()=>({ok:true,status:200,json:async()=>({events_received:1})});
test('no receipt means no send; late verified receipt sends once',async()=>{
 const f=fixture();let calls=0;const run=()=>reportPendingPurchases('token',{db:f.db,pixel,fetch:async()=>{calls++;return accepted()},maxOrders:1});
 assert.equal((await run()).sent,0);assert.equal(calls,0);
 f.setAvailable();assert.equal((await run()).sent,1);assert.equal(f.row.state,'sent');assert.equal(calls,1);
 assert.equal((await run()).sent,0);assert.equal(calls,1);
});
test('HTTP 500 keeps the original event ID and time on retry',async()=>{
 const f=fixture();f.setAvailable();const payloads=[];const run=()=>reportPendingPurchases('token',{db:f.db,pixel,maxOrders:1,fetch:async(_url,r)=>{payloads.push(JSON.parse(r.body));return payloads.length===1?{ok:false,status:500,json:async()=>({})}:accepted()}});
 assert.equal((await run()).failed,1);assert.equal(f.row.state,'pending');assert.ok(f.row.next_attempt);
 assert.equal((await run()).sent,1);assert.equal(f.row.state,'sent');assert.deepEqual(payloads[0],payloads[1]);
});
test('invalid original payload goes to review, not Meta',async()=>{
 const f=fixture();f.setAvailable();f.row.payload.event_id='wrong';let calls=0;
 const result=await reportPendingPurchases('token',{db:f.db,pixel,maxOrders:1,fetch:async()=>{calls++;return accepted()}});
 assert.equal(result.review,1);assert.equal(f.row.state,'review');assert.equal(calls,0);
});
