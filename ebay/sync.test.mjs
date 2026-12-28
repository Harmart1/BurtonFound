import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogue,reviewData} from './catalogue.mjs';
import {eligible,importSales,reconcile} from './sync.mjs';
const rows=catalogue();
const units=new Map(rows.map(p=>[p.sku,p.units]));
const rules=Object.fromEntries(rows.map(p=>[p.sku,{review:reviewData(p),approved:true,condition:'USED_EXCELLENT',categoryId:'123',aspects:{},merchantLocationKey:'test',listingPolicies:{paymentPolicyId:'1',returnPolicyId:'2',fulfillmentPolicyId:'3'}}]));
const stock=new Map(rows.map(p=>[p.sku,{available:true,checkout_eligible:true,price_cents:1795}]));
const selected=()=>eligible([...rows],stock,units,rules,new Set());
test('all drafts have images and unique IDs',()=>{
  assert.equal(units.size,229);
  assert(rows.every(p=>p.images.length&&p.description&&p.title.length<=80));
});
test('one listing per physical unit and live CAD price',()=>{
  const seen=new Set();
  for(const [sku,d] of selected()){
    for(const id of units.get(sku)){assert(!seen.has(id));seen.add(id)}
    assert.equal(d.offer.pricingSummary.price.value,'17.95');
  }
  assert(!selected().has('SET-A'));
});
test('missing stock and unapproved products fail closed',()=>{
  assert.equal(eligible([...rows],new Map(),units,rules,new Set()).size,0);
  assert.equal(eligible([...rows],stock,units,{},new Set()).size,0);
});
test('sale disables related sets exactly once',async()=>{
  const state={offers:{'CC-002':{}},blocked:[]};
  let n=0;
  for(let i=0;i<2;i++)await importSales([{lineItems:[{sku:'BFCA-CC-002'}]}],state,units,async ids=>{n++;assert(ids.includes('SET-A'));assert(ids.includes('CC-002'))},()=>{});
  assert.equal(n,1);
});
test('publication requires opt-in, repeat is inert, web hold withdraws once',async()=>{
  const sku='CC-001',calls=[],state={offers:{},pending:{}};
  const args={state,save(){},desired:new Map([[sku,selected().get(sku)]]),allowPublish:new Set(),api:async(path,method)=>{
    calls.push([path,method]);return {sku:'BFCA-CC-001',marketplaceId:'EBAY_CA',offerId:'1',listingId:'2',status:'PUBLISHED',availableQuantity:1,pricingSummary:{price:{currency:'CAD',value:'17.95'}},listing:{listingId:'2',listingStatus:'ACTIVE',soldQuantity:0}}
  }};
  await reconcile(args);assert.equal(calls.length,0);
  args.allowPublish.add(sku);await reconcile(args);await reconcile(args);assert.equal(calls.length,4);
  args.desired.clear();await reconcile(args);await reconcile(args);assert.equal(calls.at(-1)[0],'offer/1/withdraw');assert.equal(calls.length,6);
});
test('incomplete publication must be inspected',async()=>{
  await assert.rejects(reconcile({state:{offers:{},pending:{'CC-001':true}},desired:selected(),allowPublish:new Set(['CC-001'])}),/incomplete/);
});
async function published(){
  const sku='CC-001',state={offers:{},pending:{},blocked:[]},calls=[];
  const remote={offerId:'1',listingId:'2',sku:'BFCA-'+sku,marketplaceId:'EBAY_CA',status:'PUBLISHED',
    availableQuantity:1,listing:{listingId:'2',listingStatus:'ACTIVE',soldQuantity:0},
    pricingSummary:{price:{currency:'CAD',value:'17.95'}}};
  const opts={state,save(){},desired:new Map([[sku,selected().get(sku)]]),allowPublish:new Set([sku]),
    async api(path,method,data){calls.push({path,method,data});return path==='bulk_update_price_quantity'?
      {responses:[{sku:remote.sku,statusCode:200}]}:remote}};
  await reconcile(opts);calls.length=0;
  return {opts,calls,remote};
}
test('remote price changes are repaired without resending stock',async()=>{
  const {opts,calls,remote}=await published();
  remote.pricingSummary.price.value='12.00';
  await reconcile(opts);
  assert.deepEqual(calls[1].data,{requests:[{sku:remote.sku,offers:[{offerId:'1',price:{currency:'CAD',value:'17.95'}}]}]});
  assert.equal(calls.length,2);
});
test('unimported sale and wrong listing prevent all publication',async()=>{
  const {opts,calls,remote}=await published();
  remote.listing.soldQuantity=1;
  await assert.rejects(reconcile(opts),/Sale awaiting/);
  remote.listing.listingId='9';
  await assert.rejects(reconcile(opts),/mismatch/);
  assert(calls.every(c=>!c.method));
});
test('unresolved publication blocks even a different SKU',async()=>{
  const {opts}=await published();opts.state.pending.OTHER=true;
  await assert.rejects(reconcile(opts),/incomplete/);
});
test('a bad order line does not prevent blocking known sales',async()=>{
  const state={offers:{'CC-002':{}},blocked:[],pending:{}};
  await assert.rejects(importSales([{lineItems:[{sku:'BFCA-UNKNOWN'},{sku:'BFCA-CC-002'}]}],
    state,units,async()=>{},()=>{}),/Unmapped/);
  assert(state.blocked.includes('SET-A'));
});
test('a confirmed sold quantity blocks web stock before the order feed catches up',async()=>{
  const {opts,remote}=await published();
  remote.listing.soldQuantity=1;
  opts.onSale=sku=>importSales([{lineItems:[{sku:'BFCA-'+sku}]}],opts.state,units,async()=>{},opts.save);
  await assert.rejects(reconcile(opts),/awaiting/);
  assert(opts.state.blocked.includes('CC-001'));
});

test('edited draft content and changed unit assignments invalidate approval',()=>{
  const p=rows.find(x=>x.sku==='CC-001');
  for(const edit of [{title:'New title'},{images:[]},{units:['OTHER']},{description:'Changed'}])
    assert.equal(eligible([{...p,...edit}],stock,units,rules,new Set()).size,0);
});
test('ad drafts keep complete suffixes and avoid duplicate years',()=>{
  for(const p of rows.filter(p=>!p.bundle&&p.label!=='Old Hollywood')){
    assert(p.title.endsWith(' Magazine Ad'));
    assert(!/Advertisement Magazine Ad/i.test(p.title));
    assert(!/^(\d{4}) \1 /.test(p.title));
  }
});

test('hold duplicate titles and related sets until independent physical review',()=>{
  for(const sku of ['VA-004','VA-062']){
    assert(!selected().has(sku));
    const approved={[sku]:{...rules[sku],copiesConfirmed:true}};
    assert(eligible(rows,stock,units,approved,new Set()).has(sku));
    for(const p of rows.filter(x=>x.bundle&&x.units.includes(sku)))
      assert(!eligible(rows,stock,units,{[p.sku]:rules[p.sku]},new Set()).has(p.sku));
  }
});
