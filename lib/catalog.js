// Source of truth for server-side products and amounts. Client-submitted prices are never trusted.
import localCatalog from '../data/catalog.js';
import fixedProductPrices from '../data/productPrices.js';

const STANDARD_SIZES=['XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL'];

export const normalizeSize=(x)=>{
  const s=String(x||'').toUpperCase().trim();
  const match=s.match(/(?:^|[^A-Z0-9])(XXXXXL|XXXXL|XXXL|XXL|6XL|5XL|4XL|3XL|2XL|XL|XS|S|M|L)(?=$|[^A-Z0-9])/);
  const size=match?match[1]:s;
  return ({XXL:'2XL',XXXL:'3XL',XXXXL:'4XL',XXXXXL:'5XL'})[size]||size||'Free Size';
};

export const normalizeColor=(x)=>String(x||'Default').trim()||'Default';

export async function fetchCatalog(){
  return localCatalog.map(product=>{
    const fixedPrice=fixedProductPrices[product.handle];
    if(!Number.isInteger(fixedPrice)||fixedPrice<239||fixedPrice>299||fixedPrice%10!==9){
      throw new Error(`Fixed product price is missing or invalid for ${product.handle}`);
    }
    return {
      ...product,
      variants:(product.variants||[]).map(variant=>({...variant,price:fixedPrice}))
    };
  });
}

export function sizeFromVariant(v){
  if(v?.size)return normalizeSize(v.size);
  const opts=[v?.option1,v?.option2,v?.option3].filter(Boolean).map(normalizeSize);
  return opts.find(s=>STANDARD_SIZES.includes(s))||'Free Size';
}

export function colorFromVariant(v){
  if(v?.color)return normalizeColor(v.color);
  const opts=[v?.option1,v?.option2,v?.option3].filter(Boolean).map(x=>String(x).trim());
  return normalizeColor(opts.find(x=>!STANDARD_SIZES.includes(normalizeSize(x)))||'Default');
}

// These are real quantity offers: 3 cart items cost 2, and 5 cart items cost 3.
// For larger quantities, the best eligible pack is applied repeatedly across the cart.
export function chargeableQuantity(qty,{offerActive=true}={}){
  const quantity=Number(qty);
  if(!Number.isInteger(quantity)||quantity<1)return 0;
  if(!offerActive)return quantity;
  const packsOfFive=Math.floor(quantity/5);
  const remainder=quantity%5;
  return packsOfFive*3+(remainder>=3?remainder-1:remainder);
}

export function pricedCart(requested,catalog,{offerActive=true}={}){
  if(!Array.isArray(requested)||requested.length<1||requested.length>25)throw new Error('Choose items before payment');
  const index=new Map(catalog.map(p=>[p.handle,p]));
  const lines=[];let subtotalCents=0,totalQuantity=0;
  for(const item of requested){
    const handle=String(item.handle||'');
    const size=normalizeSize(item.size);
    const qty=Number(item.qty);
    if(!Number.isInteger(qty)||qty<1||qty>10)throw new Error('Invalid quantity');
    const p=index.get(handle);if(!p)throw new Error('A cart product is unavailable');
    const available=(p.variants||[]).filter(v=>v.available!==false);
    const availableColors=[...new Set(available.map(colorFromVariant))];
    const requestedColor=item.color?normalizeColor(item.color):(availableColors.length===1?availableColors[0]:'');
    if(!requestedColor)throw new Error(`Select a colour for ${p.title}`);
    const v=available.find(v=>sizeFromVariant(v)===size&&colorFromVariant(v)===requestedColor);
    if(!v)throw new Error(`Selected colour or size is unavailable for ${p.title}`);
    const price=Number(v.price);if(!Number.isFinite(price)||price<=0||Math.abs(Math.round(price*100)-price*100)>0.0001)throw new Error('Invalid product price');
    if(Number.isInteger(v.inventory_quantity)&&v.inventory_quantity>0&&qty>v.inventory_quantity)throw new Error(`Requested quantity is unavailable for ${p.title}`);
    const unitCents=Math.round(price*100);
    const lineSubtotal=unitCents*qty;
    subtotalCents+=lineSubtotal;totalQuantity+=qty;
    if(!Number.isSafeInteger(subtotalCents)||subtotalCents>100000000)throw new Error('Cart exceeds allowed amount');
    lines.push({
      handle,color:requestedColor,size,qty,paidQty:qty,title:p.title,variantId:String(v.id),unitPrice:price,
      lineAmount:lineSubtotal/100,offerSavings:0,
      image:v.image||p.image?.src||p.images?.[0]?.src||''
    });
  }
  let freeQuantity=offerActive?totalQuantity-chargeableQuantity(totalQuantity):0;
  const cheapestFirst=lines.map((line,index)=>({line,index})).sort((a,b)=>a.line.unitPrice-b.line.unitPrice||a.index-b.index);
  for(const {line} of cheapestFirst){
    if(freeQuantity<1)break;
    const free=Math.min(line.qty,freeQuantity);
    line.paidQty=line.qty-free;
    line.offerSavings=free*line.unitPrice;
    line.lineAmount=line.paidQty*line.unitPrice;
    freeQuantity-=free;
  }
  const offerSavings=lines.reduce((sum,line)=>sum+line.offerSavings,0);
  return {lines,subtotal:subtotalCents/100,offerSavings,amount:subtotalCents/100-offerSavings};
}

export function validateAddress(x={}){
  const allowed=['name','phone','line1','area','pin','city','state'];const a={};
  for(const k of allowed){if(typeof x[k]!=='string')throw new Error('Delivery address is incomplete');a[k]=x[k].trim().slice(0,200);if(!a[k])throw new Error('Delivery address is incomplete')}
  if(!/^\d{10}$/.test(a.phone)||!/^\d{6}$/.test(a.pin))throw new Error('Invalid phone number or PIN code');
  return a;
}
