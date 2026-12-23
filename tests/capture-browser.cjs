const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try {
  const page=await browser.newPage();let authorized=false,authRequests=0,startRequests=0;
  await page.route('**/api/devices',r=>r.fulfill({json:authorized?{authorization:'authorized',permissionRequired:false,devices:[{id:'ios-screen:test',name:'测试 iPhone'}]}:{authorization:'notDetermined',permissionRequired:true,devices:[]}}));
  await page.route('**/api/authorize',r=>{authorized=true;authRequests++;return r.fulfill({json:{authorization:'authorized'}})});
  await page.route('**/api/status',r=>r.fulfill({json:{running:false,fresh:false,regions:[],recognition:{matches:[]},error:''}}));
  await page.route('**/api/start',r=>{startRequests++;return r.fulfill({json:{ok:true}})});
  await page.goto('http://127.0.0.1:5174/?connect=1');
  await page.waitForFunction(()=>document.querySelector('#capture-status').textContent.includes('需要先授权'));
  assert.equal(await page.locator('#start-capture').isDisabled(),true);
  assert.equal(authRequests,0);
  await page.locator('#refresh-devices').click();
  await page.waitForFunction(()=>!document.querySelector('#start-capture').disabled);
  assert.equal(authRequests,1);
  assert.ok((await page.locator('#devices').textContent()).includes('USB 屏幕'));
  await page.locator('#start-capture').click();
  assert.equal(startRequests,1);
  console.log('PASS: permission required is visible, authorization precedes device selection, explicit start works.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
