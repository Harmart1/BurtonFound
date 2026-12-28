import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

export function catalogue(){
  const context={window:{},console,Intl};
  for(const path of [
    "public/products.js",
    "public/old-hollywood-item-data.js",
    "public/old-hollywood-sets-data.js",
    "public/old-hollywood-products.js",
    "public/coke-new-products.js",
    "public/coke-archive-singles.js",
    "public/vintage-cars-data.js",
    "public/vintage-cars-sets.js",
    "public/vintage-cars-products.js",
    "public/featured-merchandising.js"
]){
    runInNewContext(readFileSync(path,'utf8'),context,{filename:path,timeout:2000});
  }
  const rows=Array.from(context.window.BURTON_DATA.inventory).filter(p=>!p.cmsOnly);
  if(!rows.length||new Set(rows.map(p=>p.sku)).size!==rows.length) throw Error('Check catalogue IDs');
  return rows.map(p=>{
    const label={'coca-cola':'Coca-Cola',hollywood:'Old Hollywood',automobiles:'Automobile'}[p.collection]||p.category;
    const title=draftTitle(p,label);
    const description=[p.edition,p.cmsLongDescription||p.shortDescription,p.memberDetails?.map(m=>m.title).join(' • '),p.condition,p.conditionNotes,p.authenticityNote].filter(Boolean).join('\n\n');
    const images=[...new Set([p.image,...p.images||[],...p.memberDetails?.map(m=>m.image)||[]].filter(Boolean))].map(path=>{
      const u=new URL(path,'https://burtonandfound.ca/');
      if(u.origin!=='https://burtonandfound.ca'||!u.pathname.startsWith('/assets/'))throw Error('Unexpected image path');
      return u.href;
    });
    return {sku:p.sku,title,description,images,label,price:p.price,bundle:p.type==='bundle',units:[...p.catalogIds]};
  });
}

export function draftTitle(p,label){
  const set=p.type==='bundle';
  const ad=!set&&p.collection!=='hollywood';
  let subject=p.title.trim().replace(/\s+/g,' ');
  if(ad)subject=subject.replace(/\s+(?:magazine ad|advertisement)$/i,'');
  if(set)subject=subject.replace(/\s+set$/i,'');
  const year=p.year&& !subject.startsWith(String(p.year))?p.year:'';
  const category=(ad&&p.collection==='automobiles')||subject.toLowerCase().includes(label.toLowerCase())?'':label;
  const suffix=set?' Set':ad?' Magazine Ad':'';
  let text=[year,category,subject].filter(Boolean).join(' ');
  if(text.length+suffix.length>80){
    text=text.slice(0,81-suffix.length).replace(/\s+\S*$/,'').replace(/[ ·—,:-]+$/,'');
  }
  if(!text||text.length+suffix.length>80)throw Error('Review title '+p.sku);
  return text+suffix;
}

export function reviewData({title,images,description,units}){
  return {title,images,description,units};
}

export function reviewQueue(rows){
  const seen=new Set(),duplicates=new Set();
  for(const p of rows){
    const key=p.title.toLowerCase();
    if(seen.has(key))duplicates.add(key);
    seen.add(key);
  }
  const flagged=new Set(rows.filter(p=>duplicates.has(p.title.toLowerCase())).flatMap(p=>p.units));
  return rows.map(p=>({...p,
    conflicts:rows.filter(q=>q.sku!==p.sku&&p.units.some(id=>q.units.includes(id))).map(q=>q.sku),
    verifyCopies:p.units.some(id=>flagged.has(id))
  }));
}
