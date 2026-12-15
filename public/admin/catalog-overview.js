/* Read-only owner catalogue overview. */
(()=>{
'use strict';
const $=id=>document.getElementById(id), A=window.BURTON_ACCOUNT;
const root=$('catalogOverviewRows');if(!root||!A)return;
let rows=[],seq=0,owner=null;
const money=c=>new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(c/100);
const current=()=>owner&&owner.id===A.user()?.id&&owner.version===A.sessionVersion()&&A.recoveryState()==='none'&&!$('dashboard').hidden;
function reset(){$('catalogPricePreview')?.replaceChildren();if($('catalogPricePercent'))$('catalogPricePercent').value='';seq++;rows=[];owner=null;root.replaceChildren();$('catalogOverviewStatus').textContent='Load current catalogue prices.';$('catalogOverviewLoad').disabled=false;}
function filteredRows(){const q=$('catalogOverviewSearch').value.trim().toLowerCase(),f=$('catalogOverviewFilter').value;return rows.filter(r=>(f==='all'||(f==='available')===r.available)&&(!q||(r.sku+' '+r.title+' '+r.collection).toLowerCase().includes(q)));}
function render(){
 root.replaceChildren();$('catalogPricePreview')?.replaceChildren();if(!current())return;
 const filtered=filteredRows();
 $('catalogOverviewStatus').textContent=filtered.length+' of '+rows.length+' listings · '+rows.filter(r=>r.available).length+' available · prices in CAD';
 for(const r of filtered){const tr=document.createElement('tr');for(const v of [r.sku,r.title,r.collection,money(r.price_cents),r.available?'Available':'Unavailable']){const td=document.createElement('td');td.textContent=v;tr.append(td);}root.append(tr);}
}
$('catalogOverviewSearch').addEventListener('input',render);$('catalogOverviewFilter').addEventListener('change',render);
$('catalogOverviewLoad').addEventListener('click',async()=>{
 reset();const n=seq;owner={id:A.user()?.id,version:A.sessionVersion()};$('catalogOverviewLoad').disabled=true;
 try{if(!current())throw Error('Owner sign-in required.');
 const token=await A.authToken();if(!token||!current()||n!==seq)return;
 const auth=await fetch('/api/admin/me',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
 if(!auth.ok||(await auth.json()).admin!==true)throw Error('Owner access required.');
 const res=await fetch('/api/catalog',{cache:'no-store'});if(!res.ok)throw Error('Catalogue unavailable.');
 const data=await res.json();if(!current()||n!==seq)return;
 if(data.configured!==true||!Array.isArray(data.items))throw Error('Catalogue unavailable.');
 const metadata=new Map((window.BURTON_DATA?.inventory||[]).map(p=>[p.sku,p]));
 rows=data.items.map(r=>{if(typeof r.sku!=='string'||!Number.isSafeInteger(r.price_cents)||r.price_cents<=0||typeof r.available!=='boolean')throw Error('Invalid catalogue response.');const p=metadata.get(r.sku);return {...r,title:p?.title||r.sku,collection:p?.collection||'Unclassified'};});render();
 }catch(e){if(n===seq){rows=[];root.replaceChildren();$('catalogOverviewStatus').textContent=e.message;}}finally{if(n===seq)$('catalogOverviewLoad').disabled=false;}
});
$('catalogOverviewExport')?.addEventListener('click',()=>{
 if(!current()||!rows.length)return;
 const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 const csv=[['SKU','Title','Collection','Price CAD','Available'],...filteredRows().map(r=>[r.sku,r.title,r.collection,(r.price_cents/100).toFixed(2),r.available?'Yes':'No'])].map(r=>r.map(cell).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='burton-found-catalogue-'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('catalogPricePercent')?.addEventListener('input',()=>$('catalogPricePreview').replaceChildren());
$('catalogPriceCalculate')?.addEventListener('click',()=>{
 const out=$('catalogPricePreview');out.replaceChildren();
 if(!current()||!rows.length){out.textContent='Load the current catalogue first.';return;}
 const raw=$('catalogPricePercent').value.trim(),pct=Number(raw);
 if(!raw||!Number.isFinite(pct)||pct< -90||pct>100||Math.abs(pct*100-Math.round(pct*100))>1e-7){out.textContent='Enter a percentage from -90 to 100, with up to two decimal places.';return;}
 const selected=filteredRows();if(!selected.length){out.textContent='No matching listings.';return;}
 const changes=selected.map(r=>({...r,proposed:Math.max(1,Math.round(r.price_cents*(10000+Math.round(pct*100))/10000))}));
 const before=changes.reduce((s,r)=>s+r.price_cents,0),after=changes.reduce((s,r)=>s+r.proposed,0);
 const summary=document.createElement('p');summary.textContent=changes.length+' listings · '+money(before)+' → '+money(after)+' · difference '+money(after-before)+'. Sum of listing prices, not inventory valuation. Preview only; nothing saved.';out.append(summary);
 const exportButton=document.createElement('button');exportButton.type='button';exportButton.textContent='Download price proposal (JSON)';const version=seq;exportButton.addEventListener('click',()=>{if(!current()||version!==seq||!out.contains(exportButton))return;const proposal={schema:'bf-price-proposal-v1',currency:'CAD',created_at:new Date().toISOString(),percentage:pct,preview_only:true,changes:changes.map(r=>({sku:r.sku,expected_price_cents:r.price_cents,proposed_price_cents:r.proposed}))};const url=URL.createObjectURL(new Blob([JSON.stringify(proposal,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='burton-found-price-proposal-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});out.append(exportButton);
 const list=document.createElement('ul');for(const r of changes){const li=document.createElement('li');li.textContent=r.sku+' · '+money(r.price_cents)+' → '+money(r.proposed);list.append(li);}out.append(list);
});
document.addEventListener('bf:auth-change',reset);document.addEventListener('bf:recovery-state',reset);
})();
