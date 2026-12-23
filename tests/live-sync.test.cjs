const {test}=require('node:test');const assert=require('node:assert/strict');
const {Tracker}=require('../dist/live-sync.js');
const pick=(id,seat=0)=>({id,kind:'enemy',seat,slot:seat,lockedEvidence:true});
test('one stable cell imports while every other cell keeps changing',()=>{
 const tracker=new Tracker(),one=pick(106);
 assert.deepEqual(tracker.observe([one,pick(1,1)],1),[]);
 const ready=tracker.observe([one,pick(2,1)],2);assert.deepEqual(ready,[one]);tracker.acknowledge(one);
 assert.deepEqual(tracker.observe([one,pick(3,1)],3),[]);
});
test('the same source frame cannot count as a second observation',()=>{
 const tracker=new Tracker(),one=pick(106);tracker.observe([one],1);
 assert.deepEqual(tracker.observe([one],1),[]);assert.deepEqual(tracker.observe([one],2),[one]);
});
test('ban and preselection confirm independently without turning preview into lock',()=>{
 const tracker=new Tracker(),ban={id:577,kind:'ban',slot:8,bannedEvidence:true},pre={id:131,kind:'preselect',seat:0,slot:1,preselectEvidence:true};
 tracker.observe([ban,pre,pick(1,2)],1);const ready=tracker.observe([ban,pre,pick(2,2)],2);
 assert.deepEqual(ready,[ban,pre]);assert.equal(ready[1].lockedEvidence,undefined);
});
test('unassigned identity can be imported, then updated after lane resolves',()=>{
 const tracker=new Tracker(),unknown={...pick(537),slot:null};tracker.observe([unknown],1);assert.deepEqual(tracker.observe([unknown],2),[unknown]);tracker.acknowledge(unknown);
 const resolved={...unknown,slot:0};assert.deepEqual(tracker.observe([resolved],3),[]);assert.deepEqual(tracker.observe([resolved],4),[resolved]);
});
test('gap, changed identity and reset each require fresh confirmation',()=>{
 const tracker=new Tracker(),one=pick(106);tracker.observe([one],1);tracker.observe([],2);
 assert.deepEqual(tracker.observe([one],3),[]);tracker.reset();assert.deepEqual(tracker.observe([one],4),[]);
 assert.deepEqual(tracker.observe([pick(109)],5),[]);
});
