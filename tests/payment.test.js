import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentVerificationCriteria } from '../lib/paymentVerification.js';
import { buildUpiUrl,buildPaytmIntent,buildPhonepeIntent,buildQrCodeUrl } from '../lib/paymentLinks.js';
import { chargeableQuantity,fetchCatalog,pricedCart,validateAddress } from '../lib/catalog.js';
const id='12345';
test('all methods preserve exact 5 digit comment and amount',()=>{
 const upi=buildUpiUrl(299,id,'test@paytm','Store'),paytm=buildPaytmIntent(299,id,'test@paytm','Store');
 for(const link of [upi,paytm]){const q=new URL(link).searchParams;assert.equal(q.get('tn'),id);assert.equal(q.get('tr'),id);assert.equal(q.get('am'),'299')}
 const phone=new URL(buildPhonepeIntent(299,id,'test@paytm','Store'));
 const json=JSON.parse(Buffer.from(phone.searchParams.get('data'),'base64').toString());
 assert.equal(json.p2pPaymentCheckoutParams.note.message,id);
 assert.equal(json.p2pPaymentCheckoutParams.initialAmount,29900);
 assert.equal(new URL(buildQrCodeUrl(upi)).searchParams.get('data'),upi);
});
test('verify matches unique successful imported receipt exact amount and comment',()=>{
 const criteria=paymentVerificationCriteria({orderId:id,expectedAmount:299});
 assert.deepEqual(criteria,{orderId:id,comment:id,amount:299,amountPaise:29900,status:'SUCCESS'});
 assert.throws(()=>paymentVerificationCriteria({orderId:id,comment:'123456',expectedAmount:299}));
 assert.throws(()=>paymentVerificationCriteria({orderId:id,expectedAmount:299.001}));
});
test('server rejects manipulated cart prices and unavailable sizes',()=>{
 const catalog=[{handle:'jacket',title:'Jacket',variants:[{id:1,option1:'S',price:'299',available:true}]}];
 assert.deepEqual(pricedCart([{handle:'jacket',size:'S',qty:2,price:1}],catalog).amount,598);
 assert.throws(()=>pricedCart([{handle:'jacket',size:'XL',qty:1}],catalog),/unavailable/);
 assert.throws(()=>pricedCart([{handle:'jacket',size:'S',qty:99}],catalog),/quantity/);
});
test('bundle offers apply across mixed products and make the cheapest eligible items free',()=>{
 const catalog=[
  {handle:'jacket',title:'Jacket',variants:[{id:1,color:'Black',size:'M',price:300,available:true},{id:2,color:'Blue',size:'M',price:300,available:true}]},
  {handle:'hoodie',title:'Hoodie',variants:[{id:3,color:'Brown',size:'L',price:250,available:true}]},
  {handle:'sweater',title:'Sweater',variants:[{id:4,color:'Cream',size:'S',price:200,available:true}]}
 ];
 assert.equal(chargeableQuantity(3),2);
 assert.equal(chargeableQuantity(5),3);
 assert.deepEqual(pricedCart([{handle:'jacket',color:'Black',size:'M',qty:5}],catalog),{
  lines:[{handle:'jacket',color:'Black',size:'M',qty:5,paidQty:3,title:'Jacket',variantId:'1',unitPrice:300,lineAmount:900,offerSavings:600,image:''}],
  subtotal:1500,offerSavings:600,amount:900
 });
 assert.deepEqual(pricedCart([{handle:'jacket',color:'Black',size:'M',qty:5}],catalog,{offerActive:false}),{
  lines:[{handle:'jacket',color:'Black',size:'M',qty:5,paidQty:5,title:'Jacket',variantId:'1',unitPrice:300,lineAmount:1500,offerSavings:0,image:''}],
  subtotal:1500,offerSavings:0,amount:1500
 });
 assert.deepEqual(pricedCart([
  {handle:'jacket',color:'Black',size:'M',qty:1},
  {handle:'hoodie',color:'Brown',size:'L',qty:1},
  {handle:'sweater',color:'Cream',size:'S',qty:1}
 ],catalog),{
  lines:[
   {handle:'jacket',color:'Black',size:'M',qty:1,paidQty:1,title:'Jacket',variantId:'1',unitPrice:300,lineAmount:300,offerSavings:0,image:''},
   {handle:'hoodie',color:'Brown',size:'L',qty:1,paidQty:1,title:'Hoodie',variantId:'3',unitPrice:250,lineAmount:250,offerSavings:0,image:''},
   {handle:'sweater',color:'Cream',size:'S',qty:1,paidQty:0,title:'Sweater',variantId:'4',unitPrice:200,lineAmount:0,offerSavings:200,image:''}
  ],
  subtotal:750,offerSavings:200,amount:550
 });
 assert.equal(pricedCart([
  {handle:'jacket',color:'Black',size:'M',qty:2},
  {handle:'hoodie',color:'Brown',size:'L',qty:2},
  {handle:'sweater',color:'Cream',size:'S',qty:1}
 ],catalog).offerSavings,450);
 assert.throws(()=>pricedCart([{handle:'jacket',color:'Red',size:'M',qty:3}],catalog),/unavailable/);
});
test('merchant imports provide two complete product categories',async()=>{
 const catalog=await fetchCatalog();
 assert.equal(catalog.length,39);
 assert.deepEqual([...new Set(catalog.map(product=>product.collection.title))],['Premium Jackets','Classic Winterwear']);
 assert.ok(catalog.every(product=>product.variants.length>0&&product.images.length>0));
});
test('all product prices are permanent rupee values ending in 9',async()=>{
 const first=await fetchCatalog(),second=await fetchCatalog();
 const firstPrices=Object.fromEntries(first.map(product=>[product.handle,product.variants[0].price]));
 const secondPrices=Object.fromEntries(second.map(product=>[product.handle,product.variants[0].price]));
 assert.deepEqual(secondPrices,firstPrices);
 assert.equal(Object.keys(firstPrices).length,39);
 assert.ok(Object.values(firstPrices).every(price=>Number.isInteger(price)&&price>=239&&price<=299&&price%10===9));
 assert.ok(first.every(product=>product.variants.every(variant=>variant.price===firstPrices[product.handle])));
 assert.equal(new Set(Object.values(firstPrices)).size,7);
});
test('required address field and phone/pincode validated',()=>{
 assert.throws(()=>validateAddress({name:'A'}),/incomplete/);
 assert.equal(validateAddress({name:'Test',phone:'9999999999',line1:'Street 3',area:'North',pin:'380001',city:'Ahmedabad',state:'Gujarat'}).pin,'380001');
});
