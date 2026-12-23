const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  let frame=1,matches=[],calls=0,fresh=true;
  const pick=(id,name,seat,slot)=>({id,name,kind:'enemy',seat,slot,lockedEvidence:true,slotSource:slot===null?null:'roles',method:'portrait',similarity:.96,status:'已锁定'});
  const pre=(id,name)=>({id,name,kind:'preselect',seat:0,slot:3,preselectEvidence:true,lockedEvidence:false,method:'portrait',similarity:.96,status:'预选'});
  const xiao=pick(106,'小乔',0,2),sikong=pick(537,'司空震',1,null),zhao=pick(107,'赵云',2,1);
  const ban={id:156,name:'张良',kind:'ban',slot:0,bannedEvidence:true,lockedEvidence:false,method:'ban-portrait',similarity:.99,status:'已禁用'};
  await page.route('**/api/config',r=>r.fulfill({json:{token:'test',templateConfigured:true}}));
  await page.route('**/api/status',r=>{calls++;return r.fulfill({json:{running:true,fresh,regions:[],profile:'ranked-wide-v1',deviceProfile:{bound:true},recognition:{active:true,phase:'pick',roundId:'progressive',ownLane:5,at:frame,frameAt:frame,matches}}});});
  matches=[xiao,pre(174,'虞姬'),ban];await page.goto(process.env.BP_TEST_URL||'http://127.0.0.1:5175');
  await page.waitForFunction(()=>lastRecognitionAt===1);await page.evaluate(()=>clearInterval(liveTimer));
  assert.match(await page.locator('#enemy-count').innerText(),/^0/);
  async function next(items){matches=items;frame++;await page.evaluate(()=>poll());}
  await next([xiao,pre(112,'鲁班七号'),ban,sikong]);
  assert.match(await page.locator('#enemy-count').innerText(),/^1/);
  assert.match(await page.locator('#recommend-context').innerText(),/1 位对手/);
  assert.match(await page.locator('#ban-count').innerText(),/^1/);
  assert.ok(await page.locator('.pick').count()>0);
  await next([xiao,pre(169,'后羿'),ban,sikong]);
  assert.match(await page.locator('#enemy-count').innerText(),/^2/);
  assert.match(await page.locator('#unassigned-enemy').innerText(),/司空震.*|分路待确认/);
  assert.match(await page.locator('#recommend-context').innerText(),/2 位对手/);
  await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.screenshot({path:'tests/progressive-partial.png',fullPage:true});await page.setViewportSize({width:1440,height:1100});
  await next([xiao,pre(169,'后羿'),ban,sikong,zhao]);
  assert.match(await page.locator('#preselects').innerText(),/后羿/);
  assert.match(await page.locator('#ally-count').innerText(),/^0/); // Preview stays a preview.
  await next([xiao,pre(174,'虞姬'),ban,{...sikong,slot:0,slotSource:'roles'},zhao]);
  assert.match(await page.locator('#enemy-count').innerText(),/^3/);
  await next([xiao,pre(174,'虞姬'),ban,{...sikong,slot:0,slotSource:'roles'},zhao]);
  assert.match(await page.locator('[data-slot="enemy:0"]').innerText(),/司空震/);
  assert.equal(await page.locator('#unassigned-enemy .unassigned-hero').count(),0);
  assert.match(await page.locator('#preselects').innerText(),/虞姬/);
  assert.ok(!(await page.locator('#preselects').innerText()).includes('后羿'));
  fresh=false;await next([]);
  assert.equal(await page.locator('#apply-detections').isDisabled(),true);
  assert.match(await page.locator('#enemy-count').innerText(),/^3/);
  assert.ok(calls>=7);assert.deepEqual(errors,[]);
  console.log('PASS: changing partial frames progressively import 1→2→3 enemies, confirmed ban and changing preselection; unknown lane affects recommendations before resolution; no full-team wait; stale input paused.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
