// Seller identity must come from the same token that will read orders and edit offers.
export async function checkSeller({live,token,expectedEmail,expectedId,request}){
  if(!token||!expectedEmail?.trim()||!expectedEmail.includes('@'))throw Error('Set the private seller email');
  const origin=live?'https://apiz.ebay.com':'https://apiz.sandbox.ebay.com';
  const profile=await request(origin+'/commerce/identity/v1/user',{
    headers:{Authorization:'Bearer '+token,Accept:'application/json'}
  });
  const account=profile.accountType==='BUSINESS'?profile.businessAccount:
    profile.accountType==='INDIVIDUAL'?profile.individualAccount:null;
  const email=account?.email;
  if(typeof email!=='string'||email.trim().toLowerCase()!==expectedEmail.trim().toLowerCase())
    throw Error('Seller email unavailable or mismatched. Check eBay consent and account settings.');
  if(typeof profile.userId!=='string'||!profile.userId.trim()||
    (expectedId!==undefined&&profile.userId!==expectedId))throw Error('Seller ID unavailable or mismatched');
  return profile.userId;
}
