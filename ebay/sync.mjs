import {checkSeller} from './identity.mjs';
import {readFileSync,writeFileSync,renameSync,mkdirSync,rmdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {catalogue,reviewData,reviewQueue} from './catalogue.mjs';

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
  for(const p of reviewQueue(rows).sort((a,b)=>Number(a.bundle)-Number(b.bundle))){
    const s=stock.get(p.sku),ids=units.get(p.sku);
    if(!Object.hasOwn(rules,p.sku)||rules[p.sku].approved!==true||blocked.has(p.sku)||
       !s?.available||s.available!==true||s.checkout_eligible!==true||!ids?.length||
       ids.some(id=>used.has(id)))continue;
    // Changed descriptions, photos and set contents require fresh approval.
    if(p.verifyCopies&&rules[p.sku].copiesConfirmed!==true)continue;
    const reviewed=rules[p.sku].review;
    if(!reviewed||JSON.stringify(reviewData(reviewed))!==JSON.stringify(reviewData(p)))continue;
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
export async function reconcile({state,save,api,desired,allowPublish,onSale}){
  const problems=[];
  const revisions=new Map();
  const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const metadata=({item,offer:{pricingSummary,...fields}})=>digest({item,fields});
  // Process withdrawals before permitting any publication. A failed read must
  // not prevent other unavailable items from being withdrawn.
  const entries=Object.entries(state.offers).sort(([a],[b])=>Number(desired.has(a))-Number(desired.has(b)));
  for(const [sku,x] of entries){
    if(x.stopped)continue;
    try{
      const url='offer/'+encodeURIComponent(x.id);
      const current=await api(url);
      if(current.sku!=='BFCA-'+sku||current.marketplaceId!=='EBAY_CA'||
         String(current.listing?.listingId)!==String(x.listingId))throw Error('Offer mismatch '+sku);
      const sold=current.listing?.soldQuantity;
      if(Number.isSafeInteger(sold)&&sold>0){
        if(!state.blocked?.includes(sku)){
          await onSale?.(sku);
          throw Error('Sale awaiting order import '+sku);
        }
      }
      if(current.status!=='PUBLISHED'||current.listing?.listingStatus!=='ACTIVE'){
        if(!state.blocked?.includes(sku))throw Error('Review ended offer '+sku);
        x.stopped=true;save();continue;
      }
      if(!desired.has(sku)||state.blocked?.includes(sku)){
        await api(url+'/withdraw','POST');x.stopped=true;save();continue;
      }
      if(sold!==0||current.availableQuantity!==1)throw Error('Review quantity '+sku);
      const target=desired.get(sku);
      if(x.meta!==metadata(target))throw Error('Review listing details '+sku);
      const price=current.pricingSummary?.price;
      if(price?.currency!=='CAD'||!Number.isFinite(Number(price.value)))throw Error('Review currency '+sku);
      if(Number(price.value)!==Number(target.offer.pricingSummary.price.value))revisions.set(sku,x);
    }catch(e){problems.push(sku+' '+e.message)}
  }
  if(Object.keys(state.pending).length)problems.push('Inspect incomplete publication');
  if(problems.length)throw Error(problems.join(', '));
  for(const [sku,{item,offer}] of desired){
    const x=state.offers[sku];
    if(x?!revisions.has(sku):!allowPublish.has(sku))continue;
    const hash=digest({item,offer});
    if(!x){state.pending[sku]=true;save()}
    if(x){
      // Never PUT inventory on an existing listing. A concurrent purchase
      // must not be reversed by a price revision.
      const result=await api('bulk_update_price_quantity','POST',{requests:[
        {sku:offer.sku,offers:[{offerId:x.id,price:offer.pricingSummary.price}]}
      ]});
      const row=result.responses?.[0];
      if(result.responses?.length!==1||row.sku!==offer.sku||row.statusCode!==200||row.errors?.length)
        throw Error('Check price revision '+sku);
      x.hash=hash;
    }else{
      await api('inventory_item/'+encodeURIComponent(offer.sku),'PUT',item);
      const {offerId}=await api('offer','POST',offer);
      if(!offerId)throw Error('Missing offer ID');
      state.pending[sku]=offerId;save();
      const {listingId}=await api('offer/'+offerId+'/publish','POST');
      if(!listingId)throw Error('Check publication '+sku);
      state.offers[sku]={id:offerId,listingId,hash,meta:metadata({item,offer})};delete state.pending[sku];
    }
    save();
  }
}
export async function importSales(orders,state,units,disable,save){
  const sold=new Set(),issues=[];
  for(const order of orders)for(const line of order.lineItems||[]){
    if(!line.sku?.startsWith('BFCA-'))continue;
    const sku=line.sku.slice(5);
    if(!units.get(sku)?.length){issues.push('Unmapped eBay sale '+sku);continue}
    if(!state.offers[sku]&&!state.pending[sku])issues.push('Unknown eBay listing '+sku);
    for(const id of units.get(sku))sold.add(id);
  }
  const affected=[...units].filter(([,ids])=>ids.some(id=>sold.has(id))).map(([sku])=>sku);
  const fresh=affected.filter(sku=>!state.blocked.includes(sku));
  if(fresh.length){
    await disable(fresh);
    state.blocked.push(...fresh);save();
    console.warn('Review eBay sale and any concurrent web holds',fresh);
  }
  if(issues.length)throw Error(issues.join(', '));
}
async function main(){
  const env=process.env;
  const live=env.BF_EBAY_MODE==='production';
  if(live&&!process.argv.includes('--check-seller')&&env.BF_APPROVED_SELLER_SYNC!=='YES')throw Error('Production approval required');
  if(!live&&env.BF_EBAY_MODE!=='sandbox')throw Error('Set BF_EBAY_MODE');
  const need=k=>{if(!env[k])throw Error('Missing '+k);return env[k]};
  const host=live?'https://api.ebay.com':'https://api.sandbox.ebay.com';
  const client=need('EBAY_CLIENT_ID');
  const {access_token}=await request(host+'/identity/v1/oauth2/token',{method:'POST',headers:{
    Authorization:'Basic '+Buffer.from(client+':'+need('EBAY_CLIENT_SECRET')).toString('base64')},
    body:new URLSearchParams({grant_type:'refresh_token',refresh_token:need('EBAY_REFRESH_TOKEN')})});
  const sellerId=await checkSeller({live,token:access_token,expectedEmail:need('BF_EBAY_SELLER_EMAIL'),request});
  if(process.argv.includes('--check-seller')){
    console.log(JSON.stringify({mode:env.BF_EBAY_MODE,sellerId,emailMatched:true}));return;
  }
  const dir=resolve(need('BF_PRIVATE_DIR'));
  if(dir.startsWith(resolve('.')))throw Error('Use a private directory outside the repository');
  const file=dir+'/'+env.BF_EBAY_MODE+'.json';
  const rules=JSON.parse(readFileSync(dir+'/rules.json','utf8'));
  const db=need('SUPABASE_URL');
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(db)||!live&&db!==need('BF_TEST_DATABASE'))throw Error('Verify database');
  const key=need('SUPABASE_SECRET_KEY');
  const rest=(path,method='GET',data)=>request(db+'/rest/v1/'+path,{method,headers:{apikey:key,
    ...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),
    'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify(data)});
  const state=JSON.parse(readFileSync(file,'utf8'));
  if(state.sellerId!==sellerId||state.client!==client||state.db!==db)throw Error('Check state binding');
  const save=()=>{writeFileSync(file+'.tmp',JSON.stringify(state,null,2),{mode:0o600});renameSync(file+'.tmp',file)};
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
    if(!Number.isSafeInteger(page.total)||page.total<0||page.total>0&&!Array.isArray(page.orders))
      throw Error('Invalid order page');
    orders.push(...page.orders||[]);
    if(!page.next&&orders.length!==page.total)throw Error('Incomplete eBay orders');
    if(!page.next)break;
    if(!page.orders?.length)throw Error('Incomplete eBay orders');
    offset+=page.orders.length;
  }
  const disable=async skus=>{
    if(skus.some(s=>!/^[-A-Za-z0-9_]+$/.test(s)))throw Error('Invalid SKU');
    const result=await rest('bf_products?select=sku&sku=in.('+skus.join(',')+')','PATCH',{active:false});
    if(result.length!==skus.length)throw Error('Incomplete inventory block');
  };
  await importSales(orders,state,units,disable,save);
  state.since=new Date(now).toISOString();save();
  const snapshot=await request(live?'https://burtonandfound.ca/api/catalog':need('BF_TEST_CATALOG'));
  if(snapshot.configured!==true||!snapshot.items?.length)throw Error('Missing stock');
  const stock=new Map(snapshot.items.map(x=>[x.sku,x]));
  if(stock.size!==snapshot.items.length)throw Error('Duplicate stock');
  const rows=catalogue();
  for(const p of rows){
    if(!units.has(p.sku)||JSON.stringify([...units.get(p.sku)].sort())!==JSON.stringify([...p.units].sort()))
      throw Error('Check physical units '+p.sku);
  }
  const desired=eligible(rows,stock,units,rules,new Set(state.blocked));
  await reconcile({state,save,api,desired,
    onSale:sku=>importSales([{lineItems:[{sku:'BFCA-'+sku}]}],state,units,disable,save),
    allowPublish:new Set((env.BF_PUBLISH_SKUS||'').split(','))});
  state.lastSuccess=new Date().toISOString();save();
  console.log(JSON.stringify({mode:env.BF_EBAY_MODE,lastSuccess:state.lastSuccess,
    active:Object.values(state.offers).filter(o=>!o.stopped).length,blocked:state.blocked.length}));
}
if(process.argv[1]===resolve('ebay/sync.mjs')){
  if(process.argv.includes('--check-seller'))await main();
  else{
    const lock=resolve(process.env.BF_PRIVATE_DIR||'.','ebay.lock');
    mkdirSync(lock);
    try{await main()}finally{rmdirSync(lock)}
  }
}
