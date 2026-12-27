import {catalogue} from './catalogue.mjs';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const dir=resolve(process.env.BF_PRIVATE_DIR||'.');
if(dir.startsWith(resolve('.')))throw Error('Set BF_PRIVATE_DIR outside checkout');
const rules=Object.fromEntries(catalogue().map(({sku,title,images,description,units})=>[sku,{
  review:{title,images,description,units},approved:false,categoryId:'',condition:'',aspects:{},
  merchantLocationKey:'',listingPolicies:{paymentPolicyId:'',fulfillmentPolicyId:'',returnPolicyId:''}
}]));
writeFileSync(dir+'/rules.json',JSON.stringify(rules,null,2),{flag:'wx',mode:0o600});