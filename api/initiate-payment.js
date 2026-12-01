import { randomBytes, createHash } from 'node:crypto';
import { supabaseDb,supabaseConfigured } from '../lib/supabase.js';
import { createCheckout } from '../lib/paymentDatabase.js';
import { fetchCatalog, pricedCart, validateAddress } from '../lib/catalog.js';
import { buildUpiUrl, buildQrCodeUrl, buildPaytmIntent, buildPhonepeIntent } from '../lib/paymentLinks.js';
import { metaPurchaseConfigured, purchaseOrderMetadata } from '../lib/metaPurchases.js';
import { findOfferSession, offerSessionActive } from '../lib/offerSession.js';

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({success:false,error:'Method not allowed'});
  // Fail closed until the merchant has tested the external payment receipt importer.
  // The original ZIP does not contain that importer; do not collect money on an unverified setup.
  if(process.env.PAYMENT_ENABLED!=='true')return res.status(503).json({success:false,code:'PAYMENTS_DISABLED',error:'Online payment is not enabled yet. Please contact store support.'});
  const upiId=process.env.PAYTM_UPI_ID?.trim();
  if(!upiId||!/^[-\w.]+@[\w.-]+$/.test(upiId))return res.status(503).json({success:false,code:'UPI_NOT_CONFIGURED',error:'Payment receiver is not configured. Please contact support.'});
  if(!supabaseConfigured())return res.status(503).json({success:false,code:'PAYMENT_DB_NOT_CONFIGURED',error:'Secure payment verification is not configured. Please contact support.'});
  if(!metaPurchaseConfigured())return res.status(503).json({success:false,code:'PURCHASE_TRACKING_NOT_CONFIGURED',error:'Secure purchase tracking is not configured. Please contact support.'});
  let address,catalog;
  try {
    address=validateAddress(req.body?.address);
    catalog=await fetchCatalog();
  } catch(e){return res.status(400).json({success:false,error:e.message});}
  let db,offerSession;
  try {
    db=await supabaseDb();
    offerSession=await findOfferSession(db,req);
  } catch(e){console.error('offer-checkout',e.name,e.code||'');return res.status(503).json({success:false,error:'Checkout pricing could not be verified. Please try again.'});}
  let checkout;
  try {
    const offerActive=offerSessionActive(offerSession);
    const priced=pricedCart(req.body?.cart,catalog,{offerActive});
    checkout={address,...priced,offerEndsAt:offerActive?new Date(offerSession.offerEndsAt):null};
  } catch(e){return res.status(400).json({success:false,error:e.message});}
  try {
    const paymentToken=randomBytes(32).toString('hex');
    const tokenHash=createHash('sha256').update(paymentToken).digest('hex');
    // Atomic reference allocation, rate limit, order and Purchase metadata storage.
    const order=await createCheckout(db,checkout,tokenHash,purchaseOrderMetadata(req));
    const txnid=order.txnid;
    const now=new Date(order.createdAt),expiresAt=new Date(order.expiresAt);
    const merchantName=process.env.PAYTM_MERCHANT_NAME?.trim()||'WinterAura';
    const phonepeName=process.env.PHONEPE_MERCHANT_NAME?.trim()||merchantName;
    const upiUrl=buildUpiUrl(checkout.amount,txnid,upiId,merchantName);
    return res.status(200).json({success:true,txnid,paymentToken,amount:checkout.amount,subtotal:checkout.subtotal,offerSavings:checkout.offerSavings,initiatedAt:now.getTime(),expiresAt:expiresAt.getTime(),upiId,merchantName,
      upiUrl,qrCodeUrl:buildQrCodeUrl(upiUrl),paytmIntent:buildPaytmIntent(checkout.amount,txnid,upiId,merchantName),phonepeIntent:buildPhonepeIntent(checkout.amount,txnid,upiId,phonepeName)});
  }catch(e){if(e.code==='J4290')return res.status(429).json({success:false,error:'Too many checkout attempts. Please contact support.'});console.error('initiate-payment',e.name,e.code||'');return res.status(503).json({success:false,error:'Payment could not be initialized. Please try again.'});}
}
