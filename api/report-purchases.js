import { timingSafeEqual } from 'node:crypto';
import { reportPendingPurchases } from '../lib/metaPurchases.js';

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
  const secret=process.env.CRON_SECRET;
  const supplied=Buffer.from(req.headers.authorization||'');
  const expected=Buffer.from(`Bearer ${secret}`);
  if(!secret||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){
    return res.status(401).json({error:'Unauthorized'});
  }
  const token=process.env.META_CAPI_ACCESS_TOKEN;
  if(!token||!process.env.META_PIXEL_ID)return res.status(200).json({skipped:true,reason:'Meta Purchase reporting is not configured'});
  try{
    const result=await reportPendingPurchases(token);
    return res.status(result.failed?503:200).json(result);
  }catch(error){
    console.error('report-purchases',error?.name||'Error');
    return res.status(503).json({error:'Purchase reporting is temporarily unavailable'});
  }
}
