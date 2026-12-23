'use strict';
let localToken=null,liveTimer=null,liveBusy=false,liveRegions=[],liveMatches=[],screenImage=null,selection=null,dragStart=null,lastRecognitionAt=0,liveRunning=false,deviceBusy=false;
const syncTracker=new BPLiveSync.Tracker();
let offlineReview=false,previewRegions=null,detectedOwnLane=null,offlineApplied=false,draftPhase='manual';
let configuredTemplate=false,fixedDeviceProfile=false,syncInitialized=false,currentRound=null;
try{currentRound=localStorage.getItem('gorge-live-round');}catch{}
try{const preference=localStorage.getItem('gorge-auto-sync');if(preference!==null){$('#auto-sync').checked=preference==='true';syncInitialized=true;}}catch{}
try{liveRegions=JSON.parse(localStorage.getItem('gorge-regions-v1'))||[];if(!Array.isArray(liveRegions))liveRegions=[];}catch{}
const kindName={ally:'我方',enemy:'敌方',preselect:'预选',ban:'禁用'};
function suggestedDetection(m){return BPLiveSync.choice(m);}
function setDraftPhase(phase){if(!['ban','preselect','pick','inactive','manual'].includes(phase))return;if(draftPhase!==phase){draftPhase=phase;renderExtra();}}
async function localApi(path,body,retry=true){
 const response=await fetch(path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json','X-BP-Token':localToken},body:body===undefined?undefined:JSON.stringify(body)});
 if(response.status===403&&body!==undefined&&retry){const config=await localApi('/api/config');localToken=config.token;return localApi(path,body,false);}
 let data;try{data=await response.json();}catch{throw Error('请通过“启动峡谷参谋.command”打开本地版，网页预览不支持 USB 采集。');}
 if(!response.ok)throw Error(data.error||'本地服务暂时无法连接');return data;
}
async function connectLocal(){if(localToken)return;const config=await localApi('/api/config');localToken=config.token;configuredTemplate=!!config.templateConfigured;if(configuredTemplate){liveRegions=[];try{localStorage.removeItem('gorge-regions-v1');}catch{}if(!syncInitialized){$('#auto-sync').checked=true;syncInitialized=true;}$('#device-profile-status').textContent='已保存这部 iPhone 的固定 BP 模板，连接后自动采集并按截图位置识别。';}else if(liveRegions.length)await localApi('/api/regions',{regions:liveRegions});}
function renderExtra(){
 renderUnassigned('preselect');
 $('#preselects').innerHTML=BP.lanes.map((l,i)=>{let h=byId.get(state.preselect?.[i]);return `<div class="preselect-item"><button class="preselect-button" data-preselect="${i}" ${state.ally[i]?'disabled':''}>${h?img(h):'＋'}${h?escape(h.name):'添加预选'}<span>${l.name}${state.ally[i]?' · 已锁定':''}</span></button>${h?`<button class="remove-slot" data-remove-pre="${i}" aria-label="移除${h.name}的预选">×</button>`:''}</div>`;}).join('');
 $('.ban-advice').hidden=draftPhase==='inactive';
 $('#recommend-heading').innerHTML=(draftPhase==='ban'?'选人预案 · 随阵容更新':'这一手，推荐这样选')+' <span>✦</span>';
 if(draftPhase==='pick'){
  $('#ban-advice-heading').textContent='禁用已结束';$('#ban-phase-label').textContent='当前为选人阶段';
  $('#ban-advice').innerHTML=state.bans.length?`<p class="small muted">已记录 ${state.bans.length} 位已禁用英雄，已从选人推荐中排除：</p><div class="tags">${state.bans.map(id=>`<span class="tag">${escape(byId.get(id)?.name||'未知')}</span>`).join('')}</div>`:'<p class="small muted">正在读取左右上角的已禁用名单；没有识别到的头像可在“禁用英雄”处补充。</p>';
  $('#ban-phase-note').textContent='选人阶段不会继续给出 ban 建议。左右上角仅用于读取已禁用英雄；未知头像请核对。';return;
 }
 $('#ban-advice-heading').textContent=draftPhase==='preselect'?'禁用准备 · 根据预选推演':'这一轮，考虑 ban 谁';
 $('#ban-phase-label').textContent=draftPhase==='ban'?'禁用阶段':draftPhase==='preselect'?'预选阶段':'保护我方阵容';
 $('#ban-phase-note').textContent='按我方已选、预选或英雄池的受限关系排序，不代表版本 ban 率。选人开始后改为展示已禁用名单。';
 const suggestions=BP.recommendBans(state,heroes);
 $('#ban-advice').innerHTML=suggestions.slice(0,3).map(p=>`<div class="ban-row">${img(p.hero)}<div><strong>${p.hero.name}</strong><p>${escape(p.reasons[0])}</p></div><button class="secondary" data-suggest-ban="${p.hero.id}" ${state.bans.length>=10?'disabled':''}>记为已 ban</button></div>`).join('')||'<p class="small muted">先添加我方已选、队友预选或英雄池，再判断哪些英雄值得禁用。</p>';
}
window.addEventListener('bp-render',renderExtra);renderExtra();
function slots(){const ban=$('#region-kind').value==='ban';$('#region-slot').innerHTML=(ban?Array.from({length:10},(_,i)=>({id:i+1,name:'禁用位 '+(i+1)})):BP.lanes).map(l=>`<option value="${l.id-1}">${l.name}</option>`).join('');}
slots();$('#region-kind').addEventListener('change',slots);
function renderRegions(){$('#region-list').innerHTML=liveRegions.map((r,i)=>`<button class="region-chip" data-delete-region="${i}" title="移除该区域">${i+1}. ${kindName[r.kind]} · ${r.kind==='ban'?r.slot+1:laneName(r.slot+1)} ×</button>`).join('');drawScreen();}
async function persistRegions(){try{await connectLocal();const result=await localApi('/api/regions',{regions:liveRegions});liveRegions=result.regions||[];localStorage.setItem('gorge-regions-v1',JSON.stringify(liveRegions));if(result.fixedProfile)toast('这部手机使用固定 BP 模板，无需重新框选');liveMatches=[];lastRecognitionAt=0;syncTracker.reset();renderMatches();renderRegions();}catch(e){toast(e.message);}}
function drawScreen(){const canvas=$('#screen-canvas'),ctx=canvas.getContext('2d');if(!screenImage){ctx.clearRect(0,0,canvas.width,canvas.height);return;}ctx.drawImage(screenImage,0,0,canvas.width,canvas.height);for(const [index,r] of (previewRegions||liveRegions).entries()){const [x,y,w,h]=r.box;ctx.lineWidth=3;ctx.strokeStyle=r.kind==='enemy'?'#f3a997':r.kind==='ban'?'#ddc17b':'#a1e3b8';ctx.strokeRect(x*canvas.width,y*canvas.height,w*canvas.width,h*canvas.height);ctx.font=`${Math.max(13,canvas.width/75)}px sans-serif`;ctx.fillStyle=ctx.strokeStyle;ctx.fillText(String(index+1),x*canvas.width+4,y*canvas.height+19);}if(selection){ctx.strokeStyle='#ffffff';ctx.lineWidth=3;ctx.setLineDash([7,5]);ctx.strokeRect(selection[0]*canvas.width,selection[1]*canvas.height,selection[2]*canvas.width,selection[3]*canvas.height);ctx.setLineDash([]);}}
const canvas=$('#screen-canvas');
function pointer(e){const b=canvas.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))];}
canvas.addEventListener('pointerdown',e=>{if(!screenImage)return;dragStart=pointer(e);canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{if(!dragStart)return;let p=pointer(e);selection=[Math.min(dragStart[0],p[0]),Math.min(dragStart[1],p[1]),Math.abs(p[0]-dragStart[0]),Math.abs(p[1]-dragStart[1])];drawScreen();});
canvas.addEventListener('pointerup',()=>{dragStart=null;});canvas.addEventListener('pointercancel',()=>{dragStart=null;});
async function refreshDevices(requestPermission=false){
 if(deviceBusy)return;deviceBusy=true;
 const button=$('#refresh-devices');button.disabled=true;$('#start-capture').disabled=true;
 try{
  await connectLocal();
  if(requestPermission){$('#capture-status').textContent='请在 macOS 弹出的相机 / 视频采集权限提示中点允许。';await localApi('/api/authorize',{});}
  $('#capture-status').textContent='正在检测 iPhone 屏幕设备，首次检测可能需要几秒…';
  const data=await localApi('/api/devices');
  $('#devices').innerHTML=data.devices.length?data.devices.map(d=>`<option value="${escape(d.id)}">${escape(d.name)} · USB 屏幕</option>`).join(''):'<option value="">暂无可用的 iPhone 屏幕设备</option>';
  $('#start-capture').disabled=!data.devices.length;
  $('#bind-device-profile').disabled=data.devices.length!==1||!!data.devices[0]?.fixedProfile;
  if(data.devices[0]?.fixedProfile)$('#device-profile-status').textContent='已绑定当前 iPhone · 固定截图位置 · 自动采集与推荐';
  if(data.permissionRequired){
   $('#capture-status').textContent=data.authorization==='notDetermined'?'需要先授权视频采集。点击“授权并检测”，在 macOS 权限提示中选择允许。':'系统未允许视频采集。请到系统设置 → 隐私与安全性 → 相机，允许启动助手的应用访问后，再点“授权并检测”。';
  }else{
   $('#capture-status').textContent=data.devices.length?'已找到 iPhone 的 USB 屏幕，点击“开始采集”。':'已获得采集权限，但尚未找到手机屏幕。请解锁 iPhone 并信任此 Mac，再重新检测。必要时用 QuickTime 的“新建影片录制”检查 USB 画面。';
  }
 }catch(e){$('#capture-status').textContent=e.message;}
 finally{deviceBusy=false;button.disabled=false;}
}
function renderMatches(){
 $('#recognition-results').innerHTML=liveMatches.length?liveMatches.map((m,i)=>{let h=byId.get(m.id);if(!h)return '';let defaultStatus=suggestedDetection(m);return `<div class="recognition-row ${!defaultStatus?'pending':''}">${img(h)}<div><strong>${escape(m.name)}</strong> · ${kindName[m.kind]} ${m.kind==='ban'?m.slot+1:Number.isInteger(m.slot)?laneName(m.slot+1):'分路待确认'}<small>${m.method==='ocr'?'文字识别':'头像相似度 '+m.similarity} · ${m.status}${m.slotSource==='corner-icon'?' · 分路角标':m.slotSource==='roles'?' · 分路推测':''}</small>${m.kind!=='ban'?`<select data-detection-lane="${i}" aria-label="${escape(m.name)}的分路"><option value="">分路待确认</option>${BP.lanes.map(l=>`<option value="${l.id-1}" ${m.slot===l.id-1?'selected':''}>${l.name}</option>`).join('')}</select>`:''}</div><select data-detection="${i}" aria-label="确认${escape(m.name)}的状态"><option value="">待确认 / 忽略</option>${m.kind==='ally'||m.kind==='preselect'?`<option value="preselect" ${defaultStatus==='preselect'?'selected':''}>队友预选</option><option value="ally" ${defaultStatus==='ally'?'selected':''}>我方已锁定</option>`:m.kind==='enemy'?`<option value="enemy" ${defaultStatus==='enemy'?'selected':''}>敌方已锁定</option>`:`<option value="ban" ${defaultStatus==='ban'?'selected':''}>已禁用</option>`}</select></div>`;}).join(''):'<p class="small muted">尚无可用识别结果。可导入清晰 BP 截图，或手动框选；不会强行猜测未识别区域。</p>';
 $('#apply-detections').disabled=!liveMatches.length;
}
function applyMatches(auto=false,matches=liveMatches){
 let changed=0,skipped=0,replaced=false;
 if(offlineReview&&!offlineApplied&&!auto){clearDraft();offlineApplied=true;replaced=true;}
 if(detectedOwnLane&&state.lane!==detectedOwnLane){state.lane=detectedOwnLane;changed++;}
 for(const [i,m] of matches.entries()){
 const desired=auto?suggestedDetection(m):document.querySelector(`[data-detection="${i}"]`)?.value;
 if(!desired||!byId.has(m.id))continue;
 const laneValue=auto?m.slot:document.querySelector(`[data-detection-lane="${i}"]`)?.value;
 const slot=auto?m.slot:laneValue===''||laneValue===undefined?null:Number(laneValue);
 const assigned=Number.isInteger(slot)&&slot>=0&&slot<5;
 const key=BP.unassignedKey(desired);
 const acknowledge=()=>{if(auto)syncTracker.acknowledge(m);};
 const previous=auto?syncTracker.previous(m):null;
 if(previous?.kind==='preselect'&&previous.id!==m.id){state.preselect=state.preselect.map(id=>id===previous.id?null:id);state.unassignedPreselect=state.unassignedPreselect.filter(id=>id!==previous.id);changed++;}
 const used=[...BP.lockedIds(state,'ally'),...BP.lockedIds(state,'enemy'),...state.bans];
 if(desired==='preselect'){
 if((assigned&&state.ally[slot])||used.includes(m.id)){skipped++;continue;}
 if(!assigned){if(!state.preselect.includes(m.id)&&!state[key].includes(m.id)){state[key].push(m.id);changed++;}acknowledge();continue;}
 state.unassignedPreselect=state.unassignedPreselect.filter(id=>id!==m.id);
 state.preselect=state.preselect.map((id,index)=>id===m.id&&index!==slot?null:id);
 if(state.preselect[slot]!==m.id){state.preselect[slot]=m.id;changed++;}acknowledge();continue;
 }
 if(desired==='ban'){
 if(state.bans.includes(m.id)){acknowledge();continue;}
 if(!used.includes(m.id)&&state.bans.length<10){state.bans.push(m.id);changed++;acknowledge();}else skipped++;continue;
 }
 const other=desired==='ally'?'enemy':'ally';
 if(state.bans.includes(m.id)||BP.lockedIds(state,other).includes(m.id)){skipped++;continue;}
 const existing=state[desired].indexOf(m.id);
 if(existing>=0&&(!assigned||existing===slot||(auto&&m.slotSource!=='corner-icon'))){acknowledge();continue;}
 if(!assigned||(auto&&state[desired][slot]&&state[desired][slot]!==m.id&&m.slotSource!=='corner-icon')){
  if(!state[key].includes(m.id)){state[key].push(m.id);changed++;}
  if(!assigned)acknowledge();continue;
 }
 // Keep a displaced known hero visible while its lane is being resolved.
 const displaced=state[desired][slot];if(displaced&&displaced!==m.id&&!state[key].includes(displaced))state[key].push(displaced);
 if(existing>=0)state[desired][existing]=null;
 state[key]=state[key].filter(id=>id!==m.id);state[desired][slot]=m.id;
 if(desired==='ally'){state.preselect=state.preselect.map((id,index)=>index===slot||id===m.id?null:id);state.unassignedPreselect=state.unassignedPreselect.filter(id=>id!==m.id);}
 changed++;acknowledge();
 }
 if(changed||replaced)update();if(!auto)toast(changed?`已应用 ${changed} 项${skipped?'，跳过 '+skipped+' 项冲突':''}`:'没有可应用的新结果，请确认状态或检查重复英雄');
}
async function poll(){if(liveBusy||offlineReview)return;liveBusy=true;try{
 const s=await localApi('/api/status');liveRunning=s.running;
 if(offlineReview)return;
 fixedDeviceProfile=!!s.deviceProfile?.bound;
 $('#add-region').disabled=fixedDeviceProfile;$('#clear-regions').disabled=fixedDeviceProfile;
 if(fixedDeviceProfile){liveRegions=[];$('#device-profile-status').textContent='当前 iPhone 已匹配固定 BP 模板 · 按你的截图坐标读取';}
 $('#live-status').textContent=s.fresh?'正在读取 iPhone · '+(s.profile?'手机固定 BP 模板':liveRegions.length+' 个识别区')+' · 打开面板查看结果':s.running?'等待手机画面，暂不更新建议':'采集未启动 · USB 连接后开始识别';
 $('.phone-bar').classList.toggle('offline',!s.fresh);
 if(!deviceBusy&&(s.running||s.error))$('#capture-status').textContent=s.error||(!s.running?'采集已停止。':s.fresh?(s.profile?'已收到手机画面，自动检查已校准的排位选人布局。':'已收到手机画面。拖动框选英雄名字或完整头像，保存后开始识别。'):s.waitingPermission?'正在等待 iPhone 首帧，请保持手机解锁。首次连接可能需要十余秒。':'画面超过 5 秒未更新，暂停识别同步；请检查数据线和手机状态。');
 if(s.fresh){
 if($('#live').open){const image=new Image();image.onload=()=>{if(offlineReview)return;screenImage=image;canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;$('#no-frame').style.display='none';drawScreen();};image.src='/api/frame?t='+Date.now();}
 const r=s.recognition;
 if(r.phase)setDraftPhase(r.phase);
 previewRegions=r.regions||null;detectedOwnLane=r.ownLane||null;
 if(fixedDeviceProfile&&r.active&&r.roundId&&$('#auto-sync').checked){
  if(currentRound!==r.roundId){currentRound=r.roundId;clearDraft();syncTracker.reset();try{localStorage.setItem('gorge-live-round',r.roundId);}catch{}update();}
 }
 const recognized=r.matches||[];if(r.profile&&!r.active)$('#live-status').textContent=r.stage==='非 BP 阶段'?'手机画面正常 · 非 BP 阶段，暂停选人识别':'手机画面正常 · 等待已校准的排位选人画面';if(recognized.length)$('#live-status').textContent=`${fixedDeviceProfile?'手机固定模板':'正在读取 iPhone'} · 持续更新 · 识别到 ${recognized.length} 项 · ${recognized.filter(m=>!suggestedDetection(m)).length} 项状态待确认`;
 if(!r.at){liveMatches=[];syncTracker.reset();renderMatches();}
 if(r.error)$('#capture-status').textContent=r.error;
 if(r.warning)$('#capture-status').textContent=r.warning;
 if(r.at&&r.at!==lastRecognitionAt){lastRecognitionAt=r.at;const ready=syncTracker.observe(r.matches||[],r.frameAt??r.at);if(JSON.stringify(r.matches)!==JSON.stringify(liveMatches)){liveMatches=r.matches||[];renderMatches();}if($('#auto-sync').checked&&ready.length)applyMatches(true,ready);}
 } else {liveMatches=[];lastRecognitionAt=0;syncTracker.reset(true);renderMatches();if(!s.running){screenImage=null;drawScreen();$('#no-frame').style.display='flex';}}
 }catch(e){$('#live-status').textContent='本地服务未连接';$('#capture-status').textContent=e.message;liveMatches=[];syncTracker.reset(true);renderMatches();}finally{liveBusy=false;}}
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
 if(b.id==='bind-device-profile'){try{await connectLocal();await localApi('/api/bind-profile',{device:$('#devices').value});configuredTemplate=true;liveRegions=[];localStorage.removeItem('gorge-regions-v1');$('#auto-sync').checked=true;syncInitialized=true;localStorage.setItem('gorge-auto-sync','true');$('#device-profile-status').textContent='已绑定这部 iPhone，后续连接自动按截图坐标识别。';b.disabled=true;renderRegions();if(!liveTimer)liveTimer=setInterval(poll,1800);await poll();}catch(error){toast(error.message);}return;}
 if(b.id==='reset'){syncTracker.reset();return;}
 if(b.id==='import-bp'){$('#bp-image').click();return;}
 if(b.id==='resume-live'){offlineReview=false;previewRegions=null;detectedOwnLane=null;syncTracker.reset();$('#resume-live').hidden=true;$('#apply-detections').textContent='应用已确认结果';await refreshDevices();if(!liveTimer)liveTimer=setInterval(poll,1800);await poll();return;}
 if(b.dataset.preselect!==undefined){const i=+b.dataset.preselect;openPicker('preselect','preselect',i);$('#picker-title').textContent='队友预选 · '+laneName(i+1);return;}
 if(b.dataset.removePre!==undefined){state.preselect[+b.dataset.removePre]=null;update();return;}
 if(b.dataset.suggestBan){const id=+b.dataset.suggestBan;if(state.bans.length<10&&!state.bans.includes(id)){state.bans.push(id);update();toast('已记为禁用，请在游戏内完成 ban 操作');}return;}
 if(b.dataset.deleteRegion!==undefined){liveRegions.splice(+b.dataset.deleteRegion,1);await persistRegions();return;}
 if(b.id==='open-live'){$('#live').showModal();renderRegions();if(offlineReview)return;await refreshDevices();if(!liveTimer&&localToken)liveTimer=setInterval(poll,1800);if(localToken)poll();return;}
 if(b.id==='refresh-devices'){await refreshDevices(true);return;}
 if(b.id==='start-capture'){try{offlineReview=false;previewRegions=null;$('#resume-live').hidden=true;$('#apply-detections').textContent='应用已确认结果';await connectLocal();await localApi('/api/start',{device:$('#devices').value});$('#capture-status').textContent='正在启动采集，请在系统提示中授权。';if(!liveTimer)liveTimer=setInterval(poll,1800);}catch(e){toast(e.message);}return;}
 if(b.id==='stop-capture'){try{await localApi('/api/stop',{});await poll();$('#capture-status').textContent='采集已停止，临时画面已清除。';toast('已停止采集并清除临时画面');}catch(e){toast(e.message);}return;}
 if(b.id==='add-region'){if(!selection||selection[2]<.005||selection[3]<.005){toast('请先在手机画面上拖动框选区域');return;}if(liveRegions.length>=30){toast('最多设置 30 个识别区');return;}const region={kind:$('#region-kind').value,slot:+$('#region-slot').value,box:selection};liveRegions=liveRegions.filter(r=>r.kind!==region.kind||r.slot!==region.slot);liveRegions.push(region);selection=null;await persistRegions();return;}
 if(b.id==='clear-regions'){liveRegions=[];selection=null;await persistRegions();return;}
 if(b.id==='apply-detections'){applyMatches(false);if(offlineReview)$('#live').close();return;}
});
$('#bp-image').addEventListener('change',async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 if(file.size>8*1024*1024){toast('请选择 8 MB 以内的 PNG 或 JPEG 截图');return;}
 syncTracker.reset();offlineReview=true;offlineApplied=false;detectedOwnLane=null;liveMatches=[];renderMatches();$('#resume-live').hidden=false;
 $('#apply-detections').textContent='载入截图阵容并查看推荐';
 if(!$('#live').open)$('#live').showModal();
 $('#capture-status').textContent='正在本机识别截图，图片不会上传到云端…';
 $('#live-status').textContent='正在分析导入的 BP 截图';
 try{
  const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('无法读取图片'));reader.readAsDataURL(file);});
  await connectLocal();const r=await localApi('/api/analyze-image',{image:data});
  if(!offlineReview)return;
  liveMatches=r.matches||[];detectedOwnLane=r.ownLane||null;previewRegions=r.regions||[];setDraftPhase(r.phase||'manual');
  const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('图片预览失败'));image.src=data;});
  if(!offlineReview)return;
  screenImage=image;canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;$('#no-frame').style.display='none';drawScreen();renderMatches();
  $('#capture-status').textContent=`截图分析：${liveMatches.length} 项候选。${r.warning||''} 应用时将替换当前局的阵容，英雄池保留。`;
  $('#live-status').textContent=`截图分析 · ${liveMatches.filter(m=>m.kind!=='ban').length} 位英雄 · ${detectedOwnLane?laneName(detectedOwnLane):'请确认你的分路'}${r.bansComplete?' · 禁用已结束':' · 禁用阶段请核对'}`;
 }catch(error){$('#capture-status').textContent=error.message;$('#live-status').textContent='截图分析失败，请重新导入';}
});
$('#auto-sync').addEventListener('change',()=>{syncTracker.reset();syncInitialized=true;try{localStorage.setItem('gorge-auto-sync',String($('#auto-sync').checked));}catch{}});

// The server handles device attachment. The page only follows its recognition
// and updates recommendations; opening a calibration dialog is not required.
connectLocal().then(()=>{if(configuredTemplate){if(!liveTimer)liveTimer=setInterval(poll,1800);poll();}}).catch(()=>{});

if(new URLSearchParams(location.search).get('connect')==='1'){
 $('#open-live').click();
 const url=new URL(location.href);url.searchParams.delete('connect');history.replaceState(null,'',url.pathname+url.search+url.hash);
}
