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
    const title=[p.year, p.title.toLowerCase().includes(label.toLowerCase())?'':label,p.title,p.type==='bundle'?'Set':p.collection==='hollywood'?'':'Magazine Ad'].filter(Boolean).join(' ').slice(0,80).trim();
    const description=[p.edition,p.cmsLongDescription||p.shortDescription,p.memberDetails?.map(m=>m.title).join(' • '),p.condition,p.conditionNotes,p.authenticityNote].filter(Boolean).join('\n\n');
    const images=[...new Set([p.image,...p.images||[],...p.memberDetails?.map(m=>m.image)||[]].filter(Boolean))].map(path=>{
      const u=new URL(path,'https://burtonandfound.ca/');
      if(u.origin!=='https://burtonandfound.ca'||!u.pathname.startsWith('/assets/'))throw Error('Unexpected image path');
      return u.href;
    });
    return {sku:p.sku,title,description,images,label,price:p.price,bundle:p.type==='bundle',units:[...p.catalogIds]};
  });
}
