const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');
const base=process.env.BP_TEST_URL||'http://127.0.0.1:5175';
const samples=JSON.parse(fs.readFileSync('tests/fixtures/fixed-profile-results.json','utf8'));
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];let frame=0,phase='gold',regionPosts=0;
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{localStorage.setItem('gorge-regions-v1',JSON.stringify([{kind:'ally',slot:0,box:[0,0,.1,.1]}]));localStorage.setItem('gorge-draft-v1',JSON.stringify({lane:1,ally:[135,502,109,174,null],enemy:[null,null,null,null,null],preselect:[null,null,null,null,null],bans:[106],pool:[171],onlyPool:false,style:'balanced'}));});
  await page.route('**/api/config',r=>r.fulfill({json:{token:'test-token',local:true,captureAvailable:true,templateConfigured:true}}));
  await page.route('**/api/regions',r=>{regionPosts++;return r.fulfill({json:{ok:true,regions:[]}})});
  await page.route('**/api/status',r=>{
   const sample=phase==='gold'?samples.gold:samples.original;
   const recognition=phase==='game'?{active:false,matches:[],stage:'非 BP 阶段',profile:'ranked-wide-v1'}:{...sample,matches:sample.matches.map(m=>({...m,similarity:m.similarity+(frame%2)*.001})),roundId:phase==='gold'?'round-one':'round-two'};
   return r.fulfill({json:{running:true,fresh:true,profile:'ranked-wide-v1',regions:[],deviceProfile:{id:'ranked-wide-v1',bound:true,autoSync:true},recognition:{...recognition,at:++frame,frameAt:Date.now()/1000}}});
  });
  await page.goto(base);
  // No opening the connection dialog, no clicking start, no manual calibration.
  await page.waitForFunction(()=>document.querySelector('[data-slot="ally:4"]').textContent.includes('刘禅'),{timeout:12000});
  assert.equal(await page.locator('#live').evaluate(d=>d.open),false);
  assert.equal(await page.locator('#auto-sync').isChecked(),true);
  assert.equal(regionPosts,0);assert.equal(await page.evaluate(()=>localStorage.getItem('gorge-regions-v1')),null);
  assert.match(await page.locator('#preselects').innerText(),/李白/);
  assert.match(await page.locator('#ally-count').innerText(),/^4/);
  assert.match(await page.locator('.lane.selected').innerText(),/游走/);
  assert.match(await page.locator('[data-slot="ally:1"]').innerText(),/等待|打野/);
  assert.match(await page.locator('#ban-count').innerText(),/^4/);
  assert.ok(await page.locator('.pick').count()>0);
  phase='game';await page.waitForFunction(()=>document.querySelector('#live-status').textContent.includes('非 BP'));
  assert.match(await page.locator('[data-slot="ally:4"]').innerText(),/刘禅/);
  phase='original';await page.waitForFunction(()=>document.querySelector('[data-slot="ally:1"]').textContent.includes('裴擒虎'),{timeout:12000});
  assert.ok(!(await page.locator('#preselects').innerText()).includes('李白'));
  assert.ok(!(await page.locator('#ally').innerText()).includes('刘禅'));
  assert.match(await page.locator('#enemy-count').innerText(),/^5/);
  assert.deepEqual(errors,[]);
  console.log('PASS: bound phone auto-follows fixed positions without opening calibration; old boxes ignored; gold lock and preselection sync; own lane detected; old match cleared; non-BP paused; new BP recommendations refreshed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
