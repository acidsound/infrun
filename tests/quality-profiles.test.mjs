// node --test tests/quality-profiles.test.mjs  (Node 22.7+; no npm install)
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES, selectInitialTier, sceneProfile, FrameBudget, GpuTimer } from '../src/render/QualityProfiles.js';

test('explicit URL > saved > pointer default; inherited keys are not a tier',()=>{
  assert.equal(selectInitialTier({search:'?quality=ULTRA',saved:'low'}),'ultra');
  assert.equal(selectInitialTier({search:'?quality=constructor',saved:'medium'}),'medium');
  assert.equal(selectInitialTier({saved:'__proto__',coarse:true}),'medium');
  assert.equal(selectInitialTier(), 'high');
});
test('all four tiers have a real budget; XR caps scene complexity without changing the preference',()=>{
  const q=Object.values(PROFILES);
  assert.deepEqual(q.map(p=>p.rank),[0,1,2,3]);
  for(const p of q){
    assert.equal(sceneProfile(p,false),p);
    assert.equal(sceneProfile(p,true).rank,Math.min(p.rank,1));
    assert.ok(p.scaleFloor>0 && p.scaleFloor<=1);
  }
});
test('slow sustained GPU pressure lowers resolution, fast windows restore it; stalls and CPU pressure alone do not',()=>{
  const b=new FrameBudget(), feed=(ms,n,gpu)=>{for(let i=0;i<n;i++)b.observe(ms,0.75,gpu);};
  feed(38,126,23); assert.equal(b.scale,1);feed(38,2,23);assert.equal(b.scale,0.92);
  feed(38,64*32,23);assert.equal(b.scale,0.75);
  feed(16.7,64*4,7);assert.equal(b.scale,0.79);
  feed(16.7,64*24,null);assert.equal(b.scale,1);
  feed(42,64*4,4);assert.equal(b.scale,1);
  const i=b.count;feed(4000,5,null);b.observe(NaN,0.75);assert.equal(b.count,i);
  b.reset();assert.equal(b.p90,null);
  for(let i=0;i<256;i++)b.observe(48,0.7,32,false);
  assert.equal(b.p90,48);assert.equal(b.scale,1);
});
test('unsupported GPU telemetry reports null, not zero cost',()=>{
  const t=new GpuTimer({getExtension:()=>null});
  for(let i=0;i<128;i++){t.begin();t.end();}
  assert.equal(t.ms,null);assert.equal(t.pending.length,0);
});
test('one asynchronous sample and disjoint invalidation without blocking for a result',()=>{
  let available=false,disjoint=false,disposed=0,read=0;
  const gl={
    QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,CURRENT_QUERY:3,
    getExtension:()=>({GPU_DISJOINT_EXT:4,TIME_ELAPSED_EXT:5}),isContextLost:()=>false,
    getParameter:()=>disjoint,getQuery:()=>false,createQuery:()=>({}),beginQuery(){},endQuery(){},
    getQueryParameter(_,p){if(p===1)return available;read++;return 7200000;},deleteQuery(){disposed++;},
  };
  let t=new GpuTimer(gl);
  for(let i=0;i<24;i++){t.begin();t.end();}
  t.begin();assert.equal(read,0);assert.equal(t.ms,null);
  available=true;t.begin();assert.equal(t.ms,7.2);assert.equal(disposed,1);
  disjoint=true;t.begin();assert.equal(t.ms,null);
});
