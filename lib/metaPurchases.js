import { createHash } from 'node:crypto';
import { supabaseDb,eq } from './supabase.js';
import { confirmPayment } from './paymentDatabase.js';

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function metaPurchaseConfigured(env = process.env) {
  return Boolean(
    String(env.META_CAPI_ACCESS_TOKEN || '').trim()
    && /^\d{5,30}$/.test(String(env.META_PIXEL_ID || '').trim())
  );
}

function cookieValues(header) {
  const result = {};
  for (const part of String(header || '').split(';')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    result[part.slice(0, separator).trim()] = part.slice(separator + 1).trim();
  }
  return result;
}

function confirmationUrl(req) {
  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const configured = process.env.PUBLIC_BASE_URL?.trim() || (productionHost ? `https://${productionHost}` : '');
  const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const base = configured || (forwardedHost ? `https://${forwardedHost}` : '');
  if (!base) throw new Error('PUBLIC_BASE_URL is required for Meta Purchase reporting');
  const parsed = new URL(base);
  if (parsed.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(parsed.hostname)) {
    throw new Error('PUBLIC_BASE_URL must use HTTPS');
  }
  return new URL('/PaymentConfirmation', parsed).href;
}

export function purchaseOrderMetadata(req){
  if(!metaPurchaseConfigured())throw new Error('Meta Purchase reporting is not configured');
  const cookies = cookieValues(req.headers.cookie);
  const userData = {};
  for (const key of ['fbc','fbp']) {
    const value = cookies[`_${key}`];
    if (value && /^fb\.\d+\.\d+\.[\w-]{1,512}$/.test(value)) userData[key] = value;
  }

  const address = req.body?.address || {};
  const email = String(address.email || req.body?.email || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) userData.em = [hash(email)];
  const phone = String(address.phone || req.body?.phone || '').replace(/\D/g, '');
  if (phone.length === 10) userData.ph = [hash(`91${phone}`)];
  else if (/^91\d{10}$/.test(phone)) userData.ph = [hash(phone)];
  const ip = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (ip) userData.client_ip_address = ip;
  if (req.headers['user-agent']) userData.client_user_agent = String(req.headers['user-agent']).slice(0, 500);

  return {pixelId:String(process.env.META_PIXEL_ID).trim(),userData,sourceUrl:confirmationUrl(req),enabled:process.env.VERCEL_ENV!=='preview'};
}

// One shared SQL outbox/lease for both the Vercel cron and the updated RDP listener.
export async function reportPendingPurchases(token,options={}){
  const db=options.db||await supabaseDb(),fetchImpl=options.fetch||fetch;
  const pixel=String(options.pixel||process.env.META_PIXEL_ID||'').trim();
  if(!/^\d{5,30}$/.test(pixel))throw new Error('META_PIXEL_ID is not configured');
  const version=/^v\d+\.\d+$/.test(process.env.META_GRAPH_API_VERSION||'')?process.env.META_GRAPH_API_VERSION:'v25.0';
  const summary={sent:0,pending:0,failed:0,review:0,confirmed:0};
  const deadline=Date.now()+(options.timeLimitMs??20000);
  // Confirm orders even if customers never return. RPC selects eligible imported receipts only.
  const refs=await db.rpc('winteraura_pending_paid_references',{p_pixel:pixel,p_limit:Math.min(options.maxOrders??100,100)});
  for(const ref of refs||[]){if(Date.now()>=deadline)break;try{const r=await confirmPayment(ref.txnid,db);if(r?.status==='success')summary.confirmed++;else summary.pending++;}catch{summary.failed++;}}
  for(let i=0;i<(options.maxOrders??100)&&Date.now()<deadline;i++){
    const row=(await db.rpc('winteraura_claim_meta_purchase',{p_pixel:pixel}))?.[0];if(!row)break;
    const filter={transaction_id:eq(row.transaction_id),lease_token:eq(row.lease_token),state:'eq.sending'};
    const event=row.payload;let patch;
    try{
      if(event?.event_name!=='Purchase'||event.event_id!==row.event_id||event.event_time!==Math.floor(Date.parse(row.event_time)/1000)||event.action_source!=='website'||!Object.keys(event.user_data||{}).length||event.custom_data?.currency!=='INR'||!Number.isFinite(Number(event.custom_data?.value))||Number(event.custom_data.value)<=0)throw Object.assign(new Error('Invalid verified event payload'),{review:true});
      const response=await fetchImpl(`https://graph.facebook.com/${version}/${pixel}/events`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({data:[event]}),signal:AbortSignal.timeout(5000)});
      const result=await response.json().catch(()=>null);
      if(response.ok&&result?.events_received===1)patch={state:'sent',sent_at:new Date().toISOString(),last_error:null};
      else {const permanent=response.status>=400&&response.status<500&&response.status!==429;patch={state:permanent||row.attempts>=12?'review':'pending',last_error:`Meta HTTP ${response.status}; acceptance not confirmed`};}
    }catch(error){patch={state:error.review||row.attempts>=12?'review':'pending',last_error:error.review?'Invalid verified event payload':'Network or response failure; retry same event ID'};}
    if(patch.state!=='sent')patch.next_attempt=new Date(Date.now()+Math.min(900000,10000*2**row.attempts)).toISOString();
    const saved=await db.patch('meta_purchase_outbox',filter,{...patch,lease_until:null,lease_token:null});
    if(saved.length!==1){summary.failed++;continue;}
    if(patch.state==='sent')summary.sent++;else {summary.failed++;if(patch.state==='review')summary.review++;}
  }
  if(Date.now()<deadline){try{await db.rpc('winteraura_cleanup',{});}catch{console.warn('Supabase session cleanup unavailable');}}
  return summary;
}
