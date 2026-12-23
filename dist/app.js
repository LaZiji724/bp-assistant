'use strict';
const $=s=>document.querySelector(s), heroes=BP_DATA.heroes, byId=new Map(heroes.map(h=>[h.id,h])), storageKey='gorge-draft-v1';
let stored;try{stored=JSON.parse(localStorage.getItem(storageKey));}catch{}
let state=BP.sanitize(stored,heroes), analysis, expanded=false, picker=null, filter=0, toastTimer;
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const img=(h,cls='')=>`<img class="${cls}" src="assets/${h.id}.jpg" alt="${escape(h.name)}" loading="lazy">`;
const difficulty=h=>['','容易上手','适中','需要练习'][h.difficulty];
function toast(text){$('#toast').textContent=text;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2400);}
function save(){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{toast('浏览器未允许保存，本次仍可正常使用。');}}
function update(){state=BP.sanitize(state,heroes);save();render();}
function laneName(id){return BP.lanes.find(l=>l.id===id)?.name||'未定';}
function clearDraft(){for(const side of ['ally','enemy','preselect']){state[side]=Array(5).fill(null);state[BP.unassignedKey(side)]=[];}state.bans=[];}
function renderUnassigned(side){
 const preview=side==='preselect',key=BP.unassignedKey(side);
 $('#unassigned-'+side).innerHTML=(state[key]||[]).map(id=>{const hero=byId.get(id);return `<div class="unassigned-hero">${img(hero)}<div><strong>${escape(hero.name)}</strong><small>${preview?'预选':'已锁定'} · 分路待确认，已参与分析</small></div><select data-assign-unassigned="${side}:${id}" aria-label="确认${escape(hero.name)}的分路"><option value="">确认分路</option>${BP.lanes.map(l=>`<option value="${l.id-1}" ${state[side][l.id-1]||(preview&&state.ally[l.id-1])?'disabled':''}>${l.name}</option>`).join('')}</select><button class="text-button" data-remove-unassigned="${side}:${id}" aria-label="移除${escape(hero.name)}">×</button></div>`;}).join('');
}
function render(){
 analysis=BP.analyze(state,heroes);
 $('#lanes').innerHTML=BP.lanes.map(l=>`<button class="lane ${state.lane===l.id?'selected':''}" data-lane="${l.id}" aria-pressed="${state.lane===l.id}"><span class="lane-symbol" aria-hidden="true">${l.icon}</span>${l.name}</button>`).join('');
 for(const side of ['ally','enemy']){
 $('#'+side).innerHTML=BP.lanes.map((l,i)=>{let h=byId.get(state[side][i]),own=side==='ally'&&state.lane===l.id;return `<div class="slot-wrap"><button class="slot ${side==='enemy'?'enemy-slot':''} ${own?'own':''}" data-slot="${side}:${i}" aria-label="${side==='ally'?'我方':'敌方'}${l.name}：${h?h.name:'选择英雄'}">${own?'<span class="own-badge">我</span>':''}${h?`${img(h)}<strong>${escape(h.name)}</strong><span class="role">${l.name}${!h.roles.includes(l.id)?' · 跨路':''}</span>`:`<span class="plus">${own?'◇':'＋'}</span><span class="slot-label">${l.name}</span>${own?'<small>等待你的选择</small>':''}`}</button>${h?`<button class="remove-slot" data-remove="${side}:${i}" aria-label="移除${side==='ally'?'我方':'敌方'}${h.name}">×</button>`:''}</div>`;}).join('');
 renderUnassigned(side);$('#'+side+'-count').textContent=BP.lockedIds(state,side).length+' / 5 已选择';
 }
 $('#bans').innerHTML=state.bans.map(id=>{let h=byId.get(id);return `<button class="ban" data-unban="${id}" title="取消禁用${h.name}" aria-label="取消禁用${h.name}">${img(h)}</button>`;}).join('');
 $('#ban-count').textContent=state.bans.length+' / 10';$('#add-ban').disabled=state.bans.length>=10;
 $('#pool-count').textContent=state.pool.length;$('#only-pool').checked=state.onlyPool;$('#style').value=state.style;
 $('#metrics').innerHTML=[['front','前排承伤',2],['cc','控制能力',2],['magic','法术输出',1],['peel','后排保护',1]].map(([tag,label,target])=>{let n=analysis.a[tag];return `<div><div class="metric-label"><span>${label}</span><span>${analysis.ally.length?n+' 人':'待录入'}</span></div><div class="meter"><i style="width:${Math.min(100,n/target*100)}%"></i></div></div>`;}).join('');
 $('#issues').innerHTML=analysis.issues.map(x=>`<div class="issue ${x.kind}"><span>${x.kind==='warn'?'!':x.kind==='good'?'✓':'·'}</span><span>${escape(x.text)}</span></div>`).join('');
 $('#recommend-context').textContent=analysis.contextual?`${laneName(state.lane)} · 根据 ${analysis.ally.length} 位队友、${analysis.enemy.length} 位对手即时分析`:`${laneName(state.lane)}备选 · 添加双方英雄，获得针对性建议`;
 $('#result-count').textContent=analysis.picks.length+' 位可选';
 $('#recommendations').innerHTML=analysis.picks.slice(0,expanded?12:3).map((p,i)=>{let h=p.hero;return `<article class="pick ${i===0?'best':''}">${i===0?`<div class="pick-badge">✦ ${analysis.contextual?'当前优先考虑':'先从这些英雄开始'}</div>`:''}<div class="pick-head">${img(h,'pick-image')}<div class="pick-name"><h3>${h.name}</h3><small>${laneName(state.lane)} · ${difficulty(h)}</small></div><div class="pick-score">${analysis.contextual?p.score:'—'}<small>${analysis.contextual?'适配分 / 100':'分路备选'}</small></div></div><div class="tags">${h.tags.filter(t=>t!=='magic').slice(0,3).map(t=>`<span class="tag">${BP.labels[t]}</span>`).join('')}${state.pool.includes(h.id)?'<span class="tag">我的英雄池</span>':''}</div>${p.reasons.slice(0,2).map(r=>`<p class="pick-reason">${escape(r.text)}</p>`).join('')}<div class="pick-actions"><button class="detail-button" data-detail="${h.id}">为什么选 TA ↗${p.risks.length?' · 留意风险':''}</button><button class="pick-button" data-pick="${h.id}">${state.ally[state.lane-1]===h.id?'已选择 ✓':'选 TA →'}</button></div></article>`;}).join('')||`<div class="empty"><div class="empty-icon">◇</div><p>${state.onlyPool?'当前分路的英雄池中，没有可选英雄。':'当前分路没有可推荐的英雄。'}</p><p>试试添加英雄，或调整禁用与已选阵容。</p>${state.onlyPool?'<button class="primary" id="empty-pool">管理英雄池</button>':''}</div>`;
 $('#more').hidden=analysis.picks.length<=3;$('#more').textContent=expanded?'收起备选 ↑':'查看更多备选 ↓';
 window.dispatchEvent(new CustomEvent('bp-render'));
 $('#data-date').textContent='公开资料快照 · '+BP_DATA.updated;
 $('#coverage').textContent=`本地列表包含 ${heroes.length} 个英雄条目，其中 ${heroes.filter(h=>h.reviewed).length} 个已整理机制标签并参与推荐，其余仍可录入阵容，但不参与推荐。资料获取日期：${BP_DATA.updated}；这不是当前赛季完整性或实时同步的保证。`;
}
function openPicker(mode,side,index){picker={mode,side,index};filter=mode==='slot'?index+1:0;$('#search').value='';$('#picker-title').textContent=mode==='pool'?'我的英雄池':mode==='ban'?'添加禁用英雄':`${side==='ally'?'我方':'敌方'} · ${laneName(index+1)}`;$('#picker-kicker').textContent=mode==='pool'?'YOUR COMFORT PICKS':'HERO SELECT';renderFilters();renderGrid();$('#picker').showModal();$('#search').focus();}
function renderFilters(){$('#picker-filters').innerHTML=[{id:0,name:'全部'},...BP.lanes].map(l=>`<button data-filter="${l.id}" class="${filter===l.id?'selected':''}" aria-pressed="${filter===l.id}">${l.name}</button>`).join('');}
function renderGrid(){
 const q=$('#search').value.trim().toLowerCase().replace(/\s/g,'');
 const list=heroes.filter(h=>(!filter||h.roles.includes(filter))&&(!q||h.name.toLowerCase().includes(q)||h.pinyin.toLowerCase().includes(q)));
 $('#picker-caption').textContent=picker.mode==='pool'?'点击加入 / 移出英雄池。英雄池与选人偏好会自动保存在此浏览器。':'搜索也受分路筛选影响；找不到英雄时请切换“全部”。灰色英雄已被选择或禁用。';
 $('#hero-grid').innerHTML=list.map(h=>{let picked=BP.lockedIds(state,'ally').includes(h.id)||BP.lockedIds(state,'enemy').includes(h.id),banned=state.bans.includes(h.id),current=['slot','preselect'].includes(picker.mode)&&state[picker.side][picker.index]===h.id;let disabled=picker.mode!=='pool'&&(picked||banned)&&!current;return `<button class="hero-option ${picker.mode==='pool'&&state.pool.includes(h.id)?'in-pool':''}" data-hero="${h.id}" ${disabled?'disabled':''} ${picker.mode==='pool'?`aria-pressed="${state.pool.includes(h.id)}"`:''} aria-label="${escape(h.name)}${disabled?(banned?'，已禁用':'，已选择'):''}">${img(h)}<span>${escape(h.name)}</span><small>${disabled?(banned?'已禁用':'已选择'):!h.reviewed?'机制待完善':h.roles.map(laneName).join(' / ')}</small></button>`;}).join('')||'<p class="empty" style="grid-column:1/-1">没有找到英雄，试试切换“全部”或更换关键词。</p>';
 $('#picker-status').textContent=picker.mode==='pool'?`已加入 ${state.pool.length} 位英雄`:`显示 ${list.length} 位英雄${picker.mode==='ban'?' · 已禁用 '+state.bans.length+'/10':''}`;
}
function selectHero(id){if(!picker)return;let h=byId.get(id);if(!h)return;if(picker.mode==='pool'){state.pool=state.pool.includes(id)?state.pool.filter(x=>x!==id):[...state.pool,id];update();renderGrid();return;}
 const current=['slot','preselect'].includes(picker.mode)&&state[picker.side][picker.index]===id;if(!current&&[...BP.lockedIds(state,'ally'),...BP.lockedIds(state,'enemy'),...state.bans].includes(id)){toast('该英雄已被选择或禁用');return;}
 if(picker.mode==='preselect'){state.preselect[picker.index]=id;update();$('#picker').close();return;}
 if(picker.mode==='ban'){if(state.bans.length>=10)return;state.bans.push(id);update();renderGrid();if(state.bans.length>=10)$('#picker').close();return;}
 state[picker.side][picker.index]=id;update();$('#picker').close();if(!h.roles.includes(picker.index+1))toast('已作为跨路选择录入，请确认队友实际分路。');}
function pick(id){if(!analysis.picks.some(p=>p.hero.id===id))return;state.ally[state.lane-1]=id;update();toast(`已为你选择${byId.get(id).name}`);if($('#detail').open)$('#detail').close();}
function detail(id){const p=analysis.picks.find(p=>p.hero.id===id);if(!p)return;const h=p.hero;$('#detail-title').textContent=h.name+' · 选择依据';$('#detail-body').innerHTML=`<div class="detail-hero">${img(h)}<div><h3>${h.name}</h3><p>${laneName(state.lane)} · ${difficulty(h)} · ${analysis.contextual?p.score+' 适配分':'分路备选'}</p></div></div><div class="detail-block"><h3>为什么适合这一局</h3>${p.reasons.map(r=>`<p>✓ ${escape(r.text)}${r.points?'（+'+r.points+'）':''}</p>`).join('')}</div><div class="detail-block"><h3>需要留意</h3>${(p.risks.length?p.risks:['规则库暂未识别出明确风险，不代表没有克制关系。优先选择你已经熟悉的英雄。']).map(r=>`<p>${escape(r)}</p>`).join('')}</div><div class="detail-block"><h3>评分拆解</h3><div class="score-breakdown">${Object.entries(p.parts).map(([k,v])=>`<span>${({base:'基础',fit:'阵容补足',counter:'敌方应对',synergy:'队友配合',comfort:'偏好与熟练',risk:'风险扣分'})[k]} ${v>0?'+':''}${v}</span>`).join('')}</div><p class="muted small">加总 ${p.raw} 分，显示范围限制在 5–98 分。${analysis.contextual?'':'当前没有双方阵容，排序仅作分路参考。'}官网英雄关系可能滞后于游戏版本。</p></div><div class="detail-footer"><a href="${h.source}" target="_blank" rel="noopener">查看该英雄官方资料 ↗</a><button class="secondary" data-favorite="${h.id}">${state.pool.includes(h.id)?'移出英雄池':'＋ 加入英雄池'}</button><button class="primary" data-pick="${h.id}">选 TA</button></div>`;if(!$('#detail').open)$('#detail').showModal();}
document.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;
 if(b.dataset.removeUnassigned){const [side,id]=b.dataset.removeUnassigned.split(':');const key=BP.unassignedKey(side);state[key]=state[key].filter(value=>value!==+id);update();return;}
 if(b.dataset.close){$('#'+b.dataset.close).close();return;}
 if(b.dataset.lane){state.lane=Number(b.dataset.lane);expanded=false;update();return;}
 if(b.dataset.slot){let [side,i]=b.dataset.slot.split(':');openPicker('slot',side,+i);return;}
 if(b.dataset.remove){let [side,i]=b.dataset.remove.split(':');state[side][+i]=null;update();return;}
 if(b.dataset.unban){state.bans=state.bans.filter(id=>id!==+b.dataset.unban);update();return;}
 if(b.dataset.filter){filter=+b.dataset.filter;renderFilters();renderGrid();return;}
 if(b.dataset.hero){selectHero(+b.dataset.hero);return;}
 if(b.dataset.pick){pick(+b.dataset.pick);return;}
 if(b.dataset.detail){detail(+b.dataset.detail);return;}
 if(b.dataset.favorite){let id=+b.dataset.favorite;state.pool=state.pool.includes(id)?state.pool.filter(x=>x!==id):[...state.pool,id];update();if(analysis.picks.some(p=>p.hero.id===id))detail(id);else $('#detail').close();return;}
 if(['nav-pool','pool-tip','empty-pool'].includes(b.id)){openPicker('pool');return;}
 if(['nav-rules','sources'].includes(b.id)){$('#rules').showModal();return;}
 if(b.id==='add-ban'){openPicker('ban');return;}
 if(b.id==='more'){expanded=!expanded;render();return;}
 if(b.id==='reset'){clearDraft();expanded=false;update();toast('已清空本局，英雄池与偏好已保留');return;}
 if(b.id==='demo'){const id=n=>heroes.find(h=>h.name===n)?.id||null;clearDraft();state.lane=5;state.ally=['吕布','赵云','小乔','后羿',null].map(id);state.enemy=['夏侯惇','兰陵王','妲己','马可波罗',null].map(id);state.bans=[id('东皇太一'),id('蔡文姬')].filter(Boolean);state.onlyPool=false;expanded=false;update();toast('已载入示例：你负责游走，试着补足保护与控制');return;}
 if(b.id==='nav-draft')window.scrollTo({top:0,behavior:'smooth'});
});
document.addEventListener('change',e=>{
 const value=e.target.dataset.assignUnassigned;if(!value||e.target.value==='')return;
 const [side,rawId]=value.split(':'),id=+rawId,slot=+e.target.value,key=BP.unassignedKey(side);
 if(!state[key].includes(id)||state[side][slot]||(side==='preselect'&&state.ally[slot]))return;
 state[key]=state[key].filter(value=>value!==id);state[side][slot]=id;if(side==='ally')state.preselect[slot]=null;update();
});
$('#search').addEventListener('input',renderGrid);$('#only-pool').addEventListener('change',e=>{state.onlyPool=e.target.checked;update();});$('#style').addEventListener('change',e=>{state.style=e.target.value;update();});
document.addEventListener('error',e=>{if(e.target.tagName==='IMG'&&!e.target.classList.contains('image-fallback')){e.target.classList.add('image-fallback');e.target.src='assets/fallback.svg';}},true);
for(const d of document.querySelectorAll('dialog'))d.addEventListener('click',e=>{if(e.target===d){let r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
render();

document.addEventListener('keydown',e=>{if(e.key==='Escape'){const open=[...document.querySelectorAll('dialog[open]')].pop();if(open){e.preventDefault();open.close();}}});

if (new URLSearchParams(window.location.search).get('demo') === '1') {
  $('#demo').click();
  const cleanUrl = new URL(window.location.href);
  cleanUrl.searchParams.delete('demo');
  window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
}
