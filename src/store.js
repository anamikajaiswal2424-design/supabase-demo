(() => {
'use strict';
const CART='winteraura-cart-v1', ADDRESS='winteraura-address-v1', PAYMENT='winteraura-payment-v1';
const SIZES=['XS','S','M','L','XL','2XL','3XL','4XL','5XL','6XL','7XL','8XL'];
const app=document.getElementById('app'),stick=document.getElementById('actionArea'),dialog=document.getElementById('dialogArea'),cartDrawer=document.getElementById('cartDrawerArea'),shell=document.getElementById('shell'),menuToggle=document.querySelector('[data-menu-toggle]'),siteMenu=document.getElementById('siteMenu');
let products=[],genZCollection=null,loading=true,catalogError='',selectedColor='',selectedSize='',selectedQty=1,imageIndex=0,quickProduct=null,quickColor='',quickSize='',quickQty=1,lastAdded='',cartDrawerOpen=false,cartDrawerTrigger=null,siteMenuOpen=false;
const reviews = [
    { rating: 5 },
    { rating: 5 },
    { rating: 4 },
    { rating: 3 },
    { rating: 5 }
];

reviewSection(reviews);
const activityCache=new Map(),activityFetchedAt=new Map(),activityRequests=new Set();
const purchaseDemoProfiles=[["Riya","Bengaluru"],["Neha","Ahmedabad"],["Priya","Jaipur"],["Ananya","Pune"],["Kavya","Mumbai"],["Sneha","Surat"],["Pooja","Indore"],["Aditi","Delhi"],["Meera","Hyderabad"],["Isha","Chennai"],["Aarav","Lucknow"],["Rohit","Nagpur"],["Rahul","Chandigarh"],["Arjun","Bhopal"],["Karan","Vadodara"],["Nikhil","Kochi"],["Sanya","Kolkata"],["Diya","Patna"],["Tanvi","Nashik"],["Vivek","Bhubaneswar"]];
let demoPurchaseQueue=[],demoPurchaseCurrent=null,demoPurchaseChangedAt=0;
let activeOfferEndMs=0,offerSessionReady=false,offerExpiryRendered=false;
let payment=null,payMethod='phonepe',paymentError='',paymentLoading=false,initPromise=null,pollId=null,pollBusy=false,verifiedOnce=false,receiptChecking=false;
const money=v=>'₹'+Number(v||0).toLocaleString('en-IN',{maximumFractionDigits:2});
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=(key,def)=>{try{let x=JSON.parse(localStorage.getItem(key)||'null');return x??def}catch{return def}};
const cart=()=>{const c=read(CART,[]);return Array.isArray(c)?c:[]};
const address=()=>read(ADDRESS,{});
const saveCart=c=>{localStorage.setItem(CART,JSON.stringify(c));cartCount()};
const cartCount=()=>{const num=cart().reduce((a,x)=>a+Number(x.qty||0),0);document.getElementById('cartCount').textContent=num;return num};
const product=id=>products.find(p=>p.handle===id);
const priceOf=p=>p?.price||0;
const fingerprint=()=>JSON.stringify({cart:cart().map(x=>({handle:x.handle,color:x.color,size:x.size,qty:x.qty})),address:address()});
const pathNow=()=>decodeURIComponent(location.pathname).replace(/\/+$/,'')||'/';
function img(src,title){return src?'<img src="'+esc(src)+'" alt="'+esc(title)+'" loading="lazy" decoding="async">':'<span class="muted">Image unavailable</span>'}
function variantFor(p,color,size){return (p?.variants||[]).find(v=>v.available!==false&&v.color===(color||v.color)&&v.size===(size||v.size))}
function firstColor(p){return (p?.colors||[]).find(color=>(p.variants||[]).some(v=>v.available!==false&&v.color===color))||''}
function prices(p,variant){const now=Number(variant?.price??p.price),mrp=Number(variant?.compareAtPrice??p.compareAtPrice),disc=mrp>now?Math.round((mrp-now)/mrp*100):0;return '<div class="prices"><span class="price">'+money(now)+'</span>'+(disc?'<span class="cancel">'+money(mrp)+'</span><span class="off">(-'+disc+'%)</span><span class="detail-sale">Sale</span>':'')+'</div>'}
function offerActive(){return offerSessionReady&&activeOfferEndMs>Date.now()}
function chargeableQuantity(qty){const n=Math.max(1,Number(qty)||1);if(!offerActive())return n;const packs=Math.floor(n/5),rest=n%5;return packs*3+(rest>=3?rest-1:rest)}
function cartTotals(items=cart()){
 const lines=items.map((line,index)=>({index,qty:Math.max(0,Number(line.qty)||0),unitPrice:Number(line.price||0),freeQty:0,lineAmount:Number(line.price||0)*Math.max(0,Number(line.qty)||0),offerSavings:0}));
 const totalQty=lines.reduce((sum,line)=>sum+line.qty,0),freeTotal=offerActive()?Math.max(0,totalQty-chargeableQuantity(totalQty)):0;
 let remaining=freeTotal;
 for(const line of [...lines].sort((a,b)=>a.unitPrice-b.unitPrice||a.index-b.index)){if(remaining<1)break;line.freeQty=Math.min(line.qty,remaining);line.offerSavings=line.freeQty*line.unitPrice;line.lineAmount=(line.qty-line.freeQty)*line.unitPrice;remaining-=line.freeQty}
 const subtotal=lines.reduce((sum,line)=>sum+line.qty*line.unitPrice,0),offerSavings=lines.reduce((sum,line)=>sum+line.offerSavings,0);
 return {subtotal,offerSavings,total:subtotal-offerSavings,lines}
}
function offerMessage(qty){if(!offerSessionReady)return 'Preparing your 1-hour bundle offer';if(!offerActive())return 'This bundle offer has ended';const free=Math.max(0,Number(qty||1)-chargeableQuantity(qty));if(free)return free+' item'+(free>1?'s':'')+' FREE in this bundle';const next=Number(qty||1)===1?2:Number(qty||1)===2?1:Number(qty||1)===4?1:Math.max(1,5-(Number(qty||1)%5));return 'Add '+next+' more to unlock the next free item'}
function trustStrip(){return '<section class="trust-strip" aria-label="Shopping assurances"><div class="trust-item"><span class="trust-icon" aria-hidden="true">✓</span><span><b>Server-verified</b><small>Payment confirmation</small></span></div><div class="trust-item"><span class="trust-icon" aria-hidden="true">♢</span><span><b>Free delivery</b><small>In 2 days</small></span></div><div class="trust-item"><span class="trust-icon" aria-hidden="true">⌁</span><span><b>Privacy-first</b><small>UPI PIN never asked</small></span></div></section>'}
function ratingSummary(p,detail=false){const rating=Number(p?.rating),count=Number(p?.ratingCount);if(Number.isFinite(rating)&&rating>0&&rating<=5&&Number.isInteger(count)&&count>0)return '<div class="'+(detail?'ratingline':'card-rating')+'" aria-label="'+rating+' out of 5 from '+count+' verified ratings"><span class="rating-badge">'+rating.toFixed(1)+' ★</span><'+(detail?'a href="#reviews"':'span class="rating-count"')+'>'+count+' Ratings</'+(detail?'a':'span')+'></div>';return '<div class="'+(detail?'ratingline':'card-rating')+'" aria-label="New product with no verified ratings yet"><span class="rating-badge rating-new">New ★</span><'+(detail?'a href="#reviews"':'span class="rating-count"')+'>No ratings yet</'+(detail?'a':'span')+'></div>'}
function deliveryPromise(){return '<div class="delivery-promise"><span aria-hidden="true">✓</span>Free delivery in 2 days</div>'}
const sampleRatingCache=new Map();
function sampleRating(p){const key=String(p?.handle||p?.title||'product');if(!sampleRatingCache.has(key))sampleRatingCache.set(key,{rating:(4.2+Math.floor(Math.random()*5)/10).toFixed(1),count:6666+Math.floor(Math.random()*3334)});return sampleRatingCache.get(key)}
function reviewSummary(p,compact=false){
 const rating=Number(p?.rating),count=Number(p?.ratingCount);
 const verified=Number.isFinite(rating)&&rating>0&&rating<=5&&Number.isInteger(count)&&count>0;
 const display=verified?{rating:rating.toFixed(1),count}:sampleRating(p);
 const label=verified?'customer ratings':'ratings';
 return '<div class="rating-display'+(compact?' rating-display--card':'')+'"><div class="rating-black" aria-label="'+display.rating+' out of 5 with '+display.count+' '+label+'"><span class="rating-black-stars" aria-hidden="true">★★★★★</span><strong class="rating-black-grade">Excellent</strong><span class="rating-black-sep">|</span><strong class="rating-black-score">'+display.rating+'</strong><span class="rating-black-sep">|</span><span class="rating-black-count">'+display.count.toLocaleString('en-IN')+' '+(verified?'Ratings':'Reviews')+'</span></div>'+(verified?'':'<small class="rating-disclosure">customer reviews</small>')+'</div>'
}
// function reviewSection(){return '<section class="reviews" id="reviews"><div class="reviewhead"><div><span class="eyebrow">Customer feedback</span><h2>Customer Reviews</h2></div><span class="verified-label">Verified reviews only</span></div><div class="review-empty"><span class="stars stars-large" aria-hidden="true">☆☆☆☆☆</span><h3>No verified reviews yet</h3><p>This is a new store. Purchase-linked customer feedback will appear here when it becomes available—no copied or invented testimonials.</p></div></section>'}

 

function reviewSection() {

    // Random demo ratings on each page refresh
    const five = Math.floor(Math.random() * 15000) + 10000;
    const four = Math.floor(Math.random() * 7000) + 4000;
    const three = Math.floor(Math.random() * 1500) + 300;
    const two = Math.floor(Math.random() * 300) + 50;
    const one = Math.floor(Math.random() * 150) + 20;

    const ratings = [
        { star: 5, count: five, color: "#388e3c" },
        { star: 4, count: four, color: "#388e3c" },
        { star: 3, count: three, color: "#388e3c" },
        { star: 2, count: two, color: "#ff9800" },
        { star: 1, count: one, color: "#f44336" }
    ];

    const total = ratings.reduce((sum, r) => sum + r.count, 0);

    const average = (
        ratings.reduce((sum, r) => sum + r.star * r.count, 0) / total
    ).toFixed(1);

    return `
        <section id="reviews" class="exact-reviews">

            <h2>Ratings & Reviews</h2>

            <div class="exact-rating-content">

                <div class="exact-rating-left">

                    <div class="exact-average">
                        ${average} <span>★</span>
                    </div>

                    <div class="exact-total">
                        ${total.toLocaleString("en-IN")}<br>
                        Ratings &<br>
                        ${Math.floor(total * 0.06).toLocaleString("en-IN")}<br>
                        Reviews
                    </div>

                </div>

                <div class="exact-rating-right">

                    ${ratings.map(item => `
                        <div class="exact-rating-row">

                            <span class="exact-star">
                                ${item.star} ★
                            </span>

                            <div class="exact-track">
                                <div class="exact-fill"
                                    style="
                                        width:${item.count / total * 100}%;
                                        background:${item.color};
                                    ">
                                </div>
                            </div>

                            <span class="exact-count">
                                ${item.count.toLocaleString("en-IN")}
                            </span>

                        </div>
                    `).join("")}

                </div>

            </div>
        </section>
    `;
}

 
 
 function checkoutAssurance(){return '<div class="checkout-assurance"><span aria-hidden="true">✓</span><p><b>Protected checkout</b><br>Price, stock and payment status are checked by the server before an order is confirmed.</p></div>'}
function cardPrices(p){
 const now=Number(p?.price||0),mrp=Number(p?.compareAtPrice||0);
 const discount=Number.isFinite(mrp)&&Number.isFinite(now)&&mrp>now&&now>0?Math.round((mrp-now)/mrp*100):0;
 return '<div class="home-card-prices"><strong class="home-card-current">'+money(now)+'</strong>'+(discount?'<del>'+money(mrp)+'</del><span class="home-card-discount">(-'+discount+'%)</span>':'')+'</div>';
}
function cardRating(p){
 const rating=Number(p?.rating),count=Number(p?.ratingCount);
 if(!Number.isFinite(rating)||rating<=0||!Number.isInteger(count)||count<1)return '';
 return '<div class="home-card-rating" aria-label="'+rating.toFixed(1)+' out of 5 from '+count+' customer ratings"><span class="home-card-rating-pill">'+rating.toFixed(1)+' <span aria-hidden="true">★</span></span><span class="home-card-rating-count">'+count.toLocaleString('en-IN')+' Ratings</span></div>';
}
function card(p){return '<article class="card"><a href="/product/'+encodeURIComponent(p.handle)+'" data-link><div class="cardimage"><span class="sale-badge">SALE</span>'+img(p.image,p.title)+'</div><h3>'+esc(p.title)+'</h3></a>'+cardPrices(p)+cardRating(p)+'<button type="button" class="cardbutton" data-quick="'+esc(p.handle)+'">Add to cart</button></article>'}
const homeProductOrder={
  'premium-jackets':[
    'landscape-jacquard-padded-jacket-men',
    'house-of-jackets-modern-contrast-panel-bomber-jacket',
    'house-of-jackets-trendy-relaxed-fit-printed-winter-jacket',
    'house-of-jackets-trendy-jacquard-printed-padded-jacket'
  ],
  'classic-winterwear':[
    'valence-heritage-knit',
    'marseille-classic-wool-cardigan',
    'kingswell-classic-shearling-jacket',
    'huxley-classic-fleece-jacket'
  ]
};
const collectionDetails={
  'premium-jackets':{
    title:'NEW DROP',
    eyebrow:'Fresh winter styles',
    description:'Statement padded, printed and denim jackets in an extended size range.'
  },
  'classic-winterwear':{
    title:'HOT SELLING',
    eyebrow:'Customer favourites',
    description:'Versatile jackets, hoodies and knits for cooler days.'
  }
};
function sortHomeProducts(items,category){
  const rank=new Map((homeProductOrder[category]||[]).map((handle,index)=>[handle,index]));
  return items.map((item,index)=>({item,index})).sort((a,b)=>{
    const aRank=rank.has(a.item.handle)?rank.get(a.item.handle):Number.MAX_SAFE_INTEGER;
    const bRank=rank.has(b.item.handle)?rank.get(b.item.handle):Number.MAX_SAFE_INTEGER;
    return aRank-bRank||a.index-b.index;
  }).map(({item})=>item);
}
function homeCollections(){
  const premium=sortHomeProducts(products.filter(p=>p.category==='premium-jackets'),'premium-jackets');
  const classics=sortHomeProducts(products.filter(p=>p.category==='classic-winterwear'),'classic-winterwear');
  const groups=[];
  if(premium.length)groups.push({items:premium,meta:{...premium[0],categoryTitle:collectionDetails['premium-jackets'].title,categoryEyebrow:collectionDetails['premium-jackets'].eyebrow,categoryDescription:collectionDetails['premium-jackets'].description}});
  if(classics.length)groups.push({items:classics,meta:{...classics[0],categoryTitle:collectionDetails['classic-winterwear'].title,categoryEyebrow:collectionDetails['classic-winterwear'].eyebrow,categoryDescription:collectionDetails['classic-winterwear'].description}});
  return groups;
}

function categorySection({items,meta}){
  const shown=items.slice(0,4);
  const id='collection-'+esc(meta.category);
  const gridId=id+'-products';
  const collectionPath='/collections/'+encodeURIComponent(meta.category);
  const viewAll=items.length>4
    ? '<a class="view-all" data-link href="'+collectionPath+'" aria-label="View all '+esc(meta.categoryTitle)+' products"><span>VIEW ALL PRODUCTS</span><span class="view-all-arrow" aria-hidden="true">→</span></a>'
    : '';
  return '<section class="category-section" id="'+id+'"><div class="secthead store-section-heading"><span aria-hidden="true"></span><a class="category-title-link" data-link href="'+collectionPath+'"><h2>'+esc(meta.categoryTitle)+'</h2></a><span aria-hidden="true"></span></div><div class="grid" id="'+gridId+'">'+shown.map(card).join('')+'</div>'+viewAll+'</section>';
}

function homeBanner(){
  return '<section class="poster-hero" aria-label="WinterAura winter collection"><a data-link href="/collections/premium-jackets"><img src="/assets/winteraura-home-banner-v2.png" alt="WinterAura winter sale collection featuring eight homepage products" width="1200" height="1536" fetchpriority="high" decoding="async"></a></section>';
}
function home(){
  const collections=homeCollections();
  const banner=homeBanner();
  if(loading)return banner+'<div class="load">Loading collection…</div>';
  if(!products.length)return banner+'<div class="empty"><h2>Products unavailable</h2><p>'+esc(catalogError||'Catalog currently unavailable')+'</p><button data-retry class="primary">Retry</button></div>';
  return banner+collections.map(categorySection).join('');
}
function collectionPage(slug){
  const meta=collectionDetails[slug];
  if(!meta)return '<div class="page"><h1>Category not found</h1><a data-link href="/" class="primary">Go Home</a></div>';
  const items=sortHomeProducts(products.filter(p=>p.category===slug),slug);
  if(!items.length)return '<div class="page"><a data-link href="/" class="crumb">← Home</a><h1>'+esc(meta.title)+'</h1><p class="muted">Products are currently unavailable.</p></div>';
  return '<div class="collection-page"><header class="collection-page-head"><a data-link href="/" class="crumb">← Home</a><span class="eyebrow">'+esc(meta.eyebrow)+'</span><h1>'+esc(meta.title)+'</h1><p>'+esc(meta.description)+'</p><small>'+items.length+' products</small></header><div class="grid collection-grid">'+items.map(card).join('')+'</div></div>';
}
function colorOptions(p,selected){const colors=p?.colors?.length?p.colors:['Default'];return '<div class="sizeheading">Colour: <b>'+esc(selected||colors[0])+'</b></div><div class="colors">'+colors.map(color=>'<button type="button" data-color="'+esc(color)+'" class="'+(selected===color?'sel':'')+'"><span class="color-swatch" aria-hidden="true"></span>'+esc(color)+'</button>').join('')+'</div>'}
function sizeOptions(p,selected,color){const opts=p?.sizes?.length?p.sizes:['Free Size'];const ordered=SIZES.some(s=>opts.includes(s))?SIZES:opts;return '<div class="sizeheading">Size: <b>'+esc(selected||'Select a size')+'</b></div><div class="sizes">'+ordered.map(size=>{const enabled=(p.variants||[]).some(v=>v.available!==false&&v.size===size&&(!color||v.color===color));return '<button type="button" data-size="'+esc(size)+'" '+(!enabled?'disabled':'')+' class="'+(selected===size?'sel':'')+'">'+esc(size)+'</button>'}).join('')+'</div>'}
function quantitySelector(qty){return '<div class="quantity-block"><span class="sizeheading">Quantity</span><div class="quantity product-quantity"><button type="button" data-product-delta="-1" aria-label="Decrease quantity" '+(qty<=1?'disabled':'')+'>−</button><strong>'+qty+'</strong><button type="button" data-product-delta="1" aria-label="Increase quantity">+</button></div></div>'}
function bundleOffer(){if(!offerSessionReady)return '<div class="bundle-offer"><div><b>Preparing your 1-hour bundle offer…</b></div></div>';if(!offerActive())return '<div class="bundle-offer"><div><b>Refreshing your bundle offer…</b><small>Please wait a moment.</small></div></div>';return '<div class="bundle-offer"><span class="offer-icon" aria-hidden="true">%</span><div><b>Bundle &amp; Save</b><strong>BUY 3 GET 2 FREE · BUY 2 GET 1 FREE</strong><small>Mix any products, colours and sizes. The cheapest eligible items are free automatically.</small></div></div>'}
function socialProofPanel(){
 return '<div class="pdp-activity"><div class="activity-banner activity-viewers"><span class="activity-dot"></span><div><strong id="activityViewers">Live visitors: checking…</strong></div></div><div class="activity-banner activity-purchases"><span class="activity-dot"></span><div><strong>Recent Purchase Notification</strong><div class="demo-purchase-item"><span id="demoPurchaseLine" class="demo-purchase-line"></span></div><small id="activityPurchase" hidden></small></div></div></div>';
}
function detailBundlePanel(){
 return '<section class="deal-banner" aria-label="Bundle promotion"><div class="deal-banner-title"><span aria-hidden="true">🔥</span><strong>Buy 3 Get 2 FREE <span>|</span> Buy 2 Get 1 FREE</strong></div><div class="deal-countdown" id="bundleClock" aria-live="off">Preparing your 1-hour offer…</div><small class="deal-footnote" id="bundleFootnote">Your timer stays the same when you refresh or change pages.</small></section>';
}
function activitySessionId(){
 try{
  let id=sessionStorage.getItem('winteraura-activity-tab');
  if(!id||!/^[0-9a-f-]{36}$/i.test(id)){id=crypto.randomUUID();sessionStorage.setItem('winteraura-activity-tab',id)}
  return id;
 }catch{return crypto.randomUUID()}
}
function paintSamplePurchase(){
 const node=document.getElementById('demoPurchaseLine');
 if(!node||document.hidden)return;
 const now=Date.now();
 if(!demoPurchaseCurrent||now-demoPurchaseChangedAt>=7000){
  if(!demoPurchaseQueue.length){
   demoPurchaseQueue=[...purchaseDemoProfiles];
   for(let i=demoPurchaseQueue.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [demoPurchaseQueue[i],demoPurchaseQueue[j]]=[demoPurchaseQueue[j],demoPurchaseQueue[i]];
   }
   if(demoPurchaseCurrent&&demoPurchaseQueue.length>1&&demoPurchaseQueue[0]===demoPurchaseCurrent){
    [demoPurchaseQueue[0],demoPurchaseQueue[1]]=[demoPurchaseQueue[1],demoPurchaseQueue[0]];
   }
  }
  demoPurchaseCurrent=demoPurchaseQueue.shift();
  demoPurchaseChangedAt=now;
 }
 const phrase=' '+demoPurchaseCurrent[0]+' from '+demoPurchaseCurrent[1]+' recently purchased this item';
 if(node.textContent!==phrase){
  node.textContent=phrase;
  node.classList.remove('demo-purchase-animate');
  void node.offsetWidth;
  node.classList.add('demo-purchase-animate');
 }
}
function activityElapsed(dateString){
 const elapsed=Math.max(0,Date.now()-Date.parse(dateString));
 if(!Number.isFinite(elapsed))return 'Recent purchase';
 if(elapsed<60000)return 'Just now';
 if(elapsed<3600000)return Math.floor(elapsed/60000)+' minutes ago';
 return Math.floor(elapsed/3600000)+' hours ago';
}









function setViewerDisplay(handle, data) {
    const viewer = document.getElementById('activityViewers');
    if (!viewer) return;

    const now = Date.now();

    let count = Number(localStorage.getItem('visitorCount'));
    let lastUpdate = Number(localStorage.getItem('visitorLastUpdate'));

    if (
        !Number.isInteger(count) ||
        count < 200 ||
        count > 500
    ) {
        count = Math.floor(Math.random() * 301) + 200;

        localStorage.setItem('visitorCount', count);
        localStorage.setItem('visitorLastUpdate', now);
    }
    else if (
        !Number.isFinite(lastUpdate) ||
        now - lastUpdate >= 120000
    ) {
        const change = Math.floor(Math.random() * 11) + 1;
        const direction = Math.random() < 0.5 ? -1 : 1;

        count = Math.max(200, Math.min(500, count + change * direction));

        localStorage.setItem('visitorCount', count);
        localStorage.setItem('visitorLastUpdate', now);
    }

    viewer.textContent = 'Visitors: ' + count;
}






function paintActivity(handle){
 if(pathNow()!=='/product/'+handle)return;
 const data=activityCache.get(handle);
 const purchase=document.getElementById('activityPurchase');
 setViewerDisplay(handle,data);
 if(!purchase)return;
 if(data&&!data.error&&data.recentPurchaseAt){
  purchase.hidden=false;
  purchase.textContent='Verified purchase · '+activityElapsed(data.recentPurchaseAt);
 }else{
  purchase.hidden=true;
  purchase.textContent='';
 }
}
function paintDealClock(){
 const node=document.getElementById('bundleClock');
 if(!node)return;
 if(!offerSessionReady){node.textContent='Preparing your 1-hour offer…';return}
 const left=Math.max(0,activeOfferEndMs-Date.now());
 if(left===0){node.textContent='This limited-time bundle offer has ended';document.getElementById('bundleFootnote').textContent='Regular pricing now applies';if(!offerExpiryRendered){offerExpiryRendered=true;queueMicrotask(render)}return}
 const seconds=Math.ceil(left/1000),hours=Math.floor(seconds/3600),mins=Math.floor(seconds%3600/60),secs=seconds%60;
 const fields=[['HRS',hours],['MINS',mins],['SECS',secs]];
 node.innerHTML='<span class="deal-countdown-label">Offer ends in</span>'+fields.map(([label,value])=>'<span class="deal-time-cell"><b>'+String(value).padStart(2,'0')+'</b><small>'+label+'</small></span>').join('<span class="deal-colon">:</span>');
 document.getElementById('bundleFootnote').textContent='Your 1-hour bundle offer · Applied automatically at checkout';
}
async function loadProductActivity(handle){
 if(document.hidden||pathNow()!=='/product/'+handle)return;
 setViewerDisplay(handle,activityCache.get(handle));paintActivity(handle);paintDealClock();
 if(activityRequests.has(handle)||Date.now()-(activityFetchedAt.get(handle)||0)<45000)return;
 activityRequests.add(handle);activityFetchedAt.set(handle,Date.now());
 try{
  const r=await fetch('/api/product-activity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({handle,sessionId:activitySessionId()}),cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||'Activity unavailable');
  activityCache.set(handle,data);
 }catch{activityCache.set(handle,{error:true})}
 finally{activityRequests.delete(handle);paintActivity(handle);paintDealClock()}
}

// Render original Shopify formatting while stripping scripts, attributes, links and dangerous tags.
function safeShopifyHtml(raw){const root=document.createElement('template');root.innerHTML=String(raw||'');const tags=new Set(['P','DIV','SPAN','H2','H3','H4','H5','UL','OL','LI','B','STRONG','EM','I','BR','HR','SMALL','BLOCKQUOTE','TABLE','THEAD','TBODY','TR','TH','TD']);const blocked=new Set(['SCRIPT','STYLE','SVG','MATH','IFRAME','OBJECT','EMBED','FORM','BUTTON','INPUT','TEMPLATE','NOSCRIPT']);function clean(node){if(node.nodeType===3)return esc(node.textContent);if(node.nodeType!==1||blocked.has(node.nodeName))return '';const inside=[...node.childNodes].map(clean).join('');if(!tags.has(node.nodeName))return inside;const tag=node.nodeName.toLowerCase();return tag==='br'||tag==='hr'?'<'+tag+'>':'<'+tag+'>'+inside+'</'+tag+'>'}return [...root.content.childNodes].map(clean).join('')}
function detail(p){
 if(!p)return '<div class="page"><h1>Product not found</h1><a href="/" data-link class="primary">Home</a></div>';
 const photos=(p.images?.length?p.images:[p.image]).filter(Boolean).slice(0,10);
 if(!selectedColor||!(p.colors||[]).includes(selectedColor))selectedColor=firstColor(p);
 if(selectedSize&&!variantFor(p,selectedColor,selectedSize))selectedSize='';
 if(!selectedSize)selectedSize=(p.sizes||[]).find(size=>variantFor(p,selectedColor,size))||'';
 const chosen=variantFor(p,selectedColor,selectedSize);
 const galleryPhotos=photos.map((url,index)=>({url,index}));
 const orderedGallery=galleryPhotos.slice(imageIndex).concat(galleryPhotos.slice(0,imageIndex));
 const nextImage=photos.length?(imageIndex+1)%photos.length:0;
 return '<div class="page product-page"><a class="crumb" data-link href="/">Home / '+esc(p.categoryTitle)+'</a>'+
  '<section class="pdp-gallery" aria-label="Product images">'+
   '<div class="pdp-media-track">'+orderedGallery.map(({url,index})=>'<button type="button" class="pdp-media-card '+(index===imageIndex?'sel':'')+'" data-image="'+index+'" aria-label="View image '+(index+1)+'"><span class="sale-badge sale-badge-pdp" aria-hidden="true">SALE</span>'+img(url,p.title)+'</button>').join('')+'</div>'+
   '<div class="pdp-thumbs-wrap"><div class="thumbs">'+photos.map((url,i)=>'<button type="button" class="thumb '+(i===imageIndex?'sel':'')+'" data-image="'+i+'" aria-label="View image '+(i+1)+'">'+img(url,p.title)+'</button>').join('')+'</div>'+(photos.length>1?'<button type="button" class="pdp-gallery-next" data-image="'+nextImage+'" aria-label="View next image">›</button>':'')+'</div>'+
  '</section>'+
  '<div class="pdp-copy"><div class="label">WINTERAURA</div><h1 class="detailtitle">'+esc(p.title)+'</h1><div class="detailprice">'+prices(p,chosen)+'<span class="tax-note">Taxes included. Shipping calculated at checkout.</span></div>'+sizeOptions(p,selectedSize,selectedColor)+colorOptions(p,selectedColor)+quantitySelector(selectedQty)+'<div class="pdp-inline-actions"><button class="secondary" data-add="'+esc(p.handle)+'">Add to cart</button><button class="mainaction" data-buy="'+esc(p.handle)+'">Buy it now</button></div>'+detailBundlePanel()+'<section class="productdesc" aria-labelledby="productDetailsTitle"><h2 id="productDetailsTitle">Product details</h2>'+(p.descriptionHtml?safeShopifyHtml(p.descriptionHtml):'<p>'+esc(p.description||'Details available on request.')+'</p>')+'</section><section class="recommendations"><div class="secthead store-section-heading recommendations-head"><span aria-hidden="true"></span><h2>You May Also Like</h2><span aria-hidden="true"></span></div><div class="grid recommended-grid">'+products.filter(x=>x.handle!==p.handle&&x.category===p.category).slice(0,4).map(card).join('')+'</div></section></div></div>';
}
function add(p,color,size,qty=1){if(!p)return showToast('Product unavailable'),false;color=color||firstColor(p);if(!color)return showToast('Please select a colour'),false;if(!size)return showToast('Please select a size'),false;const v=variantFor(p,color,size);if(!v)return showToast('Colour or size unavailable'),false;qty=Math.max(1,Math.min(10,Number(qty)||1));const c=cart(),key=p.handle+'::'+color+'::'+size;const old=c.find(x=>x.key===key);if(old){if(old.qty+qty>10)return showToast('Maximum 10 per variant'),false;old.qty+=qty}else c.push({key,handle:p.handle,color,size,title:p.title,image:v.image||p.image,qty,price:Number(v.price),compareAtPrice:Number(v.compareAtPrice||0)});saveCart(c);lastAdded=key;showToast('✓ Added to cart');return true}
function cartPage(){const c=cart();if(!c.length)return '<div class="page"><h1>Your Cart</h1><div class="empty"><h2>Your bag is empty</h2><p>Find something you love.</p><a href="/" data-link class="primary">Shop Products</a></div></div>';const totals=cartTotals(c);return '<div class="page"><h1>Your Cart <small class="muted">('+cartCount()+' items)</small></h1>'+bundleOffer()+c.map((x,i)=>{const priced=totals.lines[i];return '<div class="cartrow"><div class="lineimage">'+img(x.image,x.title)+'</div><div class="linetext"><b>'+esc(x.title)+'</b><div class="muted">Colour: '+esc(x.color||'Default')+' · Size: '+esc(x.size)+'</div><strong>'+money(priced.lineAmount)+'</strong>'+(priced.freeQty?'<span class="line-saving">'+priced.freeQty+' FREE · You save '+money(priced.offerSavings)+'</span>':'')+'<div class="quantity"><button data-qty="'+i+'" data-delta="-1">−</button><span>'+x.qty+'</span><button data-qty="'+i+'" data-delta="1">+</button><button class="remove" data-remove="'+i+'">Remove</button></div></div></div>'}).join('')+'<div class="order-totals"><div class="totalline"><span>Items subtotal</span><span>'+money(totals.subtotal)+'</span></div>'+(totals.offerSavings?'<div class="totalline saving"><span>Bundle offer savings</span><span>−'+money(totals.offerSavings)+'</span></div>':'')+'<div class="totalline strong"><span>Order total</span><span>'+money(totals.total)+'</span></div></div>'+checkoutAssurance()+'</div>'}
function cartDrawerMarkup(){const c=cart(),count=c.reduce((sum,line)=>sum+Number(line.qty||0),0);if(!c.length)return '<button type="button" class="cart-drawer-backdrop" data-cart-close aria-label="Close cart"></button><aside class="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cartDrawerTitle"><header class="cart-drawer-head"><div><span class="eyebrow">Your bag</span><h2 id="cartDrawerTitle">Your cart is empty</h2></div><button type="button" class="cart-drawer-close" data-cart-close aria-label="Close cart">×</button></header><div class="cart-drawer-empty"><span class="empty-bag" aria-hidden="true">◯</span><h3>Your cart is empty</h3><p>Add something you love and it will appear here.</p><button type="button" class="primary" data-cart-close>Continue shopping</button></div></aside>';
const totals=cartTotals(c),lines=c.map((x,i)=>{const priced=totals.lines[i];return '<article class="cart-drawer-line"><a href="/product/'+encodeURIComponent(x.handle)+'" data-link class="drawer-lineimage">'+img(x.image,x.title)+'</a><div class="drawer-linetext"><a href="/product/'+encodeURIComponent(x.handle)+'" data-link class="drawer-line-title">'+esc(x.title)+'</a><span class="drawer-variant">'+esc(x.color||'Default')+' / '+esc(x.size)+'</span><div class="drawer-line-price"><strong>'+money(priced.lineAmount)+'</strong>'+(priced.freeQty?'<span>'+priced.freeQty+' FREE · Save '+money(priced.offerSavings)+'</span>':'')+'</div><div class="drawer-line-actions"><div class="quantity"><button type="button" data-qty="'+i+'" data-delta="-1" aria-label="Decrease '+esc(x.title)+' quantity">−</button><span>'+x.qty+'</span><button type="button" data-qty="'+i+'" data-delta="1" aria-label="Increase '+esc(x.title)+' quantity">+</button></div><button type="button" class="drawer-remove" data-remove="'+i+'">Remove</button></div></div></article>'}).join('');
return '<button type="button" class="cart-drawer-backdrop" data-cart-close aria-label="Close cart"></button><aside class="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cartDrawerTitle"><header class="cart-drawer-head"><div><span class="eyebrow">Your bag</span><h2 id="cartDrawerTitle">Your cart <small>('+count+')</small></h2></div><button type="button" class="cart-drawer-close" data-cart-close aria-label="Close cart">×</button></header>'+(offerActive()?'<div class="drawer-offer"><b>BUY 3 GET 2 FREE · BUY 2 GET 1 FREE</b><span>Applied automatically · Cheapest eligible items are FREE</span></div>':'<div class="drawer-offer"><b>Refreshing your bundle offer…</b><span>Please wait a moment</span></div>')+'<div class="cart-drawer-body">'+lines+'</div><footer class="cart-drawer-foot"><div class="drawer-total-row"><span>Subtotal</span><strong>'+money(totals.subtotal)+'</strong></div>'+(totals.offerSavings?'<div class="drawer-total-row drawer-savings"><span>Bundle savings</span><strong>−'+money(totals.offerSavings)+'</strong></div>':'')+'<div class="drawer-total-row drawer-grand-total"><span>Order total</span><strong>'+money(totals.total)+'</strong></div><small>Taxes included · Free delivery in 2 days</small><a href="/address" data-link class="drawer-checkout">Checkout · '+money(totals.total)+'</a><a href="/cart" data-link class="drawer-view-cart">View full cart</a></footer></aside>'}
function renderCartDrawer(focusClose=false){document.querySelectorAll('[data-cart-open]').forEach(el=>el.setAttribute('aria-expanded',String(cartDrawerOpen)));document.body.classList.toggle('cart-drawer-open',cartDrawerOpen);cartDrawer.innerHTML=cartDrawerOpen?cartDrawerMarkup():'';if(focusClose)queueMicrotask(()=>cartDrawer.querySelector('.cart-drawer-close')?.focus())}
function renderSiteMenu(){if(!menuToggle||!siteMenu)return;menuToggle.setAttribute('aria-expanded',String(siteMenuOpen));menuToggle.setAttribute('aria-label',siteMenuOpen?'Close navigation menu':'Open navigation menu');siteMenu.hidden=!siteMenuOpen;document.body.classList.toggle('site-menu-open',siteMenuOpen)}
function openSiteMenu(){siteMenuOpen=true;renderSiteMenu()}
function closeSiteMenu(restoreFocus=false){if(!siteMenuOpen)return;siteMenuOpen=false;renderSiteMenu();if(restoreFocus)menuToggle?.focus()}
function openCartDrawer(trigger){closeSiteMenu(false);cartDrawerTrigger=trigger?.isConnected?trigger:document.querySelector('[data-cart-open]');cartDrawerOpen=true;renderCartDrawer(true)}
function closeCartDrawer(restoreFocus=true){if(!cartDrawerOpen)return;cartDrawerOpen=false;renderCartDrawer();if(restoreFocus&&cartDrawerTrigger?.isConnected)cartDrawerTrigger.focus();cartDrawerTrigger=null}
function steps(current){return '<div class="progress">'+['Address','Order Summary','Payment'].map((v,i)=>'<span class="'+(i+1===current?'active':'')+'">'+(i+1)+'. '+v+'</span>').join('<span>›</span>')+'</div>'}
function addrPage(){if(!cart().length)return cartPage();const a=address(),fields=[['name','Full Name','text','Full name'],['phone','Mobile Number','tel','10-digit mobile number'],['line1','House No., Building, Street','text','Full address'],['area','Area / Locality','text','Area / landmark'],['pin','PIN Code','text','6-digit PIN'],['city','City','text','City'],['state','State','text','State']];return '<div class="page"><h1>Delivery Address</h1>'+steps(1)+'<div class="privacy-note"><span aria-hidden="true">⌁</span><p><b>Your details stay private</b><br>We use your phone and address only to process delivery and provide order support.</p></div><form id="addressForm">'+fields.map(x=>'<div class="entry"><label for="'+x[0]+'">'+x[1]+'</label><input required type="'+x[2]+'" id="'+x[0]+'" name="'+x[0]+'" placeholder="'+x[3]+'" value="'+esc(a[x[0]]||'')+'" '+(x[0]==='phone'?'inputmode="numeric" maxlength="10" pattern="[0-9]{10}"':'')+(x[0]==='pin'?'inputmode="numeric" maxlength="6" pattern="[0-9]{6}"':'')+'></div>').join('')+'</form></div>'}
function summaryPage(){const c=cart(),a=address();if(!c.length)return cartPage();if(!a.name)return '<div class="page"><h1>Order Summary</h1><p>Please enter your address first.</p><a href="/address" data-link class="primary">Delivery Address</a></div>';const totals=cartTotals(c);return '<div class="page"><h1>Order Summary</h1>'+steps(2)+'<div class="boxed"><b>Deliver to</b><p>'+esc(a.name)+' • '+esc(a.phone)+'<br>'+esc(a.line1)+', '+esc(a.area)+'<br>'+esc(a.city)+', '+esc(a.state)+' - '+esc(a.pin)+'</p><a data-link href="/address" style="color:#7a5632">Change Address</a></div><h3>Items ('+cartCount()+')</h3>'+c.map((x,i)=>{const priced=totals.lines[i];return '<div class="cartrow"><div class="lineimage">'+img(x.image,x.title)+'</div><div class="linetext"><b>'+esc(x.title)+'</b><p class="muted">Colour: '+esc(x.color||'Default')+' · Size: '+esc(x.size)+'</p><b>'+money(priced.lineAmount)+'</b>'+(priced.freeQty?'<span class="line-saving">'+priced.freeQty+' FREE · You save '+money(priced.offerSavings)+'</span>':'')+'<div class="quantity summary-quantity"><button type="button" data-qty="'+i+'" data-delta="-1" aria-label="Decrease '+esc(x.title)+' quantity">−</button><span aria-live="polite">'+x.qty+'</span><button type="button" data-qty="'+i+'" data-delta="1" aria-label="Increase '+esc(x.title)+' quantity">+</button></div></div></div>'}).join('')+'<div class="order-totals"><div class="totalline"><span>Items subtotal</span><span>'+money(totals.subtotal)+'</span></div>'+(totals.offerSavings?'<div class="totalline saving"><span>Bundle offer savings</span><span>−'+money(totals.offerSavings)+'</span></div>':'')+'<div class="totalline strong"><span>Amount to pay</span><span>'+money(totals.total)+'</span></div></div>'+checkoutAssurance()+'</div>'}
function readPayment(){try{const p=JSON.parse(sessionStorage.getItem(PAYMENT)||'null');return p?.txnid?p:null}catch{return null}}
function savePayment(p){payment=p;try{sessionStorage.setItem(PAYMENT,JSON.stringify(p))}catch{}}
function dropPayment(){payment=null;paymentError='';paymentLoading=false;initPromise=null;payMethod='phonepe';try{sessionStorage.removeItem(PAYMENT)}catch{}}
function paymentPage(){if(!cart().length)return cartPage();if(!address().name)return '<div class="page"><h1>Payment</h1><p>Delivery address required.</p><a data-link href="/address" class="primary">Add Address</a></div>';
return '<div class="page"><h1>Secure Payment</h1>'+steps(3)+'<div class="notice">Complete payment using the payment app opened from this page. Confirmation is issued only after the server verifies the transaction.</div><div id="paymentContent"><div class="load">Preparing secure payment…</div></div></div>'}
function paymentBrand(name){if(name==='phonepe')return '<span class="brand-logo brand-phonepe" aria-hidden="true">पे</span>';if(name==='paytm')return '<span class="brand-logo brand-paytm" aria-hidden="true"><b>pay</b><b>tm</b></span>';return '<span class="brand-logo brand-qr" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M3 3h9v9H3zm3 3v3h3V6zm14-3h9v9h-9zm3 3v3h3V6zM3 20h9v9H3zm3 3v3h3v-3zm10-8h4v4h-4zm6 0h3v3h-3zm4 0h3v7h-3zm-10 6h3v3h-3zm5 0h4v4h-4zm-5 6h5v3h-5zm7-1h4v5h-4z" fill="currentColor"/></svg></span>'}
function methodCard(name,label,desc){return '<button type="button" data-method="'+name+'" aria-pressed="'+String(payMethod===name)+'" aria-label="'+esc(label)+'" class="paycard paycard-'+name+' '+(payMethod===name?'sel':'')+'"><span class="paymark">'+paymentBrand(name)+'</span><span><span class="payname">'+label+'</span><span class="paysub">'+desc+'</span></span></button>'}
function paintPayment(){const out=document.getElementById('paymentContent');if(!out)return;if(paymentLoading){out.innerHTML='<div class="load">Preparing secure payment…</div>';return}
if(paymentError)out.innerHTML='<div class="error">'+esc(paymentError)+'</div><button class="primary" data-retry-payment>Retry setup</button>';
else if(payment){out.innerHTML=(payment.offerSavings?'<div class="totalline saving"><span>Bundle offer savings</span><span>−'+money(payment.offerSavings)+'</span></div>':'')+'<div class="totalline strong"><span>Order total</span><span>'+money(payment.amount)+'</span></div><h3 style="font-size:15px">Choose payment method</h3>'+methodCard('phonepe','Pay with PhonePe','Opens PhonePe directly')+methodCard('paytm','Pay with Paytm','Opens Paytm directly')+methodCard('qr','Scan QR','Scan using any UPI app')+(payment.trackingActive?'<div class="notice" id="pollMessage">Verifying payment automatically… <button data-retryverify class="cardbutton" style="max-width:110px">Check now</button></div>':'');}
else out.innerHTML='<div class="load">Payment is not ready. Please retry.</div>';
const payBtn=document.querySelector('[data-proceedpay]');if(payBtn)payBtn.disabled=!!paymentLoading||!payment;
}
async function post(url,data){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),16000);try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:controller.signal,cache:'no-store'});const j=await r.json();if(!r.ok||j.success===false)throw Error(j.error||'Service temporarily unavailable');return j}catch(e){throw Error(e.name==='AbortError'?'Request timeout. Please try again.':e.message)}finally{clearTimeout(timer)}}
async function mountPayment(){if(pathNow()!=='/payment'||!cart().length||!address().name)return;if(paymentLoading||initPromise)return;
const remembered=readPayment(),fp=fingerprint();if(remembered?.cartFingerprint===fp&&!remembered.fulfilled&&!remembered.terminalFailure&&Date.now()-(remembered.initiatedAt||0)<24*60*60*1000){payment=remembered;payMethod=['phonepe','paytm','qr'].includes(remembered.method)?remembered.method:payMethod;paymentError='';paintPayment();if(remembered.trackingActive){if(payMethod!=='qr')showPaymentVerification();startPolling()}return}
paymentLoading=true;paintPayment();initPromise=post('/api/initiate-payment',{cart:cart().map(x=>({handle:x.handle,color:x.color,size:x.size,qty:x.qty})),address:address()});
try{const result=await initPromise;if(pathNow()!=='/payment')return;savePayment({...result,cartFingerprint:fp,trackingActive:false,fulfilled:false});paymentError=''}catch(e){payment=null;paymentError=e.message}finally{paymentLoading=false;initPromise=null;if(pathNow()==='/payment')paintPayment()}}
let pollGeneration=0;
function stopPolling(){pollGeneration++;if(pollId){clearTimeout(pollId);pollId=null}pollBusy=false}
async function pollOne(){if(!payment)return null;return post('/api/verify-payment',{txnid:payment.txnid,paymentToken:payment.paymentToken})}
function startPolling(){if(!payment?.txnid)return;stopPolling();const generation=pollGeneration;const loop=async()=>{if(generation!==pollGeneration||pathNow()!=='/payment')return;if(pollBusy)return;pollBusy=true;
try{const x=await pollOne();if(generation!==pollGeneration)return;if(x.status==='success'){savePayment({...payment,confirmed:x,trackingActive:false});stopPolling();go('/PaymentConfirmation?transactionId='+encodeURIComponent(payment.txnid));return}paymentError='';const msg=document.getElementById('pollMessage');if(msg)msg.firstChild.textContent='Waiting for payment confirmation…';}catch(e){const msg=document.getElementById('pollMessage');if(msg)msg.firstChild.textContent='Verification temporarily unavailable. Retrying…';}
finally{pollBusy=false}if(generation===pollGeneration)pollId=setTimeout(loop,2000)};
loop()}
function showQr(){if(!payment)return;dialog.innerHTML='<div class="dialogback"><div class="dialog" role="dialog" aria-modal="true" aria-label="Scan QR to pay"><button class="close" data-close>×</button><h2>Scan to Pay</h2><p class="subtle">Use PhonePe, Paytm, GPay or any UPI app</p><img class="qrimg" src="'+esc(payment.qrCodeUrl)+'" alt="UPI payment QR code"/><div style="text-align:center"><p class="muted">Amount</p><h2>'+money(payment.amount)+'</h2><p class="subtle">Automatic verification runs while this page is open.</p><button class="primary" data-checkpayment>Check Payment</button></div></div></div>'}
function paymentAppDetails(method=payment?.method||payMethod){return method==='paytm'?{method:'paytm',name:'Paytm',url:payment?.paytmIntent}:{method:'phonepe',name:'PhonePe',url:payment?.phonepeIntent}}
function showPaymentVerification(){if(!payment)return;const selected=paymentAppDetails();dialog.innerHTML='<div class="dialogback payment-verification-backdrop"><div class="dialog payment-verification-dialog verify-'+selected.method+'" role="dialog" aria-modal="true" aria-labelledby="paymentVerifyTitle"><button type="button" class="payment-verify-close" data-close aria-label="Close verification screen">×</button><div class="payment-verify-animation"><span class="payment-verify-ring" aria-hidden="true"></span><span class="payment-verify-logo">'+paymentBrand(selected.method)+'</span></div><h2 id="paymentVerifyTitle">Verifying your payment</h2><p class="payment-verify-copy">Complete the <b>'+money(payment.amount)+'</b> payment in <strong>'+selected.name+'</strong>. We’ll auto-confirm in a few seconds.</p><button type="button" class="payment-reopen" data-reopen-payment>Open '+selected.name+' again</button><p class="payment-verify-help">Please keep this screen open while we verify with your bank.</p><small>Already paid? Confirmation arrives in a few seconds.</small></div></div>'}
function openPaymentApp(){const selected=paymentAppDetails();if(!selected.url)return showToast('Payment method unavailable');window.location.href=selected.url}
function launchPayment(){if(!payment)return showToast('Payment not ready');savePayment({...payment,trackingActive:true,method:payMethod});paintPayment();startPolling();if(typeof window.fbq==='function')window.fbq('track','AddPaymentInfo',{value:Number(payment.amount),currency:'INR'});if(payMethod==='qr'){showQr();return}showPaymentVerification();openPaymentApp()}
async function checkNow(){try{const x=await pollOne();if(x?.status==='success'){savePayment({...payment,confirmed:x,trackingActive:false});stopPolling();dialog.innerHTML='';go('/PaymentConfirmation?transactionId='+encodeURIComponent(payment.txnid));return}showToast('Payment is not confirmed yet')}catch(e){showToast('Verification unavailable. Please retry.')}}
function paymentConfirmationPage(){return '<div class="page" id="confirmed"><h1>Payment Confirmation</h1><div class="load">Checking the transaction with our payment records…</div></div>'}
async function verifyThankYou(){if(!['/PaymentConfirmation','/thank-you'].includes(pathNow())||receiptChecking)return;const holder=document.getElementById('confirmed');if(!holder)return;const p=readPayment(),query=new URLSearchParams(location.search),expected=query.get('transactionId');if(!p?.txnid||!p.paymentToken||p.txnid!==expected){holder.innerHTML='<div class="error">A valid payment reference is required. Please use your original checkout to check the payment status.</div><a data-link href="/payment" class="primary">Return to Payment</a>';return}
receiptChecking=true;
try{const result=await post('/api/verify-payment',{txnid:p.txnid,paymentToken:p.paymentToken});if(!['/PaymentConfirmation','/thank-you'].includes(pathNow()))return;
if(result.status!=='success'){holder.innerHTML='<div class="notice">Payment has not been confirmed yet. If you paid, please do not pay again.</div><a href="/payment" data-link class="primary">Continue Verification</a>';return}
savePayment({...p,confirmed:result,trackingActive:false,fulfilled:true});if(p.cartFingerprint===fingerprint()){saveCart([])};
holder.innerHTML='<div class="empty"><div class="confirmicon" aria-hidden="true">✓</div><h2>Thank you for your payment!</h2><p>Your transaction has been securely verified.</p></div><div class="receipt"><div><span>Transaction ID</span><span>'+esc(result.txnid)+'</span></div><div><span>Amount Paid</span><span>'+money(result.amount)+'</span></div><div><span>Payment status</span><span>SUCCESS</span></div>'+(result.utr?'<div><span>Bank reference</span><span>'+esc(result.utr)+'</span></div>':'')+'</div><a href="/" data-link class="primary">Continue Shopping</a>';
await purchaseTracking(result);
}catch(e){holder.innerHTML='<div class="error">Payment verification is temporarily unavailable. Please do not pay again.</div><button class="primary" data-receiptretry>Retry Verification</button>'}finally{receiptChecking=false}}
let trackingConfigPromise;
function trackingConfig(){return trackingConfigPromise||=fetch('/api/public-config',{cache:'no-store'}).then(r=>r.ok?r.json():{}).catch(()=>({}))}
function loadMetaPixel(pixelId){if(!/^\d{5,30}$/.test(String(pixelId||'')))return false;window.__winterAuraMetaPixels=window.__winterAuraMetaPixels||new Set();if(!window.fbq){const n=window.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};window._fbq=n;n.push=n;n.loaded=true;n.version='2.0';n.queue=[];const s=document.createElement('script');s.async=true;s.src='https://connect.facebook.net/en_US/fbevents.js';document.head.appendChild(s)}if(!window.__winterAuraMetaPixels.has(pixelId)){window.fbq('init',pixelId);window.fbq('track','PageView');window.__winterAuraMetaPixels.add(pixelId)}return true}
async function initTracking(){const c=await trackingConfig();if(c.metaPixelId)loadMetaPixel(c.metaPixelId)}
async function purchaseTracking(result){const key='winteraura_purchase_'+result.txnid;try{if(localStorage.getItem(key)||sessionStorage.getItem(key))return}catch{}
try{const c=await trackingConfig();if(!c.googleTagId&&!c.metaPixelId)return;
let sent=false;
if(c.googleTagId&&c.googleAdsPurchaseSendTo){if(!window.gtag){const s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(c.googleTagId);document.head.appendChild(s);window.dataLayer=window.dataLayer||[];window.gtag=function(){window.dataLayer.push(arguments)};gtag('js',new Date());gtag('config',c.googleTagId)}gtag('event','conversion',{send_to:c.googleAdsPurchaseSendTo,value:Number(result.amount),currency:'INR',transaction_id:result.txnid});sent=true}
// Meta Purchase is sent only from the verified server outbox.
if(sent){try{localStorage.setItem(key,'sent')}catch{}try{sessionStorage.setItem(key,'sent')}catch{}}}catch{}}
const POLICY_CONTACT='<section class="policy-contact"><h2>Customer Support &amp; Grievance Contact</h2><p><b>Contact person:</b> Jagat Pratap Hans</p><p><b>Storefront:</b> WinterAura</p><address>Raja Ram Kohli Marg, Geeta Colony<br>New Delhi, Delhi 110031<br>India</address><p><b>Landline:</b> <a href="tel:+911122013373">011 2201 3373</a><br><b>Mobile:</b> <a href="tel:+9198765431211">+91 98765431211</a></p><p>For order help, share only your order reference and registered mobile number. Never share a UPI PIN, OTP, card number or CVV.</p></section>';
const PAGES={
about:['About WinterAura','<p>WinterAura is an online clothing storefront for winter jackets, knitwear and everyday apparel. We publish product photographs, available sizes, current prices and offer totals so customers can make informed choices.</p><section class="policy-section"><h2>Our Commitment</h2><ul><li>Clear product and pricing information.</li><li>Server-verified checkout totals and payment status.</li><li>Free standard delivery across serviceable Indian PIN codes.</li><li>Customer support for orders, delivery and returns.</li></ul></section>'],
contact:['Contact Us','<p>Contact us for product questions, order changes, delivery updates, cancellations, returns or privacy requests. Please include your order reference when available.</p><section class="policy-section"><h2>Complaint Handling</h2><p>We aim to acknowledge a consumer complaint within 48 hours and resolve it within one month, depending on the nature of the issue and any information required from the customer or delivery partner.</p></section>'],
privacy:['Privacy Policy','<section class="policy-section"><h2>Information We Collect</h2><p>We collect information needed to operate the store, including name, mobile number, delivery address, cart contents, order details and payment confirmation references. We do not request or store UPI PINs, OTPs, complete card numbers or CVVs.</p></section><section class="policy-section"><h2>How We Use and Share Information</h2><ul><li>Process orders, delivery, returns and customer support.</li><li>Prevent fraud and verify payment status.</li><li>Comply with legal obligations and resolve disputes.</li><li>Share the minimum necessary details with hosting, database, delivery, payment-verification and customer-support providers.</li></ul><p>When configured, Meta Pixel, Meta Conversions API or Google advertising measurement may receive purchase, page, device/browser and conversion information. A one-way hashed phone number may be used for Meta matching after a verified purchase.</p></section><section class="policy-section"><h2>Browser Storage and Retention</h2><p>Local or session storage keeps cart, address, payment-flow and purchase-deduplication state on the device. An anonymous cookie keeps the limited-time offer consistent. Order and transaction records are retained only as reasonably needed for fulfilment, accounting, fraud prevention, support and legal compliance.</p></section><section class="policy-section"><h2>Your Choices</h2><p>You may request access, correction or deletion of eligible personal data, withdraw consent where applicable, or raise a grievance using the contact below. Some records may be retained where required by law or for a legitimate dispute.</p></section>'],
returns:['Refund & Return Policy','<section class="policy-section"><h2>Return Window</h2><p>Eligible clothing may be returned within 7 calendar days after delivery. The item must be unused, unworn, unwashed and returned with original tags, accessories and packaging.</p></section><section class="policy-section"><h2>Damaged, Defective or Incorrect Items</h2><p>Report a damaged, defective or incorrect item within 48 hours of delivery with the order reference and clear photographs. Once verified, WinterAura will arrange an appropriate replacement, return or refund without return-shipping charges.</p></section><section class="policy-section"><h2>Other Returns and Exclusions</h2><p>For size, fit or preference returns, return transport may be deducted from the refund unless stated otherwise. Worn, washed, altered, damaged-after-delivery, tagless or hygiene-sensitive items are not eligible except where required by law.</p><p>For bundle offers, free and paid items may need to be returned together. If only part of a bundle is returned, the offer is recalculated against items kept and the refund is adjusted.</p></section><section class="policy-section"><h2>Refund Timeline</h2><p>Approved refunds are initiated after the returned item is received and inspected. Please allow 5–10 business days for the refund to appear through the original or mutually agreed payment route, subject to the payment provider.</p></section>'],
shipping:['Shipping Policy','<section class="policy-section"><h2>Coverage and Charges</h2><p>WinterAura currently ships to serviceable PIN codes within India. Standard delivery is free unless a different charge is clearly shown before payment.</p></section><section class="policy-section"><h2>Processing and Delivery</h2><p>Orders are normally prepared within 1–2 business days. We aim for delivery within 2 days after dispatch in many serviceable locations; remote areas, carrier delays, weather, public holidays or address problems may extend delivery to 2–7 business days or longer.</p></section><section class="policy-section"><h2>Tracking, Address Changes and Failed Delivery</h2><p>Tracking is shared when available. Request an address correction or cancellation before dispatch. Customers are responsible for a complete address, reachable phone number and valid six-digit PIN code. Re-shipping charges may apply after repeated failed delivery caused by an incorrect address or unavailable recipient.</p></section>'],
terms:['Terms & Conditions','<section class="policy-section"><h2>Orders and Product Information</h2><p>By placing an order, you confirm that the submitted contact and delivery details are accurate and that you are authorised to use the selected payment method. Product colours may vary slightly by screen. Availability, size, price and offer totals are rechecked before payment.</p></section><section class="policy-section"><h2>Offers and Payment</h2><p>Bundle offers apply automatically across eligible cart items: buy 2 get 1 free and buy 3 get 2 free. The cheapest eligible items become free. If items are changed, cancelled or returned, eligibility and the payable or refundable amount are recalculated. Payment is confirmed only after a successful transaction matches the unique order reference and exact amount.</p></section><section class="policy-section"><h2>Cancellation and Returns</h2><p>Request cancellation before dispatch using the contact below. After dispatch, the Refund &amp; Return Policy applies. WinterAura may cancel and refund an order affected by stock error, pricing error, suspected fraud, failed verification or an unserviceable address.</p></section><section class="policy-section"><h2>Fair Use and Liability</h2><p>Do not misuse the website, interfere with checkout, attempt unauthorised access or submit false payment information. Nothing in these terms limits rights that cannot be excluded under applicable Indian consumer law. To the extent permitted by law, WinterAura is not responsible for indirect loss caused by events outside reasonable control.</p></section><section class="policy-section"><h2>Governing Law</h2><p>These terms are governed by the laws of India. Disputes are subject to applicable consumer-forum rights and, where legally permitted, the courts of Delhi.</p></section>']
};
function infoPage(name){const d=PAGES[name];return '<div class="page policy-page"><a href="/" data-link class="crumb">← Back</a><h1>'+esc(d[0])+'</h1><p class="policy-meta">Effective date: 24 November 2026</p>'+d[1]+POLICY_CONTACT+'<p class="policy-note">These policies operate in addition to rights available under applicable Indian consumer and data-protection law.</p></div>'}
function stickyMarkup(path){if(path.startsWith('/product/'))return '';
if(path==='/cart'&&cart().length)return '<div class="sticky"><div class="actions"><a data-link href="/" class="secondary">Shop More</a><a data-link href="/address" class="mainaction">Continue</a></div></div>';
if(path==='/address'&&cart().length)return '<div class="sticky"><div class="actions"><a data-link href="/cart" class="secondary">Back to Cart</a><button type="submit" form="addressForm" class="mainaction">Continue</button></div></div>';
if(path==='/summary'&&cart().length&&address().name)return '<div class="sticky"><div class="actions"><a data-link href="/address" class="secondary">Back</a><a data-link href="/payment" class="mainaction">Proceed to Pay</a></div></div>';
if(path==='/payment'&&cart().length&&address().name)return '<div class="sticky"><div class="actions"><a data-link href="/summary" class="secondary">Back</a><button data-proceedpay class="mainaction" '+(!payment?'disabled':'')+'>Pay Now</button></div></div>';
return ''}
function render(){const path=pathNow(),collectionSlug=path.startsWith('/collections/')?path.slice(13):'';cartCount();document.getElementById('navHome').classList.toggle('sel',path==='/');document.getElementById('navCart').classList.toggle('sel',path==='/cart');document.title=path==='/'?'WinterAura Clothing':collectionDetails[collectionSlug]?collectionDetails[collectionSlug].title+' | WinterAura':path.slice(1)+' | WinterAura';if(path==='/')app.innerHTML=home();else if(collectionSlug)app.innerHTML=loading?'<div class="load">Loading category…</div>':collectionPage(collectionSlug);else if(path.startsWith('/product/'))app.innerHTML=loading?'<div class="load">Loading product…</div>':detail(product(path.slice(9)));else if(path==='/cart')app.innerHTML=cartPage();else if(path==='/address')app.innerHTML=addrPage();else if(path==='/summary')app.innerHTML=summaryPage();else if(path==='/payment')app.innerHTML=paymentPage();else if(['/PaymentConfirmation','/thank-you'].includes(path))app.innerHTML=paymentConfirmationPage();else if(PAGES[path.slice(1)])app.innerHTML=infoPage(path.slice(1));else app.innerHTML='<div class="page"><h1>Page not found</h1><a data-link href="/" class="primary">Go Home</a></div>';stick.innerHTML=stickyMarkup(path);const on=!!stick.innerHTML;shell.classList.toggle('with-sticky',on);document.body.classList.toggle('has-sticky',on);dialog.innerHTML='';if(path==='/payment'){queueMicrotask(mountPayment);queueMicrotask(paintPayment)}if(['/PaymentConfirmation','/thank-you'].includes(path))queueMicrotask(verifyThankYou);if(path.startsWith('/product/')&&!loading)queueMicrotask(paintDealClock) }
function go(path){if(pathNow()==='/payment'&&path!=='/payment')stopPolling();closeSiteMenu(false);closeCartDrawer(false);selectedColor='';selectedSize='';selectedQty=1;imageIndex=0;lastAdded='';history.pushState({},'',path);scrollTo(0,0);render()}
function refreshKnownCartItems(){const current=cart();let changed=false;for(const item of current){const p=product(item.handle);if(!p)continue;let v=variantFor(p,item.color,item.size);if(!v&&item.size)v=(p.variants||[]).find(x=>x.available!==false&&x.size===item.size);if(!v)continue;const key=p.handle+'::'+v.color+'::'+v.size;if(item.key!==key||item.color!==v.color||item.price!==Number(v.price)||item.image!==(v.image||p.image)){Object.assign(item,{key,color:v.color,size:v.size,title:p.title,image:v.image||p.image,price:Number(v.price),compareAtPrice:Number(v.compareAtPrice||0)});changed=true}}if(changed)saveCart(current)}
async function fetchProducts(){loading=true;render();try{const r=await fetch('/api/products');const j=await r.json();if(!r.ok||!Array.isArray(j.products))throw Error(j.error||'Catalog unavailable');products=j.products.filter(x=>x?.handle&&x.title);genZCollection=j.genZCollection||null;refreshKnownCartItems();catalogError=''}catch(e){catalogError=e.message;products=[];genZCollection=null}loading=false;render();if(pathNow()==='/'&&location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView({block:'start'})}
async function initOfferSession(){try{const r=await fetch('/api/offer-session',{cache:'no-store'}),j=await r.json();if(!r.ok||j.success===false)throw Error(j.error||'Offer unavailable');const end=Date.parse(j.offerEndsAt);activeOfferEndMs=Number.isFinite(end)?end:0}catch{activeOfferEndMs=0}finally{offerSessionReady=true;offerExpiryRendered=!offerActive();render()}}
function showToast(m){const x=document.getElementById('toast');x.textContent=m;x.classList.add('show');clearTimeout(window._toast);window._toast=setTimeout(()=>x.classList.remove('show'),1800)}
function quickOptions(){return colorOptions(quickProduct,quickColor)+sizeOptions(quickProduct,quickSize,quickColor)}
function showQuick(p){if(!p)return;quickProduct=p;quickColor=firstColor(p);quickSize='';quickQty=1;dialog.innerHTML='<div class="dialogback"><div class="dialog" role="dialog" aria-modal="true" aria-label="Choose product options"><button data-close class="close">×</button><div class="label">Choose options</div><h2>'+esc(p.title)+'</h2><div id="quickOptions">'+quickOptions()+'</div>'+bundleOffer()+'<button data-quickadd class="primary">Add to Cart</button></div></div>'}
document.addEventListener('click',async e=>{
 if(siteMenuOpen&&!e.target.closest('.topbar-home'))closeSiteMenu(false);
 const menuTrigger=e.target.closest('[data-menu-toggle]');if(menuTrigger){e.preventDefault();siteMenuOpen?closeSiteMenu(false):openSiteMenu();return}
 const menuLink=e.target.closest('[data-menu-link]');if(menuLink)closeSiteMenu(false);
 const cartTrigger=e.target.closest('[data-cart-open]');if(cartTrigger){e.preventDefault();openCartDrawer(cartTrigger);return}
 const a=e.target.closest('a[data-link]');if(a){e.preventDefault();go(a.getAttribute('href'));return}
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-cart-close')){closeCartDrawer();return}
 if(b.hasAttribute('data-close')){dialog.innerHTML='';quickProduct=null;return}
 if(b.hasAttribute('data-retry')){fetchProducts();return}
 if(b.hasAttribute('data-image')){imageIndex=Number(b.getAttribute('data-image'));render();return}
 if(b.hasAttribute('data-quick')){showQuick(product(b.getAttribute('data-quick')));return}
 if(b.hasAttribute('data-color')){const color=b.getAttribute('data-color'),inDialog=!!b.closest('.dialog');if(inDialog){quickColor=color;quickSize='';document.getElementById('quickOptions').innerHTML=quickOptions()}else{selectedColor=color;selectedSize='';lastAdded='';const p=product(pathNow().slice(9)),match=(p?.variants||[]).find(v=>v.available!==false&&v.color===color&&v.image);if(match?.image){const index=(p.images||[]).indexOf(match.image);if(index>=0)imageIndex=index}render()}return}
 if(b.hasAttribute('data-size')){const size=b.getAttribute('data-size'),inDialog=!!b.closest('.dialog');if(inDialog){quickSize=size;document.getElementById('quickOptions').innerHTML=quickOptions()}else{selectedSize=size;lastAdded='';render()}return}
 if(b.hasAttribute('data-product-delta')){selectedQty=Math.max(1,Math.min(10,selectedQty+Number(b.getAttribute('data-product-delta'))));lastAdded='';render();return}
 if(b.hasAttribute('data-quickadd')){if(add(quickProduct,quickColor,quickSize,quickQty)){dialog.innerHTML='';quickProduct=null;openCartDrawer(b)}return}
 if(b.hasAttribute('data-add')){if(add(product(b.getAttribute('data-add')),selectedColor,selectedSize,selectedQty)){stick.innerHTML=stickyMarkup(pathNow());openCartDrawer(b)}return}
 if(b.hasAttribute('data-buy')){if(add(product(b.getAttribute('data-buy')),selectedColor,selectedSize,selectedQty))go('/address');return}
 if(b.hasAttribute('data-qty')){const inDrawer=!!b.closest('.cart-drawer'),c=cart(),i=Number(b.getAttribute('data-qty'));if(c[i]){c[i].qty+=Number(b.getAttribute('data-delta'));if(c[i].qty<=0)c.splice(i,1);else c[i].qty=Math.min(10,c[i].qty);saveCart(c);dropPayment();inDrawer?renderCartDrawer():render()}return}
 if(b.hasAttribute('data-remove')){const inDrawer=!!b.closest('.cart-drawer'),c=cart();c.splice(Number(b.getAttribute('data-remove')),1);saveCart(c);dropPayment();inDrawer?renderCartDrawer():render();return}
 if(b.hasAttribute('data-retry-payment')){dropPayment();mountPayment();return}
 if(b.hasAttribute('data-method')){payMethod=b.getAttribute('data-method');paintPayment();return}
 if(b.hasAttribute('data-proceedpay')){launchPayment();return}
 if(b.hasAttribute('data-reopen-payment')){openPaymentApp();return}
 if(b.hasAttribute('data-checkpayment')||b.hasAttribute('data-retryverify')){checkNow();return}
 if(b.hasAttribute('data-receiptretry'))verifyThankYou();
});
document.addEventListener('submit',e=>{
 if(e.target.id!=='addressForm')return;
 e.preventDefault();if(!e.target.reportValidity())return;const d=Object.fromEntries(new FormData(e.target).entries());if(!/^\d{10}$/.test(d.phone)||!/^\d{6}$/.test(d.pin))return showToast('Check phone and PIN code');localStorage.setItem(ADDRESS,JSON.stringify(d));dropPayment();go('/summary')
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&siteMenuOpen){e.preventDefault();closeSiteMenu(true);return}if(!cartDrawerOpen)return;if(e.key==='Escape'){e.preventDefault();closeCartDrawer();return}if(e.key!=='Tab')return;const focusable=[...cartDrawer.querySelectorAll('a[href],button:not([disabled])')];if(!focusable.length)return;const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}});
window.addEventListener('popstate',()=>{closeSiteMenu(false);closeCartDrawer(false);selectedColor='';selectedSize='';selectedQty=1;imageIndex=0;stopPolling();render()});
window.addEventListener('visibilitychange',()=>{if(!document.hidden&&pathNow()==='/payment'&&payment?.trackingActive){checkNow()}});
window.setInterval(()=>{if(document.hidden)return;if(offerSessionReady&&!offerExpiryRendered&&activeOfferEndMs<=Date.now()){offerExpiryRendered=true;render();return}if(pathNow().startsWith('/product/'))paintDealClock()},1000);
initTracking();initOfferSession();fetchProducts();
})();
