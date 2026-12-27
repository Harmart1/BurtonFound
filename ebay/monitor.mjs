// Run under a service supervisor on one persistent host. No publication here.
import {spawnSync} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const {BF_EBAY_MODE:mode,BF_PRIVATE_DIR:dir,BF_PUBLISH_SKUS}=process.env;
if(!dir||!['sandbox','production'].includes(mode)||BF_PUBLISH_SKUS)
  throw Error('Set mode and private directory. Clear BF_PUBLISH_SKUS before monitoring.');
const interval=Number(process.env.BF_INTERVAL_SECONDS||120);
if(!Number.isInteger(interval)||interval<60||interval>900)throw Error('Use a 60–900 second interval');
if(process.argv.includes('--check')){
  const {lastSuccess}=JSON.parse(readFileSync(resolve(dir,mode+'.json'),'utf8'));
  const age=Date.now()-Date.parse(lastSuccess);
  if(!Number.isFinite(age)||age<0||age>interval*2000)throw Error('Stale or missing eBay sync');
  console.log('Last successful sync',lastSuccess);
}else{
  do{
    const result=spawnSync(process.execPath,['ebay/sync.mjs'],{stdio:'inherit',timeout:interval*1000});
    if(result.status!==0)throw Error('Sync interrupted. Review errors, inventory and lock before restart.');
    if(process.argv.includes('--once'))break;
    await sleep(interval*1000);
  }while(true);
}
