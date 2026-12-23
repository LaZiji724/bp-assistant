(function(root){
'use strict';
function choice(m){if(m.kind==='ban')return m.bannedEvidence?'ban':'';return m.kind==='preselect'&&(m.preselectEvidence||m.confidence>=.75)?'preselect':m.lockedEvidence?m.kind:'';}
function cell(m){return (m.kind==='preselect'?'ally':m.kind)+':'+(m.seat??m.region??m.slot??m.id);}
class Tracker {
 constructor(){this.reset();}
 reset(keepImported=false){this.cells=new Map();if(!keepImported||!this.imported)this.imported=new Map();this.frame=null;}
 observe(matches,frame){
  if(frame===this.frame)return [];
  this.frame=frame;const next=new Map(),ready=[];
  for(const m of matches){
   const desired=choice(m);if(!desired)continue;
   const key=cell(m),signature=JSON.stringify([m.id,desired,m.slot??null]),previous=this.cells.get(key);
   const entry=previous?.signature===signature?{...previous,count:previous.count+1}:{signature,count:1,applied:false};
   next.set(key,entry);if(entry.count>=2&&!entry.applied)ready.push(m);
  }
  this.cells=next;return ready;
 }
 previous(m){return this.imported.get(cell(m));}
 acknowledge(m){const entry=this.cells.get(cell(m));if(entry)entry.applied=true;this.imported.set(cell(m),{...m});}
}
const api={Tracker,choice};if(typeof module!=='undefined')module.exports=api;root.BPLiveSync=api;
})(typeof window!=='undefined'?window:globalThis);
