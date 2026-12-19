// SPDX-License-Identifier: GPL-2.0-only
// Review build only: the canonical shell and game use explicit build-time seams
// for display, observation and isolated storage. No simulation changes.
import { startApp } from './main.mjs';
import { Game } from '../core/game.mjs';
import { SETTINGS_KEY } from './storage.mjs';
import { Display } from '../render/display.mjs';
import { screenPalette } from '../render/scene.mjs';
import { ReduxStudyRenderer, STUDY_DEFAULTS, STUDY_LOOKS, studyInitialTrace, studyStep, drawStudyShell } from '../render/fx/redux-study.mjs';
import { STUDY_SECTIONS } from '../render/fx/redux-controls.mjs';

export const CANDIDATE_PREFIX='arashi-redux.m6-review.';
const CANDIDATE_PRESET_KEY=CANDIDATE_PREFIX+'visual-preset.v1';
export const CANDIDATE_DEFAULT='A';
// Review steering uses the screen-left/right convention at the bottom of a closed rim.
// Positive rawpos is clockwise (left along that rim), so the original defaults are backwards
// for browser arrow keys and horizontal mouse motion. Keep the original settings available.
export const CANDIDATE_DIRECTIONS={mouseMode:'left-clockwise',reverseKeys:true};
export function migrateCandidateDirections(settings,store){
  let stored=null;
  try{stored=JSON.parse(store.getItem(SETTINGS_KEY));}catch{/* unreadable storage: use corrected defaults */}
  if(stored?.candidateDirectionsVersion!==1){
    // Existing review data has no explicit direction-choice tracking. Correct the old default
    // once; keep directional/vertical mouse modes, custom bindings and all unrelated preferences.
    if(settings.mouseMode==='right-clockwise')settings.mouseMode=CANDIDATE_DIRECTIONS.mouseMode;
    settings.reverseKeys=CANDIDATE_DIRECTIONS.reverseKeys;
  }
  // Saved with the settings record, not a separate flag: later intentional choices survive reload.
  settings.candidateDirectionsVersion=1;
  return settings;
}
export function reduxCandidateStore(store){
  return {getItem:key=>store.getItem(CANDIDATE_PREFIX+key),setItem:(key,value)=>store.setItem(CANDIDATE_PREFIX+key,value),removeItem:key=>store.removeItem(CANDIDATE_PREFIX+key)};
}
export function parseCandidatePreset(input){
  const obj=typeof input==='string'?JSON.parse(input):input;
  if(!obj||obj.version!==1||!['classic','legacy',...Object.keys(STUDY_LOOKS)].includes(obj.look)||!obj.options||typeof obj.options!=='object'||Array.isArray(obj.options))throw Error('Expected a version 1 Redux review preset.');
  const options={...STUDY_DEFAULTS},specs=STUDY_SECTIONS.flatMap(([,items])=>items);
  for(const [key,value] of Object.entries(obj.options)){
    const spec=specs.find(s=>s[0]===key);if(!spec)throw Error('Unknown setting: '+key);
    const [,label,from,to]=spec;
    if(Array.isArray(from)?!from.some(([v])=>v===value):typeof from==='number'?typeof value!=='number'||!Number.isFinite(value)||value<from||value>to:typeof value!=='boolean')throw Error('Invalid '+label+'.');
    options[key]=value;
  }
  return {version:1,look:obj.look,options};
}
export class ReduxCandidateDisplay extends Display{
  constructor(args={}){
    super(args);this.candidateLook=CANDIDATE_DEFAULT;this.studyOptions={...STUDY_DEFAULTS};this.studyGame=null;this.studyRenderer=null;this.studyTrace=null;
  }
  get isNewLook(){return Object.hasOwn(STUDY_LOOKS,this.candidateLook);}
  ensureStudy(game){if(game!==this.studyGame){this.studyGame=game;this.studyTrace=studyInitialTrace(game);this.studyRenderer=new ReduxStudyRenderer('A');}}
  track(screen,takeStep){
    const game=screen instanceof Game?screen:screen?.demo instanceof Game?screen.demo:null;
    if(!game)return takeStep();
    this.ensureStudy(game);const frame=game.frameCounter;let result;
    const trace=studyStep({game,step:()=>{result=takeStep();}});
    if(game.frameCounter!==frame){this.studyTrace=trace;this.studyRenderer.observeStudy(game,trace);}
    return result;
  }
  draw(ctx,screen,details={}){
    const game=screen instanceof Game?screen:screen?.demo instanceof Game?screen.demo:null;
    if(!this.isNewLook || (!game&&this.studyOptions.shellDesign==='original')){
      const old=this.s;this.s={...old,look:this.candidateLook==='legacy'?'redux':'classic'};
      try{return super.draw(ctx,screen,details);}finally{this.s=old;}
    }
    const opts={...this.studyOptions,reduced:this.studyOptions.reduced||this.reducingFlashes||this.prefersReducedMotion};
    if(game){
      this.ensureStudy(game);this.studyRenderer.studyStyle=this.candidateLook;
      if(this.reducingFlashes){this.flash.setMode(this.flashMode);opts.displayPalette=this.flash.apply(screenPalette(game),game,details.advanced);}
      else this.flash.shown=null;
      this.studyRenderer.drawStudy(ctx,game,this.studyTrace,opts);
    }else drawStudyShell(ctx,screen,opts,this.candidateLook,details.overlay);
  }
}
export function startReduxCandidate(data,win,soundPack){
  startApp(data,win,soundPack);
  const doc=win.document,$=id=>doc.getElementById(id),app=win.__arashi,display=app.display;
  const field=$('redux-review-controls'),look=$('candidate-look'),status=$('candidate-status'),preset=$('candidate-preset'),tools=$('candidate-tweaks');
  const controls=new Map(),selection=$('look');
  let stored=null;
  try{const raw=win.localStorage.getItem(CANDIDATE_PRESET_KEY);if(raw)stored=parseCandidatePreset(raw);}catch{status.textContent='Previous review preset could not be read; using defaults.';}
  if(stored){display.candidateLook=stored.look;display.studyOptions=stored.options;}
  function repaint(){
    win.dispatchEvent(new win.Event('resize'));
    const sample=$('candidate-frame'),screen=app.screen;sample.hidden=!screen;
    if(screen&&tools.open&&display.isNewLook)display.draw(sample.getContext('2d'),screen,{overlay:screen.constructor.name==='TitleSequence'&&!screen.demo?app.brand.lines:null,advanced:false});
  }
  function persist(){try{win.localStorage.setItem(CANDIDATE_PRESET_KEY,JSON.stringify({version:1,look:display.candidateLook,options:display.studyOptions}));return true;}catch{status.textContent='Preset applies now but could not be saved.';return false;}}
  function sync(){
    look.value=display.candidateLook;
    for(const [key,{input,out}] of controls){const val=display.studyOptions[key];if(input.type==='checkbox')input.checked=val;else input.value=val;if(input.type==='range')out.textContent=val+'%';}
    for(const id of ['glow','thickness','particles','trails'])$(id).parentElement.hidden=display.candidateLook!=='legacy';
    $('background').parentElement.hidden=display.isNewLook;tools.hidden=!display.isNewLook;
    const wanted=display.candidateLook==='legacy'?'redux':'classic';
    if(selection.value!==wanted){selection.value=wanted;selection.dispatchEvent(new win.Event('change',{bubbles:true}));}
  }
  function changed(){sync();persist();repaint();}
  for(const [section,items] of STUDY_SECTIONS){
    const box=doc.createElement('fieldset'),legend=doc.createElement('legend');legend.textContent=section;box.append(legend);
    for(const [key,label,from,to] of items){
      const row=doc.createElement('label'),cap=doc.createElement('span');cap.textContent=label;let input;
      if(Array.isArray(from)){input=doc.createElement('select');for(const [value,name] of from){const opt=doc.createElement('option');opt.value=value;opt.textContent=name;input.append(opt);}}
      else{input=doc.createElement('input');input.type=typeof from==='number'?'range':'checkbox';if(input.type==='range'){input.min=from;input.max=to;}}
      input.id='candidate-'+key;const out=doc.createElement('output');
      if(input.type==='checkbox')row.append(input,cap);else row.append(cap,input,out);
      controls.set(key,{input,out});
      input.oninput=()=>{if(app.suspendBusy){sync();return;}display.studyOptions[key]=input.type==='checkbox'?input.checked:input.type==='range'?Number(input.value):input.value;changed();};box.append(row);
    }
    if(section.startsWith('Archived')){const details=doc.createElement('details'),summary=doc.createElement('summary');summary.textContent='Archived approved effects';details.append(summary,box);field.append(details);}
    else field.append(box);
  }
  look.onchange=()=>{if(app.suspendBusy){sync();return;}display.candidateLook=look.value;changed();};
  $('candidate-reset').onclick=()=>{if(app.suspendBusy)return;display.studyOptions={...STUDY_DEFAULTS};changed();};
  for(const b of doc.querySelectorAll('[data-candidate-preset]'))b.onclick=()=>{if(app.suspendBusy)return;const vals={subtle:[30,85,65,8],balanced:[70,100,100,25],intense:[95,125,135,50]}[b.dataset.candidatePreset];['energy','lines','surfaces','halo'].forEach((k,i)=>display.studyOptions[k]=vals[i]);changed();};
  $('candidate-export').onclick=()=>{if(app.suspendBusy)return;preset.value=JSON.stringify({version:1,look:display.candidateLook,options:display.studyOptions},null,2);preset.focus();preset.select();status.textContent='Preset generated. Copy the JSON or save it wherever you keep your notes.';};
  $('candidate-import').onclick=()=>{if(app.suspendBusy)return;try{const v=parseCandidatePreset(preset.value);display.candidateLook=v.look;display.studyOptions=v.options;status.textContent='Preset imported.';changed();}catch(e){status.textContent=e.message;}};
  $('preset-original').addEventListener('click',()=>{if(!app.suspendBusy){display.candidateLook='classic';changed();}});
  $('preset-default').addEventListener('click',()=>{if(!app.suspendBusy){display.candidateLook=CANDIDATE_DEFAULT;display.studyOptions={...STUDY_DEFAULTS};changed();}});
  tools.addEventListener('toggle',()=>{if(tools.open&&!app.suspendBusy)repaint();});
  if(win.MutationObserver)new win.MutationObserver(()=>{if(!$('overlay').hidden&&tools.open&&!app.suspendBusy)repaint();}).observe($('overlay'),{attributes:true,attributeFilter:['hidden']});
  selection.parentElement.hidden=true;
  sync();repaint();
}
