import { colorFromVariant, fetchCatalog, normalizeSize, sizeFromVariant } from '../lib/catalog.js';

const winterAuraBrand=v=>String(v??'').replace(/House of Jackets|VEST3/gi,'WinterAura');

const toProduct=p=>{
  const variants=(p.variants||[]).map(v=>({
    id:String(v.id),
    size:sizeFromVariant(v),
    color:colorFromVariant(v),
    price:Number(v.price||0),
    compareAtPrice:Number(v.compare_at_price||0),
    available:v.available!==false,
    image:v.image||''
  }));
  const available=variants.filter(v=>v.available);
  const first=available[0]||variants[0]||{price:0,compareAtPrice:0};
  const images=[];
  for(const value of [...(p.images||[]).map(x=>x.src),...variants.map(v=>v.image)]){
    if(value&&!images.includes(value))images.push(value);
  }
  const descriptionHtml=winterAuraBrand(p.body_html||'');
  const description=String(p.description||descriptionHtml.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim());
  return {
    handle:p.handle,title:winterAuraBrand(p.title),descriptionHtml,description:winterAuraBrand(description),
    image:p.image?.src||images[0]||'',images,
    price:first.price,compareAtPrice:first.compareAtPrice,
    sizes:[...new Set(available.map(v=>normalizeSize(v.size)))],
    colors:[...new Set(available.map(v=>v.color))],
    variants,
    category:p.collection?.slug||'collection',
    categoryTitle:p.collection?.title||'Collection',
    categoryEyebrow:winterAuraBrand(p.collection?.eyebrow||'WinterAura'),
    categoryDescription:p.collection?.description||''
  };
};

const csvCell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
export default async function handler(req,res){
  if(req.method!=='GET')return res.status(405).json({error:'Method not allowed'});
  try{
    const products=(await fetchCatalog()).map(toProduct);
    if(req.query?.format==='csv'){
      const cols=['handle','title','categoryTitle','price','compareAtPrice','sizes','colors','image','description'];
      res.setHeader('Content-Type','text/csv;charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="winteraura-products.csv"');return res.status(200).send('\ufeff'+[cols.join(','),...products.map(p=>cols.map(k=>csvCell(Array.isArray(p[k])?p[k].join(' | '):p[k])).join(','))].join('\r\n'));
    }
    res.setHeader('Cache-Control','s-maxage=300, stale-while-revalidate=3600');
    return res.status(200).json({products,count:products.length});
  }catch(e){return res.status(502).json({products:[],error:'Product collection temporarily unavailable'});}
}
