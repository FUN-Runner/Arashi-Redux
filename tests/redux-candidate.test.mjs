// SPDX-License-Identifier: GPL-2.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Game,emptyInput} from '../src/core/game.mjs';
import {TitleSequence} from '../src/shell/title.mjs';
import {ReduxCandidateDisplay,reduxCandidateStore,parseCandidatePreset,CANDIDATE_PREFIX} from '../src/app/redux-candidate.mjs';
import {MemoryStore} from '../src/app/storage.mjs';
import {STUDY_DEFAULTS,studyPlayerModel,studyEnemyModel,studyStep} from '../src/render/fx/redux-study.mjs';
import {M6A_SEQUENCES} from '../src/lab/m6a-scenes.mjs';
import {build} from '../tools/build.mjs';
import {createHash} from 'node:crypto';
const data=JSON.parse(readFileSync(new URL('../src/data/arashi-data.json',import.meta.url)));
test('candidate isolated storage cannot read, overwrite, or remove existing preview records',()=>{
 const base=new MemoryStore(),store=reduxCandidateStore(base);
 base.setItem('arashi-redux.records.v1','live');assert.equal(store.getItem('arashi-redux.records.v1'),null);
 store.setItem('arashi-redux.records.v1','review');assert.equal(base.getItem(CANDIDATE_PREFIX+'arashi-redux.records.v1'),'review');
 store.removeItem('arashi-redux.records.v1');assert.equal(base.getItem('arashi-redux.records.v1'),'live');
});
test('presets are versioned, default-complete, and reject invalid settings atomically',()=>{
 const good=parseCandidatePreset(JSON.stringify({version:1,look:'B',options:{playerDesign:'split',activity:70}}));
 assert.deepEqual(good.options,{...STUDY_DEFAULTS,playerDesign:'split'});assert.equal(good.look,'B');
 for(const invalid of [{version:2,look:'A',options:{}},{version:1,look:'D',options:{}},{version:1,look:'A',options:{activity:101}},{version:1,look:'A',options:{lane:'true'}},{version:1,look:'A',options:{playerDesign:'bad'}},{version:1,look:'A',options:{unexpected:0}}])assert.throws(()=>parseCandidatePreset(invalid));
});
test('candidate real shell step seam preserves all game states and return values',()=>{
 const a=new Game(data,{seed:108,startLevel:8}),b=new Game(data,{seed:108,startLevel:8}),d=new ReduxCandidateDisplay();
 for(let t=0;t<550;t++){
  const input={...emptyInput(),right:t%11<6,fire:t%3!==1,zap:t===180};
  a.step(input);assert.equal(d.track(b,()=>{b.step(input);return 'sentinel';}),'sentinel');
  assert.deepEqual(b.snapshot(),a.snapshot());assert.deepEqual(b.dl,a.dl);assert.deepEqual(b.events,a.events);assert.deepEqual(b.sounds,a.sounds);
  if(t%33===0)d.candidateLook=['A','B','C','classic','legacy'][Math.floor(t/33)%5];
 }
});
test('title/demo runs unchanged, tracks actual demo frame, and stops on normal inputs',()=>{
 const a=new TitleSequence(data,{rngSeed:41}),b=new TitleSequence(data,{rngSeed:41}),d=new ReduxCandidateDisplay();let demoSteps=0;
 for(let t=0;t<1100;t++){
  const before=b.demo,inp={};const ar=a.step(inp),br=d.track(b,()=>b.step(inp));assert.equal(ar,br);assert.deepEqual(b.dl,a.dl);assert.deepEqual(b.events,a.events);assert.deepEqual(b.sounds,a.sounds);
  if(b.demo&&b.demo===before){assert.equal(d.studyTrace.frame,b.demo.frameCounter);demoSteps++;}
 }
 assert(demoSteps>100);
});
test('player/plasma geometry, projected fly spikes, real strong zap and player debris',()=>{
 let player=0,plasma=0,zaps=0,death=0;
 for(const seq of Object.values(M6A_SEQUENCES)){
  const d=seq.make(data);
  for(let n=0;n<seq.steps;n++){
   const trace=studyStep(d);if(trace.zap)zaps++;
   death+=trace.births.filter(b=>b.player).length;
   for(const sp of trace.spikeLines)assert.deepEqual([...sp.base,...sp.tip,sp.color],d.game.dl.lines.slice(sp.start,sp.start+5));
   for(const a of trace.actors){
    if(a.kind==='Player'){
      const wing=studyPlayerModel(a,'wing'),split=studyPlayerModel(a,'split');
      if(wing&&split){assert.deepEqual(wing.center,split.center);assert.notDeepEqual(wing.parts,split.parts);assert(wing.parts.flatMap(p=>p.points).flat().every(Number.isFinite));player++;}
    }
    if(a.kind==='Plasma'){const dart=studyEnemyModel(a,d.game.grid,'dart'),orb=studyEnemyModel(a,d.game.grid,'orb');if(dart&&orb){assert.notDeepEqual(dart.parts,orb.parts);plasma++;}}
   }
  }
 }
 assert(player>100);assert(plasma>0);assert(zaps>0);assert(death>0);
 // The shipped transition has no spikes; exercise the existing flySpikes method separately.
 const g=new Game(data,{seed:108,startLevel:8});while(g.phase!=='play')g.step(emptyInput());g.hero.flydepth=4;g.spikers[0].top=60;g.dl.lines.length=0;
 const trace=studyStep({game:g,step:()=>g.flySpikes(4)});assert(trace.spikeLines.length>0);
 for(const sp of trace.spikeLines)assert.deepEqual([...sp.base,...sp.tip,sp.color],g.dl.lines.slice(sp.start,sp.start+5));
});
test('production pages stay byte-identical; both M6 generated pages match source',()=>{
 const expected={'dist/index.html':'fb74a041f116a164f597e1a2a442a731102ca8c9','dist/visual-lab.html':'a861164d9ab882b633500342164adeb875aa7956','dist/m6a-lab.html':'b14d91f5684b4c708ecf3564ddfb6e254eed1ab7'};
 for(const [name,sha] of Object.entries(expected)){
  const s=Buffer.from(build(name));assert.equal(createHash('sha1').update('blob '+s.length+'\0').update(s).digest('hex'),sha);
 }
 for(const name of ['dist/redux-study.html','dist/redux-candidate.html'])assert.equal(build(name),readFileSync(new URL('../'+name,import.meta.url),'utf8'));
});
