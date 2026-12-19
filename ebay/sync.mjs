import {readFileSync,writeFileSync,renameSync,existsSync,mkdirSync,rmdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {catalogue} from './catalogue.mjs';

export function listing(p,rule,cents){
  if(!rule.categoryId||!rule.condition||!rule.aspects||!rule.merchantLocationKey||
    !['paymentPolicyId','returnPolicyId','fulfillmentPolicyId'].every(k=>rule.listingPolicies?.[k])||
    !Number.isSafeInteger(cents)||cents<=0||!p.images.length||!p.description||!p.title)throw Error('Incomplete listing '+p.sku);
  const description=p.description.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>');
  return {
    item:{availability:{shipToLocationAvailability:{quantity:1}},condition:rule.condition,
      product:{title:p.title,description:p.description,imageUrls:p.images,aspects:rule.aspects}},
    offer:{sku:'BFCA-'+p.sku,marketplaceId:'EBAY_CA',format:'FIXED_PRICE',availableQuantity:1,
      listingDuration:'GTC',categoryId:rule.categoryId,merchantLocationKey:rule.merchantLocationKey,
      listingPolicies:rule.listingPolicies,listingDescription:description,
      pricingSummary:{price:{currency:'CAD',value:(cents/100).toFixed(2)}}}
  };
}
export function eligible(rows,stock,units,rules,blocked){
  const out=new Map(), used=new Set();
  for(const p of rows.sort((a,b)=>Number(a.bundle)-Number(b.bundle))){
    const s=stock.get(p.sku),ids=units.get(p.sku);
    if(!Object.hasOwn(rules,p.sku)||rules[p.sku].approved!==true||blocked.has(p.sku)||
       !s?.available||s.available!==true||s.checkout_eligible!==true||!ids?.length||
       ids.some(id=>used.has(id)))continue;
    const data=listing(p,rules[p.sku],s.price_cents);
    ids.forEach(id=>used.add(id));
    out.set(p.sku,data);
  }
  return out;
}
async function request(url,options={}){
  const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error(new URL(url).pathname+' HTTP '+r.status+' '+((await r.json().catch(()=>null))?.errors?.[0]?.errorId||''));
  return r.status===204?{}:r.json();
}
export async function reconcile({state,save,api,desired,allowPublish}){
  // Never restock listings that disappeared, sold, or were manually ended.
  for(const [sku,x] of Object.entries(state.offers)){
    if(x.stopped)continue;
    if(desired.has(sku)&&x.hash===createHash('sha256').update(JSON.stringify(desired.get(sku))).digest('hex'))continue;
    const url='offer/'+encodeURIComponent(x.id);
    const current=await api(url);
    if(current.sku!=='BFCA-'+sku||current.marketplaceId!=='EBAY_CA')throw Error('Offer mismatch '+sku);
    if(current.status!=='PUBLISHED'||current.listing?.listingStatus!=='ACTIVE'||Number(current.listing?.soldQuantity)>0){
      x.stopped=true;save();continue;
    }
    if(!desired.has(sku)){
      await api(url+'/withdraw','POST');x.stopped=true;save();
    }
  }
  for(const [sku,{item,offer}] of desired){
    const x=state.offers[sku];
    const hash=createHash('sha256').update(JSON.stringify({item,offer})).digest('hex');
    if(x?.stopped||x?.hash===hash||(!x&&!allowPublish.has(sku)))continue;
    if(!x&&state.pending[sku])throw Error('Inspect incomplete publication '+sku);
    if(!x){state.pending[sku]=true;save()}
    // Keep existing quantities untouched on revisions. Never refill a sold unit.
    if(x) {
      const existing=await api('inventory_item/'+encodeURIComponent(offer.sku));
      if(existing.availability?.shipToLocationAvailability?.quantity!==1)throw Error('Review quantity '+sku);
      item.availability=existing.availability;
      delete offer.availableQuantity;
    }
    await api('inventory_item/'+encodeURIComponent(offer.sku),'PUT',item);
    if(x){
      const {sku:unused,marketplaceId,format,...revision}=offer;
      await api('offer/'+x.id,'PUT',revision);x.hash=hash;
    }else{
      const {offerId}=await api('offer','POST',offer);
      if(!offerId)throw Error('Missing offer ID');
      state.pending[sku]=offerId;save();
      const {listingId}=await api('offer/'+offerId+'/publish','POST');
      if(!listingId)throw Error('Check publication '+sku);
      state.offers[sku]={id:offerId,listingId,hash};delete state.pending[sku];
    }
    save();
  }
}
export async function importSales(orders,state,units,disable,save){
  const sold=new Set();
  for(const order of orders)for(const line of order.lineItems||[]){
    if(!line.sku?.startsWith('BFCA-'))continue;
    const sku=line.sku.slice(5);
    if(!units.get(sku)?.length)throw Error('Unmapped eBay sale '+sku);
    if(!state.offers[sku]&&!state.pending[sku])throw Error('Unknown eBay listing '+sku);
    for(const id of units.get(sku))sold.add(id);
  }
  const affected=[...units].filter(([,ids])=>ids.some(id=>sold.has(id))).map(([sku])=>sku);
  const fresh=affected.filter(sku=>!state.blocked.includes(sku));
  if(fresh.length){
    await disable(fresh);
    state.blocked.push(...fresh);save();
    console.warn('Review eBay sale and any concurrent web holds',fresh);
  }
}
async function main(){
  const env=process.env;
  const live=env.BF_EBAY_MODE==='production';
  if(live&&env.BF_APPROVED_SELLER_SYNC!=='YES')throw Error('Production approval required');
  if(!live&&env.BF_EBAY_MODE!=='sandbox')throw Error('Set BF_EBAY_MODE');
  const need=k=>{if(!env[k])throw Error('Missing '+k);return env[k]};
  const dir=resolve(need('BF_PRIVATE_DIR'));
  if(dir.startsWith(resolve('.')))throw Error('Use a private directory outside the repository');
  const file=dir+'/'+env.BF_EBAY_MODE+'.json';
  const rules=JSON.parse(readFileSync(dir+'/rules.json','utf8'));
  const host=live?'https://api.ebay.com':'https://api.sandbox.ebay.com';
  const db=need('SUPABASE_URL');
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(db)||!live&&db!==need('BF_TEST_DATABASE'))throw Error('Verify database');
  const key=need('SUPABASE_SECRET_KEY');
  const rest=(path,method='GET',data)=>request(db+'/rest/v1/'+path,{method,headers:{apikey:key,
    ...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),
    'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify(data)});
  const client=need('EBAY_CLIENT_ID');
  const state=JSON.parse(readFileSync(file,'utf8'));
  if(state.client!==client||state.db!==db)throw Error('Check state binding');
  const save=()=>{writeFileSync(file+'.tmp',JSON.stringify(state,null,2),{mode:0o600});renameSync(file+'.tmp',file)};
  const {access_token}=await request(host+'/identity/v1/oauth2/token',{method:'POST',headers:{
    Authorization:'Basic '+Buffer.from(client+':'+need('EBAY_CLIENT_SECRET')).toString('base64')},
    body:new URLSearchParams({grant_type:'refresh_token',refresh_token:need('EBAY_REFRESH_TOKEN')})});
  const api=(path,method='GET',data)=>request(host+'/sell/'+(path.startsWith('fulfillment/')?'':'inventory/v1/')+path,
    {method,headers:{Authorization:'Bearer '+access_token,'Content-Language':'en-CA','Content-Type':'application/json'},body:JSON.stringify(data)});
  const units=new Map();
  for(let offset=0;;){
    const batch=await rest('bf_product_units?select=sku,unit_id&order=sku,unit_id&limit=500&offset='+offset);
    if(!batch.length)break;
    for(const u of batch){
      if(!units.has(u.sku))units.set(u.sku,[]);
      units.get(u.sku).push(u.unit_id);
    }
    offset+=batch.length;
  }
  const now=Date.now(),orders=[];
  const start=new Date(state.since).getTime();
  if(!Number.isFinite(start)||start>now||now-start>86400000*30)throw Error('Review order checkpoint');
  for(let offset=0;;){
    const filter='creationdate:['+new Date(start-3600000).toISOString()+'..'+new Date(now).toISOString()+']';
    const page=await api('fulfillment/v1/order?'+new URLSearchParams({filter,offset,limit:100}));
    orders.push(...page.orders||[]);
    if(!page.next)break;
    if(!page.orders?.length)throw Error('Incomplete eBay orders');
    offset+=page.orders.length;
  }
  await importSales(orders,state,units,async skus=>{
    if(skus.some(s=>!/^[-A-Za-z0-9_]+$/.test(s)))throw Error('Invalid SKU');
    const result=await rest('bf_products?select=sku&sku=in.('+skus.join(',')+')','PATCH',{active:false});
    if(result.length!==skus.length)throw Error('Incomplete inventory block');
  },save);
  state.since=new Date(now).toISOString();save();
  const snapshot=await request(live?'https://burtonandfound.ca/api/catalog':need('BF_TEST_CATALOG'));
  if(snapshot.configured!==true||!snapshot.items?.length)throw Error('Missing stock');
  const stock=new Map(snapshot.items.map(x=>[x.sku,x]));
  if(stock.size!==snapshot.items.length)throw Error('Duplicate stock');
  const desired=eligible(catalogue(),stock,units,rules,new Set(state.blocked));
  await reconcile({state,save,api,desired,allowPublish:new Set((env.BF_PUBLISH_SKUS||'').split(','))});
}
if(process.argv[1]===resolve('ebay/sync.mjs')){
  const lock=resolve(process.env.BF_PRIVATE_DIR||'.','ebay.lock');
  mkdirSync(lock);
  try{await main()}finally{rmdirSync(lock)}
}
