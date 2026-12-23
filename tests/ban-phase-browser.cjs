const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');const fs=require('node:fs');
const samples=JSON.parse(fs.readFileSync('tests/fixtures/fixed-profile-results.json','utf8'));
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
  const page=await browser.newPage();let phase='ban',frame=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/config',r=>r.fulfill({json:{token:'test',templateConfigured:true}}));
  await page.route('**/api/status',r=>r.fulfill({json:{running:true,fresh:true,regions:[],profile:'ranked-wide-v1',deviceProfile:{bound:true},recognition:{...(phase==='ban'?samples.ban:samples.gold),roundId:'one-round',at:++frame,frameAt:frame}}}));
  await page.goto('http://127.0.0.1:5175');
  await page.waitForFunction(()=>lastRecognitionAt>=1);await page.evaluate(()=>clearInterval(liveTimer));await page.evaluate(()=>poll());
  assert.match(await page.locator('#ban-count').innerText(),/^4/);
  assert.equal(await page.locator('#ban-phase-label').innerText(),'禁用阶段');
  assert.ok(await page.locator('[data-suggest-ban]').count()>0);
  const before=await page.locator('#bans .ban').count();
  phase='pick';await page.evaluate(()=>poll());
  assert.equal(await page.locator('#ban-advice-heading').innerText(),'禁用已结束');
  assert.equal(await page.locator('[data-suggest-ban]').count(),0);
  assert.equal(await page.locator('#bans .ban').count(),before);
  assert.match(await page.locator('#ban-phase-note').innerText(),/不会继续给出 ban 建议/);
  assert.ok(await page.locator('.pick').count()>0);
  assert.deepEqual(errors,[]);
  console.log('PASS: ban stage recommendations → pick stage completed-ban list; confirmed bans retained and excluded, no further ban controls.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
