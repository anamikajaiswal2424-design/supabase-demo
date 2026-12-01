export default function handler(req,res){
 res.setHeader('Cache-Control','public,s-maxage=300');
 return res.status(200).json({
   googleTagId:process.env.GOOGLE_TAG_ID||'',
   googleAdsPurchaseSendTo:process.env.GOOGLE_ADS_PURCHASE_SEND_TO||'',
   metaPixelId:process.env.META_PIXEL_ID||''
 });
}
