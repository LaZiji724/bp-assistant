const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.BP_TEST_URL||'http://127.0.0.1:5175';
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);
  await page.locator('#demo').click(); // Prove importing replaces a prior match.
  await page.locator('#bp-image').setInputFiles('tests/fixtures/bp-ranked-final.png');
  await page.waitForFunction(()=>document.querySelectorAll('.recognition-row').length===19,{timeout:20000});
  assert.match(await page.locator('#capture-status').textContent(),/禁用阶段已结束/);
  assert.equal(await page.locator('.recognition-row [data-detection] option:checked').allTextContents().then(a=>a.filter(s=>s.includes('已锁定')).length),9);
  assert.equal(await page.locator('.recognition-row').filter({hasText:'分路角标'}).count(),4);
  await page.locator('#apply-detections').click();
  assert.match(await page.locator('#ally-count').innerText(),/^4/);
  assert.match(await page.locator('#enemy-count').innerText(),/^5/);
  assert.match(await page.locator('#ban-count').innerText(),/^10/);
  assert.match(await page.locator('[data-slot="ally:1"]').innerText(),/裴擒虎/);
  assert.match(await page.locator('[data-slot="enemy:4"]').innerText(),/明世隐/);
  assert.match(await page.locator('.lane.selected').innerText(),/游走/);
  assert.ok(await page.locator('.pick').count()>0);
  assert.equal(await page.locator('[data-suggest-ban]').count(),0);
  assert.equal(await page.locator('#ban-advice-heading').innerText(),'禁用已结束');
  assert.match(await page.locator('#bans').innerHTML(),/577.jpg/);
  assert.ok(!(await page.locator('#bans button').evaluateAll(nodes=>nodes.map(n=>n.title))).some(title=>title.includes('空空儿')));
  assert.ok(!(await page.locator('.pick-name h3').allTextContents()).some(name=>['张良','盾山','米莱狄','东皇太一','瑶','金蝉','兰陵王','李信','少司缘','大乔'].includes(name)));
  const picks=await page.locator('.pick-name h3').allTextContents();
  await page.screenshot({path:'tests/ranked-import.png',fullPage:true});
  await page.locator('#open-live').click();
  await page.waitForTimeout(2200);
  assert.equal(await page.locator('.recognition-row').count(),19); // Live polling must not erase offline review.
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  assert.deepEqual(errors,[]);
  const config=await page.request.get(base+'/api/config').then(r=>r.json());
  const invalid=await page.request.post(base+'/api/analyze-image',{headers:{'X-BP-Token':config.token},data:{image:'data:image/png;base64,bm90IGFuIGltYWdl'}});
  assert.equal(invalid.status(),400);
  const denied=await page.request.post(base+'/api/analyze-image',{data:{image:''}});
  assert.equal(denied.status(),403);
  console.log('PASS: real screenshot → local API → 9 confirmed heroes → correct lanes → replacement of old lineup → recommendations; mobile, polling isolation, malformed image and token checks. Picks:',picks.join('、'));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
