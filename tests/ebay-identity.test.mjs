import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkSeller} from '../ebay/identity.mjs';
const opts={live:false,token:'test',expectedId:'seller1',expectedEmail:'test@example.invalid'};
const profile={userId:'seller1',accountType:'BUSINESS',businessAccount:{email:'Test@example.invalid'}};
test('read only seller match uses sandbox and token',async()=>{
  assert.equal(await checkSeller({...opts,request:async(url,options)=>{
    assert.equal(url,'https://apiz.sandbox.ebay.com/commerce/identity/v1/user');
    assert.equal(options.headers.Authorization,'Bearer test');return profile;
  }}),'seller1');
});
test('individual account and production host',async()=>{
  assert.equal(await checkSeller({...opts,live:true,request:async url=>{
    assert.equal(new URL(url).hostname,'apiz.ebay.com');
    return {...profile,accountType:'INDIVIDUAL',individualAccount:profile.businessAccount};
  }}),'seller1');
});
test('missing mailbox, different owner and mismatched email stop without exposing PII',async()=>{
  for(const change of [{businessAccount:{}},{userId:'other'},{businessAccount:{email:'other@example.invalid'}}])
    await assert.rejects(checkSeller({...opts,request:async()=>({...profile,...change})}),
      e=>e.message.includes('mismatched')&&!e.message.includes('@'));
});
