// Run actual production HTML, CSS and JS in a browser against an isolated mock backend.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.BF_BROWSER_MODULE||'playwright-core');
const root=resolve('public');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.json':'application/json','.woff2':'font/woff2'};
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
const ownerRow={id:'fixture-refunded-order',created_at:'2026-11-27T00:00:00Z',stripe_session_id:'cs_live_fixture_refunded',payment_intent:'pi_fixture',payment_status:'refunded',fulfillment_status:'needs_attention',subtotal_cents:1000,shipping_cents:500,total_cents:1500,item_lines:[{sku:'CC-010',price_cents:1000}]};
const ownerClean={...ownerRow,id:'fixture-paid-order',stripe_session_id:'cs_live_fixture_paid',payment_status:'paid',fulfillment_status:'processing'};
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://127.0.0.1').pathname;
    if(req.method!=='GET'){json(res,{error:'Fixture refuses all real HTTP writes'},405);return;}
    if(path==='/api/public-account-config')return json(res,{configured:true,supabaseUrl:'https://fixture.supabase.co',supabasePublishableKey:'sb_publishable_fixture'});
    if(path==='/api/catalog')return json(res,{configured:true,items:[{sku:'CC-010',price_cents:3995,available:true}]});
    if(path==='/api/health')return json(res,{service:'Burton & Found',checkout:'preview_only',currency:'CAD',shippingCountries:['CA'],shippingMode:'flat_rate',flatRates:[{country:'CA',standard:1995,express:3495,label:'Canada'}]});
    if(path==='/api/account-orders')return json(res,{orders:[]});
    if(path.startsWith('/api/admin/')&&req.headers.authorization==='Bearer fixture-owner'){
      if(path==='/api/admin/me')return json(res,{admin:true});
      if(path==='/api/admin/orders')return json(res,{orders:[ownerRow,ownerClean].map(o=>({...o,record_mode:'live',customer_name:'Fixture Collector',email:'collector@example.invalid',item_lines:o.item_lines.map(p=>({...p,title:'Fixture collectible'}))}))});
      if(path==='/api/admin/holds')return json(res,{holds:[]});
      if(path==='/api/admin/bookkeeping')return json(res,{orders:[ownerRow,ownerClean]});
      if(path==='/api/admin/stripe-reconciliation')return json(res,{from:'2026-11-01',to:'2026-11-30',mode:'live',excluded:0,notice:'Synthetic comparison only',rows:[{id:ownerRow.id,issues:['Refund reported — reconcile individual refund status and balance transactions'],refund_reported_cents:1500},{id:ownerClean.id,issues:['Disputed charge — manual review'],refund_reported_cents:0}]});
      if(path==='/api/admin/readiness')return json(res,{checkout:'preview_only'});
    }
    if(path==='/api/admin/me')return json(res,{error:'Fixture non-admin'},403);
    if(path.startsWith('/api/'))return json(res,{configured:false,products:[],collections:[],items:[]});
    if(path==='/account.html'){res.writeHead(307,{Location:'/account'});res.end();return;}
    let file=resolve(root,'.'+decodeURIComponent(path));
    if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
    if(path==='/')file=resolve(root,'index.html');
    else if(!extname(file))file+='.html';
    if(!(await stat(file)).isFile())throw Error('not a file');
    const body=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(body);
  }catch{res.writeHead(404);res.end();}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const origin='http://127.0.0.1:'+server.address().port;
let browser;
let passed=0;
try{
 browser=await chromium.launch({executablePath:process.env.BF_CHROME_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const test=async(name,viewport,fn)=>{
   const context=await browser.newContext({viewport,serviceWorkers:'block'});
   try{
     // Never permit outbound traffic to a real provider, even if code changes.
     await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
     await context.addInitScript(()=>{
       window.__bfCalls=[];
       let session=null,listener=null;
       const account={id:'fixture-user',email:'collector@example.invalid',user_metadata:{full_name:'Fixture Collector'}};
       const fragment=new URLSearchParams(location.hash.slice(1));
       const valid=fragment.get('type')==='recovery'&&fragment.get('access_token')==='fixture-recovery';
       if(valid)session={user:account,access_token:'fixture-recovery'};
       if(location.pathname==='/admin/orders.html'&&new URLSearchParams(location.search).get('owner_fixture')==='1')session={user:{...account,id:'fixture-owner'},access_token:'fixture-owner'};
       const log=(type,extra={})=>window.__bfCalls.push({type,...extra});
       const auth={
         onAuthStateChange(fn){listener=fn;return {data:{subscription:{unsubscribe(){}}}};},
         async getSession(){if(valid&&!window.__bfRecoverySent){window.__bfRecoverySent=true;listener?.('PASSWORD_RECOVERY',session);}return {data:{session}};},
         async signUp(v){log('signup',{email:v.email,redirect:v.options.emailRedirectTo});return {data:{session:null}};},
         async resetPasswordForEmail(email,v){log('recover',{email,redirect:v.redirectTo});return {};},
         async resend(v){log('resend',{email:v.email,redirect:v.options.emailRedirectTo});return {};},
         async signInWithPassword(v){log('signin',{email:v.email});if(v.password!=='FixturePassword123!')return {error:{code:'invalid_credentials'}};session={user:account,access_token:'fixture-session'};return {data:{user:account,session}};},
         async updateUser(v){log('password-update',{valid:typeof v.password==='string'&&v.password.length>=10});return {data:{user:account}};},
         async signOut(){log('signout');session=null;return {};}
       };
       const from=()=>({select(){return this},eq(){return this},order(){return this},maybeSingle(){return Promise.resolve({data:null})},upsert(){return Promise.resolve({data:null})},then(r){r({data:[]})}});
       window.supabase={createClient:()=>({auth,from})};
     });
     const page=await context.newPage();
     page.setDefaultTimeout(12000);
     const errors=[];page.on('pageerror',()=>errors.push('uncaught page exception'));
     await fn(page);
     assert.equal(errors.length,0,'Uncaught JavaScript error');
     passed++;console.log('PASS '+name);
   }finally{await context.close();}
 };
 const ready=async page=>{await page.waitForFunction(()=>window.BURTON_ACCOUNT?.connected());await page.evaluate(()=>window.BURTON_ACCOUNT.ready());};
 const visible=async(page,s)=>{await page.locator(s).waitFor({state:'visible'});};
 const hidden=async(page,s)=>{await page.locator(s).waitFor({state:'hidden'});};
 const message=async(page,pattern)=>{await page.waitForFunction(p=>new RegExp(p,'i').test(document.querySelector('#authMessage')?.textContent||''),pattern);};
 const checkCalls=async(page,expected)=>{const calls=await page.evaluate(()=>window.__bfCalls);for(const [type,redirect] of expected){assert(calls.some(v=>v.type===type&&(!redirect||v.redirect===redirect)),'Missing fixture call '+type);}};
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
   const size=viewport.width===390?'mobile':'desktop';
   await test(size+' account registration and recovery requests',viewport,async page=>{
     await page.goto(origin+'/account.html#signup');await ready(page);
     await visible(page,'#signUpForm');await hidden(page,'#signInForm');await hidden(page,'#recoveryForm');
     const f=page.locator('#signUpForm');await f.locator('[name=full_name]').fill('Fixture Collector');await f.locator('[name=email]').fill('collector@example.invalid');await f.locator('[name=password]').fill('FixturePassword123!');await f.locator('[name=confirm_password]').fill('FixturePassword123!');await f.locator('[name=legal]').check();await f.locator('[type=submit]').click();
     await message(page,'If this address is new');await visible(page,'#signInForm');
     await page.locator('#forgotButton').click();await visible(page,'#forgotForm');await page.locator('#forgotForm [name=email]').fill('collector@example.invalid');await page.locator('#forgotForm [type=submit]').click();await message(page,'Request accepted');
     await page.locator('#backSignIn').click();await page.locator('#resendButton').click();await visible(page,'#resendForm');await page.locator('#resendForm [name=email]').fill('collector@example.invalid');await page.locator('#resendForm [type=submit]').click();await message(page,'If confirmation is required');
     await checkCalls(page,[['signup',origin+'/account'],['recover',origin+'/account'],['resend',origin+'/account']]);
     await hidden(page,'#accountDashboard');
   });
   await test(size+' verified recovery, new password and sign-in',viewport,async page=>{
     await page.goto(origin+'/#access_token=fixture-recovery&type=recovery');await page.waitForURL(u=>u.pathname==='/account');await ready(page);
     await visible(page,'#recoveryForm');await hidden(page,'#signInForm');await hidden(page,'#accountDashboard');
     const f=page.locator('#recoveryForm');await f.locator('[name=password]').fill('FixturePassword123!');await f.locator('[name=confirm_password]').fill('NotTheSamePassword');await f.locator('[type=submit]').click();await message(page,'Passwords do not match');
     assert(!(await page.evaluate(()=>window.__bfCalls)).some(x=>x.type==='password-update'));
     await f.locator('[name=confirm_password]').fill('FixturePassword123!');await f.locator('[type=submit]').click();await visible(page,'#signInForm');await message(page,'Password changed successfully');
     assert(!page.url().includes('access_token'));await checkCalls(page,[['password-update'],['signout']]);
     const s=page.locator('#signInForm');await s.locator('[name=email]').fill('collector@example.invalid');await s.locator('[name=password]').fill('incorrect');await s.locator('[type=submit]').click();await message(page,'Email or password did not match');
     await s.locator('[name=password]').fill('FixturePassword123!');await s.locator('[type=submit]').click();await visible(page,'#accountDashboard');await hidden(page,'#ownerConsoleLink');await hidden(page,'#accountAccess');
   });
   await test(size+' expired recovery cannot change a password',viewport,async page=>{
     await page.goto(origin+'/account#error_code=otp_expired&type=recovery');await ready(page);await visible(page,'#recoveryPanel');await hidden(page,'#recoveryForm');await hidden(page,'#accountDashboard');
     await page.locator('#recoveryCancel').click();await visible(page,'#forgotForm');assert(!(await page.evaluate(()=>window.__bfCalls)).some(x=>x.type==='password-update'));
   });
   await test(size+' automobile collection and enquiry page accessibility',viewport,async page=>{
     await page.goto(origin+'/collections/automobiles.html');
     assert.equal(await page.locator('.mk-grid .mk-card').count(),98);
     assert.equal(await page.locator('.mk-grid .mk-enquiry').count(),98);
     assert.equal(await page.locator('h1').count(),1);
     await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Skip to content');
     await page.keyboard.press('Enter');await page.waitForURL(u=>u.hash==='#main');
     const cards=page.locator('.mk-grid .mk-card');
     await cards.first().scrollIntoViewIfNeeded();await page.waitForFunction(()=>{const im=document.querySelector('.mk-card img');return im?.complete&&im.naturalWidth>0;});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Collection horizontal overflow');
     assert.equal(await page.locator('img:not([alt])').count(),0);
     await cards.first().click();await page.locator('h1').waitFor({state:'visible'});
     assert.match(await page.locator('[data-bf-availability]').textContent(),/Enquiry only/);
     assert.match(await page.locator('[data-bf-shop-link]').textContent(),/request details/);
     assert.equal(await page.locator('[data-bf-stock-sku]').count(),1);
     assert.equal(await page.locator('script[src="/marketing-stock.js"]').count(),1);
     await page.waitForFunction(()=>{const im=document.querySelector('.mk-gallery img');return im?.complete&&im.naturalWidth>0;});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Product horizontal overflow');
     assert.equal(await page.locator('img:not([alt])').count(),0);
     const metrics=await page.evaluate(()=>({resources:performance.getEntriesByType('resource').length,encodedBytes:performance.getEntriesByType('resource').reduce((n,r)=>n+r.encodedBodySize,0),domReadyMs:Math.round(performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd||0)}));
     console.log('Local synthetic page measurements '+size+': '+JSON.stringify(metrics)+' (not real-user Core Web Vitals)');
   });
   await test(size+' live collection cards distinguish available and sold automobile items',viewport,async page=>{
     await page.route('**/api/catalog',route=>route.fulfill({json:{configured:true,items:[{sku:'VA-001',price_cents:1695,available:true,checkout_eligible:true},{sku:'VA-002',price_cents:2195,available:false,checkout_eligible:true}]}}));
     await page.goto(origin+'/collections/automobiles.html');
     const first=page.locator('[data-bf-card-sku="VA-001"]'),second=page.locator('[data-bf-card-sku="VA-002"]');
     await first.getByText('Available · Canadian checkout',{exact:true}).waitFor({state:'visible'});
     await second.getByText('Sold or reserved',{exact:true}).waitFor({state:'visible'});
     assert.match(await first.locator('[data-bf-card-price]').textContent(),/16\.95/);
     assert.equal(await first.locator('.mk-enquiry').count(),0);
     await first.click();await page.getByText('Available for Canadian checkout',{exact:true}).waitFor({state:'visible'});
     assert.match(await page.locator('[data-bf-shop-link]').textContent(),/add to bag/);
   });
   await test(size+' private owner exception report and mode isolation',viewport,async page=>{
     await page.goto(origin+'/admin/orders.html?owner_fixture=1');await visible(page,'#dashboard');
     const wizard=page.locator('#launchWizard');
     await wizard.locator('#wizardScope').waitFor({state:'visible'});
     assert.match(await wizard.textContent(),/Step 1 of 7/);
     await wizard.locator('.wizard-tick input').check();
     assert.match(await wizard.textContent(),/1 owner-marked reviewed/);
     await wizard.getByRole('button',{name:'Next',exact:true}).click();
     assert.match(await wizard.locator('.wizard-step h3').textContent(),/Confirm physical originals/);
     await wizard.locator('#wizardScope').selectOption('CA,US');
     assert.match(await wizard.textContent(),/Step 1 of 8/);
     assert.match(await wizard.textContent(),/0 owner-marked reviewed/);
     for(let i=0;i<5;i++)await wizard.getByRole('button',{name:'Next',exact:true}).click();
     assert.match(await wizard.locator('.wizard-step h3').textContent(),/Verify US customs/);
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Owner wizard horizontal overflow');
     await page.locator('#stockReviewLoad').click();
     const reviewCard=page.locator('.stock-review-card').first();await reviewCard.waitFor({state:'visible'});
     assert.match(await reviewCard.textContent(),/CC-010/);
     assert(await page.locator('#stockReviewDownload').isDisabled());
     for(const field of ['located','condition','unit','approved'])await reviewCard.locator('input[data-field="'+field+'"]').check();
     assert(await page.locator('#stockReviewDownload').isDisabled());
     for(const [field,value] of [['kg','0.15'],['length','35'],['width','28'],['height','1']])await reviewCard.locator('input[data-field="'+field+'"]').fill(value);
     assert(await page.locator('#stockReviewDownload').isEnabled());
     assert.match(await page.locator('#stockReviewStatus').textContent(),/1 of 1 candidates fully reviewed/);
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Stock review horizontal overflow');


     await page.locator('#ledgerFrom').fill('2026-11-01');await page.locator('#ledgerTo').fill('2026-11-30');
     await page.locator('#ledgerLoad').click();await page.locator('#exceptionRows tr').first().waitFor({state:'visible'});
     assert.equal(await page.locator('#exceptionRows tr').count(),1);assert.match(await page.locator('#exceptionRows').textContent(),/Local refunded status/);
     await page.locator('#stripeCompare').click();await page.waitForFunction(()=>document.querySelectorAll('#exceptionRows tr').length===2);
     assert.match(await page.locator('#exceptionRows').textContent(),/Disputed charge/);
     await page.locator('#exceptionFilter').selectOption('review');assert.equal(await page.locator('#exceptionRows tr').count(),1);
     await page.locator('#ledgerMode').selectOption('test');assert.equal(await page.locator('#exceptionRows tr').count(),0);
     assert(await page.locator('#exceptionExport').isDisabled());
     const live=page.locator('.order[data-id="fixture-paid-order"]'),review=page.locator('.order[data-id="fixture-refunded-order"]');
     assert(await live.locator('[data-action="summary"]').isVisible());
     assert.equal(await review.locator('[data-action="summary"]').count(),0);
     await live.locator('[data-action="shipping-cost"]').click();
     const panel=live.locator('.shipping-cost-panel');await panel.waitFor({state:'visible'});
     for(const [i,c] of ['3.00','1.00','0','0.50'].entries())await panel.locator('[data-expense="'+i+'"]').fill(c);
     assert.match(await panel.locator('[role="status"]').textContent(),/Shipping contribution.*0\.50/);
     await panel.locator('[data-expense="0"]').fill('6.00');
     assert.match(await panel.locator('[role="status"]').textContent(),/Shipping shortfall.*2\.50/);
     await live.locator('[data-action="shipping-cost"]').click();assert(await panel.isHidden());
     await live.locator('[data-action="shipping-cost"]').click();assert(await panel.isVisible());
     assert.match(await panel.locator('[role="status"]').textContent(),/Enter all four costs/);

   });
   for(const checkoutPage of ['/', '/storefront.html']) await test(size+' no startup checkout banner on '+checkoutPage,viewport,async page=>{
     let releaseHealth,healthStarted;
     const gate=new Promise(resolve=>{releaseHealth=resolve;});
     const started=new Promise(resolve=>{healthStarted=resolve;});
     await page.route('**/api/health',async route=>{healthStarted();await gate;return route.fulfill({status:503,json:{error:'Fixture temporarily unavailable'}});});
     await page.addInitScript(()=>localStorage.setItem('bf_guest_active_bag_v2','["CC-010"]'));
     await page.goto(origin+checkoutPage,{waitUntil:'domcontentloaded'});
     await started;
     try{
       assert(await page.locator('#setupNotice').isHidden(),'Homepage must not flash a checkout warning while health is pending');
       assert.match(await page.locator('#checkoutHelp').textContent(),/Checking current stock/);
     }finally{releaseHealth();}
     await page.waitForFunction(()=>document.querySelector('#checkoutHelp')?.textContent.includes('Online payment is not yet available'));
     assert(await page.locator('#setupNotice').isHidden(),'Offline state must not show a homepage checkout warning');
     await page.locator('#cartOpen').click();await visible(page,'#cartDrawer');
     assert.match(await page.locator('#checkoutHelp').textContent(),/Online payment is not yet available/);
     assert.match(await page.locator('#checkoutButton').textContent(),/Prepare purchase enquiry/);
     await page.unroute('**/api/health');
     await page.route('**/api/health',route=>route.fulfill({json:{checkout:'test_mode'}}));
     await page.reload();await visible(page,'#setupNotice');
     assert.match(await page.locator('#setupNotice').textContent(),/STRIPE TEST MODE/);
   });
   for(const checkoutPage of ['/', '/storefront.html']) await test(size+' Stripe checkout on '+checkoutPage,viewport,async page=>{
     await page.route('**/api/health',route=>route.fulfill({json:{service:'Burton & Found',checkout:'live_mode',currency:'CAD',shippingCountries:['CA'],shippingMode:'flat_rate',flatRates:[{country:'CA',standard:1995,express:3495,label:'Canada'}]}}));
     let reserved=false,cancelCalls=0,calls=0;
     const sessionId='cs_live_fixture123456789',cancelToken='a'.repeat(64);
     await page.route('**/api/catalog',route=>route.fulfill({json:{configured:true,items:[{sku:'CC-010',price_cents:3995,available:!reserved,checkout_eligible:true}]}}));
     await page.route('**/api/checkout-cancel',route=>{cancelCalls++;assert.deepEqual(route.request().postDataJSON(),{session_id:sessionId,cancel_token:cancelToken});reserved=false;return route.fulfill({json:{released:true}});});
     await page.route('**/api/checkout',route=>{calls++;const body=route.request().postDataJSON();assert.deepEqual(body.skus,['CC-010']);assert.equal(body.terms_version,'CA-2026-11-28');assert.equal(body.shipping_country,'CA');if(calls===1)return route.fulfill({status:503,json:{error:'Fixture payment connection unavailable'}});reserved=true;return route.fulfill({json:{url:'https://checkout.stripe.com/c/pay/'+sessionId,session_id:sessionId,cancel_token:cancelToken}});});
     // This route is synthetic and never contacts Stripe.
     await page.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<title>Isolated hosted checkout fixture</title>'}));
     await page.addInitScript(()=>localStorage.setItem('bf_guest_active_bag_v2','["CC-010"]'));
     await page.goto(origin+checkoutPage+'#shop');await ready(page);
     assert(await page.locator('#setupNotice').isHidden(),'Live checkout homepage must not show a warning');
     await page.locator('#cartOpen').click();await visible(page,'#cartDrawer');await visible(page,'#livePurchaseTerms');
     await page.locator('#checkoutButton').click();
     assert.equal(calls,0);assert.match(await page.locator('#checkoutHelp').textContent(),/confirm the purchase terms/);
     await page.locator('#liveTermsAccepted').check();await page.locator('#checkoutButton').click();
     await page.waitForFunction(()=>document.querySelector('#checkoutHelp')?.textContent.includes('Fixture payment connection unavailable')&&!document.querySelector('#checkoutButton')?.disabled);
     assert.equal(calls,1);
     // A failing optional analytics implementation must not interrupt navigation.
     await page.evaluate(()=>{window.BURTON_ACTIVITY={record(){throw Error('Fixture analytics failure')}}});
     await page.locator('#liveTermsAccepted').check();await page.locator('#checkoutButton').click();
     await page.waitForURL('https://checkout.stripe.com/**');assert.equal(calls,2);assert.equal(reserved,true);
     if(checkoutPage==='/'){
       await page.goto(origin+'/?checkout=cancelled#shop');await ready(page);
       await page.waitForFunction(()=>!sessionStorage.getItem('bf_pending_checkout_v1')&&document.querySelector('#productGrid [data-add="CC-010"]')?.textContent.includes('IN YOUR BAG'));
     }else{
       await page.goto(origin+checkoutPage+'#shop');await ready(page);await page.locator('#cartOpen').click();
       await page.locator('#cartItems [data-remove="CC-010"]').click();
       await page.waitForFunction(()=>document.querySelector('#productGrid [data-add="CC-010"]')?.textContent.includes('ADD TO BAG')&&!document.querySelector('#productGrid [data-add="CC-010"]')?.disabled);
     }
     assert.equal(cancelCalls,1);assert.equal(reserved,false);
   });
   await test(size+' back-to-top navigation on storefront and long collections',viewport,async page=>{
     await page.emulateMedia({reducedMotion:'reduce'});
     for(const path of ['/', '/storefront.html','/vintage-cars.html','/collections/coca-cola.html','/collections/hollywood.html','/collections/automobiles.html','/collections/sets.html']){
       await page.goto(origin+path);
       const button=page.locator('#bfBackToTop');
       await button.waitFor({state:'attached'});assert(await button.isHidden());
       await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
       await button.waitFor({state:'visible'});
       assert.equal(await button.getAttribute('aria-label'),'Back to top of page');
       const box=await button.boundingBox();assert(box&&box.height>=44&&box.x>=0&&box.x+box.width<=viewport.width+1);
       if(path==='/'){await page.locator('#cartOpen').evaluate(el=>el.click());await visible(page,'#cartDrawer');await hidden(page,'#bfBackToTop');await page.locator('#cartClose').click();await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));await visible(page,'#bfBackToTop');}
       await button.click();await page.waitForFunction(()=>window.scrollY===0);
       await hidden(page,'#bfBackToTop');
     }
   });
   await test(size+' stock changes while the bag stays open',viewport,async page=>{
     let available=true;
     await page.addInitScript(()=>localStorage.setItem('bf_guest_active_bag_v2','["CC-010"]'));
     await page.route('**/api/catalog',route=>route.fulfill({json:{configured:true,items:[{sku:'CC-010',price_cents:3995,available,checkout_eligible:true}]}}));
     await page.goto(origin+'/#shop');await ready(page);
     await page.locator('#cartOpen').click();await visible(page,'#cartDrawer');
     await page.waitForFunction(()=>document.querySelector('#cartItems [data-remove]'));
     available=false;
     await page.evaluate(()=>window.dispatchEvent(new Event('online')));
     await page.waitForFunction(()=>document.querySelector('#cartItems').textContent.includes('Sold or reserved'));
     assert(await page.locator('#checkoutButton').isDisabled());
     available=true;
     await page.evaluate(()=>window.dispatchEvent(new Event('online')));
     await page.waitForFunction(()=>!document.querySelector('#cartItems').textContent.includes('Sold or reserved'));
   });
   await test(size+' share-link pricing, independent editorial loading and flexible catalogue search',viewport,async page=>{
     let releaseCatalog,releaseEditorial,editorialStarted;
     const catalogGate=new Promise(resolve=>{releaseCatalog=resolve;});
     const editorialGate=new Promise(resolve=>{releaseEditorial=resolve;});
     const editorialRequested=new Promise(resolve=>{editorialStarted=resolve;});
     await page.route('**/api/health',route=>route.fulfill({json:{checkout:'live_mode',currency:'CAD',shippingCountries:['CA'],shippingMode:'flat_rate',flatRates:[{country:'CA',standard:1995}]}}));
     await page.route('**/api/catalog',async route=>{await catalogGate;return route.fulfill({json:{configured:true,items:[{sku:'CC-010',price_cents:3196,available:true,checkout_eligible:true}]}});});
     await page.route('**/api/cms/published',async route=>{editorialStarted();await editorialGate;return route.fulfill({json:{entries:[]}});});
     try{
       await page.goto(origin+'/?item=CC-010#shop',{waitUntil:'domcontentloaded'});
       await visible(page,'#productDialog');
       assert.match(await page.locator('#detailPrice').textContent(),/Checking live price/);
       assert.match(await page.locator('#detailAvailability').textContent(),/Checking current stock/);
       assert.match(await page.locator('#productGrid [data-sku="CC-010"] .product-price').textContent(),/Checking price/);
       releaseCatalog();
       await editorialRequested;
       await page.waitForFunction(()=>document.querySelector('#detailPrice')?.textContent.includes('31.96'));
       assert.match(await page.locator('#detailAvailability').textContent(),/In stock/);
       assert.match(await page.locator('#checkoutButton').textContent(),/Secure checkout with Stripe/);
       // The modal is updated in place and the storefront never flashes an unavailable-checkout banner.
       assert(await page.locator('#productDialog').isVisible());
       assert(await page.locator('#setupNotice').isHidden());
     }finally{releaseCatalog();releaseEditorial();}
     await ready(page);
     await page.locator('#productClose').click();
     const search=page.locator('#catalogSearch'),card=page.locator('#productGrid [data-sku="CC-010"]');
     await search.fill('CHARLIE 1950');
     await visible(page,'#productGrid [data-sku="CC-010"]');
     await search.fill('1950s coca-cola');
     await visible(page,'#productGrid [data-sku="CC-010"]');
     await search.fill('cc 010');
     await visible(page,'#productGrid [data-sku="CC-010"]');
     const count=await page.locator('#productGrid .product-card').count();
     assert.equal(Number(await page.locator('.tab[data-filter="all"] span').textContent()),count);
     // A live background refresh should retain focus on the same product control.
     await card.locator('[data-view]').focus();
     await page.evaluate(()=>window.dispatchEvent(new Event('online')));
     await page.waitForFunction(()=>!document.querySelector('#checkoutHelp')?.textContent.includes('Checking current stock'));
     assert.equal(await page.evaluate(()=>document.activeElement?.dataset.view),'CC-010');
     await search.fill('no possible catalogue match xyz');
     await visible(page,'#noResults');
     assert.equal(await page.locator('.tab[data-filter="all"] span').textContent(),'0');
     await page.locator('#clearSearch').click();
     assert.equal(await search.inputValue(),'');
     assert.equal(await page.evaluate(()=>document.activeElement?.id),'catalogSearch');
     // Optional analytics failure cannot stop a guest from adding a find to their local bag.
     await page.evaluate(()=>{window.BURTON_ACTIVITY={record(){throw Error('Fixture analytics unavailable')}}});
     await card.locator('[data-add]').click();
     assert.equal(await page.locator('#cartCount').textContent(),'1');
     await page.locator('#cartOpen').click();await visible(page,'#cartDrawer');
     assert.match(await page.locator('#cartSubtotal').textContent(),/31\.96/);
     await page.locator('#cartItems [data-remove="CC-010"]').click();
     assert.equal(await page.locator('#cartCount').textContent(),'0');
   });
   await test(size+' browse catalogue and guest shopping bag',viewport,async page=>{
     await page.goto(origin+'/#shop');await ready(page);await page.locator('#productGrid .product-card').first().waitFor({state:'visible'});
     assert((await page.locator('#productGrid .product-card').count())>0);
     const card=page.locator('#productGrid [data-sku="CC-010"]');await card.waitFor({state:'attached'});
     await card.locator('[data-view]').first().click();await visible(page,'#productDialog');await page.locator('#productClose').click();await hidden(page,'#productDialog');
     await card.locator('[data-add]').click();await page.waitForFunction(()=>document.querySelector('#cartCount')?.textContent.trim()==='1');await page.locator('#cartOpen').click();await visible(page,'#cartDrawer');await visible(page,'#flatShipping');assert.match(await page.locator('#flatShippingPrice').textContent(),/59\.90/);assert.match(await page.locator('#flatShippingPrice').textContent(),/74\.90/);await page.locator('#checkoutButton').click();await visible(page,'#infoDialog');assert.match(await page.locator('#enquiryDelivery').textContent(),/open your email app/);assert.match(await page.locator('#enquiryDraft').inputValue(),/CC-010/);await page.locator('#enquiryNote').fill('Please confirm dimensions');assert.match(await page.locator('#enquiryDraft').inputValue(),/Please confirm dimensions/);assert(await page.locator('#enquiryEmail').isVisible());await page.locator('#infoClose').click();await hidden(page,'#infoDialog');
     assert((await page.evaluate(()=>window.__bfCalls)).length===0,'Guest browsing must not call auth');
     await page.locator('#giftFinder summary').click();await page.locator('#giftInterest').selectOption('coca-cola');await page.locator('#giftBudget').selectOption('50');await page.locator('#giftFilter button').click();await page.locator('#giftResults .bf-find-card').first().waitFor({state:'visible'});
     assert.match(await page.locator('#giftResults').textContent(),/CC-010/);
     await page.locator('#giftInterest').selectOption('automobiles');await page.locator('#giftFilter button').click();assert.match(await page.locator('#giftStatus').textContent(),/No matches/);
     await page.locator('#giftIncludeEnquiry').check();await page.locator('#giftFilter button').click();await page.locator('#giftResults .bf-find-card').first().waitFor({state:'visible'});assert.match(await page.locator('#giftResults').textContent(),/Enquiry only/);
     await card.locator('[data-compare]').click();await page.locator('#compareFinds summary').click();await page.locator('#compareResults .bf-find-card').first().waitFor({state:'visible'});assert.match(await page.locator('#compareCount').textContent(),/1 of 3/);await page.locator('#compareClear').click();assert.match(await page.locator('#compareCount').textContent(),/0 of 3/);
   });
 }
 console.log('Browser launch verification: '+passed+' scenarios passed. No external provider traffic or production data.');
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
