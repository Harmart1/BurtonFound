/* Read-only owner catalogue overview. */
(()=>{
'use strict';
const $=id=>document.getElementById(id), A=window.BURTON_ACCOUNT;
const root=$('catalogOverviewRows');if(!root||!A)return;
let rows=[],seq=0,owner=null;
const money=c=>new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(c/100);
const current=()=>owner&&owner.id===A.user()?.id&&owner.version===A.sessionVersion()&&A.recoveryState()==='none'&&!$('dashboard').hidden;
function reset(){seq++;rows=[];owner=null;root.replaceChildren();$('catalogOverviewStatus').textContent='Load current catalogue prices.';$('catalogOverviewLoad').disabled=false;}
function render(){
 root.replaceChildren();if(!current())return;
 const q=$('catalogOverviewSearch').value.trim().toLowerCase(),f=$('catalogOverviewFilter').value;
 const filtered=rows.filter(r=>(f==='all'||(f==='available')===r.available)&&(!q||(r.sku+' '+r.title+' '+r.collection).toLowerCase().includes(q)));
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
document.addEventListener('bf:auth-change',reset);document.addEventListener('bf:recovery-state',reset);
})();
