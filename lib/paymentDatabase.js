import { supabaseDb,eq } from './supabase.js';
export async function createCheckout(db,checkout,tokenHash,meta){
  const result=await db.rpc('winteraura_create_checkout',{p_checkout:checkout,p_token_hash:tokenHash,p_meta:meta});
  if(!result||typeof result.txnid!=='string')throw new Error('Checkout could not be stored');return result;
}
export async function findOrder(db,txnid){return db.one('winteraura_store_orders',{txnid:eq(txnid)});}
export async function confirmPayment(txnid,dbOverride){
  if(typeof txnid!=='string'||!/^\d{5}$/.test(txnid))throw new Error('Invalid payment reference');
  const db=dbOverride||await supabaseDb();
  return await db.rpc('winteraura_confirm_order',{p_reference:txnid});
}
