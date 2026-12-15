import {json,error,requireAdmin,checkSameOrigin,rpc} from '../../_lib/core.js';
// Explicit owner confirmation and exact expected prices are required.
export async function onRequestPost({request,env}){
 if(!checkSameOrigin(request))return error(403,'Same-origin request required');
 try{
 const owner=await requireAdmin(request,env);if(!owner)return error(403,'Administrator access required');
 if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return error(415,'JSON required');
 const raw=await request.text();if(raw.length>200000)return error(413,'Proposal too large');
 let body;try{body=JSON.parse(raw)}catch{return error(400,'Invalid JSON')}
 const {batch_id,changes,confirmation}=body||{};
 if(confirmation!=='APPLY PRICE CHANGES'||typeof batch_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(batch_id)||!Array.isArray(changes)||!changes.length||changes.length>1000)return error(400,'Invalid or unconfirmed proposal');
 const seen=new Set();
 for(const c of changes){
 if(!c||typeof c.sku!=='string'||! /^[A-Z0-9-]{2,64}$/.test(c.sku)||seen.has(c.sku)||!Number.isSafeInteger(c.expected_price_cents)||!Number.isSafeInteger(c.proposed_price_cents)||c.expected_price_cents<1||c.proposed_price_cents<1||c.expected_price_cents>2147483647||c.proposed_price_cents>2147483647||c.expected_price_cents===c.proposed_price_cents)return error(400,'Invalid price entry');
 seen.add(c.sku);
 }
 const updated=await rpc(env,'bf_apply_price_proposal',{p_actor:owner.id,p_batch:batch_id,p_changes:changes.map(({sku,expected_price_cents,proposed_price_cents})=>({sku,expected_price_cents,proposed_price_cents}))});
 if(updated!==changes.length)return error(503,'Update result uncertain; reload catalogue before retrying');
 return json({batch_id,updated});
 }catch(e){console.error('Owner price proposal failed',e?.message||'unknown');return error(409,'Price update could not be confirmed. Reload catalogue before retrying.');}
}
