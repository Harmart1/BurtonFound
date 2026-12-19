import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogue} from './catalogue.mjs';
import {eligible,importSales,reconcile} from './sync.mjs';
const rows=catalogue();
const units=new Map(rows.map(p=>[p.sku,p.units]));
const rules=Object.fromEntries(rows.map(p=>[p.sku,{approved:true,condition:'USED_EXCELLENT',categoryId:'123',aspects:{},merchantLocationKey:'test',listingPolicies:{paymentPolicyId:'1',returnPolicyId:'2',fulfillmentPolicyId:'3'}}]));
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
    calls.push([path,method]);return {sku:'BFCA-CC-001',marketplaceId:'EBAY_CA',offerId:'1',listingId:'2',status:'PUBLISHED',listing:{listingStatus:'ACTIVE',soldQuantity:0}}
  }};
  await reconcile(args);assert.equal(calls.length,0);
  args.allowPublish.add(sku);await reconcile(args);await reconcile(args);assert.equal(calls.length,3);
  args.desired.clear();await reconcile(args);await reconcile(args);assert.equal(calls.at(-1)[0],'offer/1/withdraw');assert.equal(calls.length,5);
});
test('incomplete publication must be inspected',async()=>{
  await assert.rejects(reconcile({state:{offers:{},pending:{'CC-001':true}},desired:selected(),allowPublish:new Set(['CC-001'])}),/incomplete/);
});