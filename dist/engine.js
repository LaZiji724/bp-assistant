(function(root){
'use strict';
const lanes=[{id:1,name:'对抗路',icon:'⚔'},{id:2,name:'打野',icon:'♧'},{id:3,name:'中路',icon:'◇'},{id:4,name:'发育路',icon:'➶'},{id:5,name:'游走',icon:'♙'}];
const labels={front:'前排承伤',cc:'稳定控制',engage:'主动开团',peel:'后排保护',heal:'回复续航',dive:'切入后排',poke:'远程消耗',carry:'持续输出',antiTank:'处理前排',mobile:'灵活位移',magic:'法术伤害'};
const has=(h,t)=>h.tags.includes(t);
const unassignedKey=side=>'unassigned'+side[0].toUpperCase()+side.slice(1);
const lockedIds=(state,side)=>[...state[side],...(state[unassignedKey(side)]||[])].filter(Boolean);
const previewIds=state=>[...(state.preselect||[]),...(state.unassignedPreselect||[])].filter(Boolean);
function metrics(team){return Object.fromEntries(Object.keys(labels).map(t=>[t,team.filter(h=>has(h,t)).length]));}
function analyze(state,heroes){
 const byId=new Map(heroes.map(h=>[h.id,h]));
 const ownIndex=state.lane-1;
 const provisional=(state.preselect||Array(5).fill(null)).map((id,i)=>state.ally[i]?null:id);
 const ally=[...state.ally.map((id,i)=>id||provisional[i]).filter((_,i)=>i!==ownIndex),...(state.unassignedAlly||[]),...(state.unassignedPreselect||[])].map(id=>byId.get(id)).filter(Boolean);
 const enemy=lockedIds(state,'enemy').map(id=>byId.get(id)).filter(Boolean);
 const a=metrics(ally), e=metrics(enemy), taken=new Set([...state.ally.filter((_,i)=>i!==ownIndex),...(state.unassignedAlly||[]),...lockedIds(state,'enemy'),...state.bans]);
 const issues=[];
 if(provisional.some(Boolean)||state.unassignedPreselect?.length)issues.push({kind:'info',text:'当前推演包含队友预选；预选可能改变，不视为已锁定。'});
 if(state.unassignedAlly?.length||state.unassignedEnemy?.length||state.unassignedPreselect?.length)issues.push({kind:'info',text:'分路待确认的英雄已参与分析；确认分路后会归位，无需等待完整阵容。'});
 if(!ally.length) issues.push({kind:'info',text:'先录入队友英雄，判断阵容还缺什么。'});
 else {
 if(!a.front)issues.push({kind:'warn',text:'缺少前排：争夺河道和开团时，可能没人能先承伤。'});
 if(a.cc<2)issues.push({kind:'warn',text:'控制偏少：需要补充留人或反打能力。'});
 if(!a.magic)issues.push({kind:'warn',text:'法术伤害不足：对手更容易通过物理防御应对。'});
 if(!a.carry)issues.push({kind:'info',text:'持续输出待补：注意推塔、打龙和处理前排的效率。'});
 if(a.front && a.cc>=2 && a.magic && a.carry)issues.push({kind:'good',text:'基础阵容较完整，可以优先选择熟练英雄。'});
 }
 if(e.dive>=2)issues.push({kind:'warn',text:'敌方切入较多：留控制保护后排，避免落单。'});
 if(e.heal>=2)issues.push({kind:'warn',text:'敌方回复较多：对局中考虑重伤装备和集中击杀。'});
 const unknown=[...ally,...enemy].filter(h=>!h.reviewed);
 if(unknown.length)issues.push({kind:'info',text:`${unknown.map(h=>h.name).join('、')}的机制标签待完善，本次阵容评估不完整。`});
 const eligible=heroes.filter(h=>h.reviewed&&h.roles.includes(state.lane)&&!taken.has(h.id)&&(!state.onlyPool||state.pool.includes(h.id)));
 const contextual=ally.length+enemy.length>0;
 const picks=eligible.map(h=>{
 let parts={base:50,fit:0,counter:0,synergy:0,comfort:0,risk:0}; const reasons=[],risks=[];
 const add=(category,points,text)=>{parts[category]+=points;reasons.push({text,points});};
 if(ally.length){
 if(!a.front&&has(h,'front'))add('fit',12,'补足前排，为队友争取输出空间');
 if(a.cc<2&&has(h,'cc'))add('fit',10,'补充控制，提高留人与反打能力');
 if(!a.magic&&has(h,'magic'))add('fit',9,'补充法术伤害，丰富队伍伤害类型');
 if(!a.engage&&has(h,'engage'))add('fit',6,'提供先手，减少队伍被动接团');
 if(a.carry&&!a.peel&&has(h,'peel'))add('fit',8,'为己方持续输出英雄补充保护');
 }
 if(e.front>=2&&has(h,'antiTank'))add('counter',9,'敌方前排较多，具备处理坦克的手段');
 if(e.dive>=2&&(has(h,'peel')||has(h,'cc')))add('counter',7,'控制或保护能力有助于应对敌方切入');
 if(e.dive>=2&&has(h,'carry')&&!has(h,'mobile')){parts.risk-=8;risks.push('自身位移少，面对多名切入英雄时需要保护。');}
 const favorable=enemy.filter(o=>(h.counters||[]).includes(o.id)||(o.counteredBy||[]).includes(h.id));
 const adverse=enemy.filter(o=>(h.counteredBy||[]).includes(o.id)||(o.counters||[]).includes(h.id));
 if(favorable.length)add('counter',Math.min(14,favorable.length*7),`官网关系资料中对${favorable.map(x=>x.name).join('、')}有应对优势`);
 if(adverse.length){parts.risk-=Math.min(18,adverse.length*9);risks.push(`官网关系资料提示需留意${adverse.map(x=>x.name).join('、')}的限制。`);}
 const synergy=ally.filter(o=>(h.synergy||[]).includes(o.id)||(o.synergy||[]).includes(h.id));
 if(synergy.length)add('synergy',Math.min(10,synergy.length*5),`与${synergy.map(x=>x.name).join('、')}有配合空间`);
 if(state.pool.includes(h.id))add('comfort',8,'已加入你的英雄池，熟练度优先');
 if(state.style==='easy'){if(h.difficulty===1)add('comfort',6,'操作门槛较低，容易执行阵容任务');if(h.difficulty===3){parts.risk-=8;risks.push('操作门槛偏高，建议有练习基础再选。');}}
 if(state.style==='engage'&&has(h,'engage'))add('comfort',6,'符合你偏好的主动开团打法');
 if(!reasons.length)reasons.push({text:contextual?'符合当前分路，可作为备选；暂未发现明显阵容加分项':'符合当前分路，录入阵容后可获得针对性分析',points:0});
 const raw=Object.values(parts).reduce((x,y)=>x+y,0);
 return {hero:h,score:Math.max(5,Math.min(98,raw)),raw,parts,reasons,risks};
 }).sort((x,y)=>y.score-x.score||x.hero.difficulty-y.hero.difficulty||x.hero.id-y.hero.id);
 return {picks,issues,ally,enemy,a,e,unknown,contextual};
}
function sanitize(raw,heroes){
 const ids=new Set(heroes.map(h=>h.id)); const s={lane:3,ally:Array(5).fill(null),preselect:Array(5).fill(null),enemy:Array(5).fill(null),unassignedAlly:[],unassignedEnemy:[],unassignedPreselect:[],bans:[],pool:[],onlyPool:false,style:'balanced'};
 if(!raw||typeof raw!=='object')return s;
 if(lanes.some(l=>l.id===raw.lane))s.lane=raw.lane;
 const used=new Set();for(const side of ['ally','enemy'])for(let i=0;i<5;i++){let id=raw[side]?.[i];if(ids.has(id)&&!used.has(id)){s[side][i]=id;used.add(id);}}
 for(const side of ['ally','enemy']){const key=unassignedKey(side);for(const id of Array.isArray(raw[key])?raw[key]:[]){if(s[key].length>=5-s[side].filter(Boolean).length)break;if(ids.has(id)&&!used.has(id)){s[key].push(id);used.add(id);}}}
 s.preselect=Array.from({length:5},(_,i)=>ids.has(raw.preselect?.[i])?raw.preselect[i]:null);
 s.bans=Array.isArray(raw.bans)?[...new Set(raw.bans)].filter(id=>ids.has(id)&&!used.has(id)).slice(0,10):[];
 let previewBudget=5-s.ally.filter(Boolean).length-s.unassignedAlly.length;
 const reserved=new Set([...used,...s.bans]);s.preselect=s.preselect.map((id,i)=>{if(s.ally[i]||!id||reserved.has(id)||previewBudget<=0)return null;previewBudget--;reserved.add(id);return id;});
 for(const id of Array.isArray(raw.unassignedPreselect)?raw.unassignedPreselect:[]){if(s.unassignedPreselect.length>=5-s.ally.filter(Boolean).length-s.unassignedAlly.length-s.preselect.filter(Boolean).length)break;if(ids.has(id)&&!reserved.has(id)){s.unassignedPreselect.push(id);reserved.add(id);}}
 s.pool=Array.isArray(raw.pool)?[...new Set(raw.pool)].filter(id=>ids.has(id)):[];
 s.onlyPool=raw.onlyPool===true;s.style=['balanced','easy','engage'].includes(raw.style)?raw.style:'balanced';return s;
}
function recommendBans(state,heroes){
 const byId=new Map(heroes.map(h=>[h.id,h]));
 const protectedIds=new Set([...lockedIds(state,'ally'),...previewIds(state),...state.pool]);
 const excluded=new Set([...protectedIds,...lockedIds(state,'enemy'),...state.bans]);
 const allies=[...new Set([...lockedIds(state,'ally'),...previewIds(state)])].map(id=>byId.get(id)).filter(Boolean);
 const pool=state.pool.map(id=>byId.get(id)).filter(h=>h&&h.roles.includes(state.lane));
 const targets=allies.length?allies:pool;
 if(!targets.length)return [];
 return heroes.filter(h=>h.reviewed&&!excluded.has(h.id)).map(h=>{
  let score=0;const reasons=[];
  const vulnerable=targets.filter(o=>(h.counters||[]).includes(o.id)||(o.counteredBy||[]).includes(h.id));
  if(vulnerable.length){score+=vulnerable.length*10;reasons.push(`官网关系资料中，${h.name}可能限制${vulnerable.map(o=>o.name).join('、')}`);}
  if(has(h,'dive')&&targets.some(o=>has(o,'carry')&&!has(o,'mobile'))){score+=4;reasons.push('具备切后排能力，可能威胁我方缺位移的输出英雄');}
  if(has(h,'cc')&&targets.filter(o=>has(o,'dive')).length>=2){score+=3;reasons.push('控制能力可能影响我方多名切入英雄的发挥');}
  return {hero:h,score,reasons};
 }).filter(p=>p.score>0).sort((a,b)=>b.score-a.score||a.hero.id-b.hero.id).slice(0,5);
}
const api={lanes,labels,metrics,analyze,sanitize,recommendBans,lockedIds,unassignedKey};if(typeof module!=='undefined')module.exports=api;root.BP=api;
})(typeof window!=='undefined'?window:globalThis);
