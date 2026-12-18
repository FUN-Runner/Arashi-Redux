// SPDX-License-Identifier: GPL-2.0-only
import { M6A_SEQUENCES } from './m6a-scenes.mjs';
import { Display } from '../render/display.mjs';
import { studyStep, studyInitialTrace, ReduxStudyRenderer, STUDY_DEFAULTS, STUDY_LOOKS } from '../render/fx/redux-study.mjs';

export class ReduxStudySession {
  constructor(data,name) { this.data=data;this.name=name;this.reset(); }
  reset() {
    this.driver=M6A_SEQUENCES[this.name].make(this.data);this.stepNumber=0;
    this.trace=studyInitialTrace(this.driver.game);
    this.renderers=Object.fromEntries(Object.keys(STUDY_LOOKS).map(k=>[k,new ReduxStudyRenderer(k)]));
    this.reference=new Display();this.reference.configure({look:'classic',background:'dynamic'});
  }
  get game(){return this.driver.game;}
  get max(){return M6A_SEQUENCES[this.name].steps;}
  advance(){
    if(this.stepNumber>=this.max)return;
    this.trace=studyStep(this.driver);this.stepNumber++;
    for(const renderer of Object.values(this.renderers))renderer.observeStudy(this.game,this.trace);
  }
  seek(n){n=Math.min(this.max,Math.max(0,Math.round(n)));if(n<this.stepNumber)this.reset();while(this.stepNumber<n)this.advance();}
  draw(key,ctx,options){if(key==='classic'){this.reference.configure({look:'classic',background:'dynamic',reduceFlashing:options.reduced?'strict':'off'});this.reference.draw(ctx,this.game);return;}this.renderers[key].drawStudy(ctx,this.game,this.trace,options);}
}
const STUDY_SECTIONS=[
  ['Intensity',[
    ['energy','Effect intensity',0,150],['lines','Line weight',70,170],['surfaces','Surface strength',0,160],['halo','Tight halo',0,100],
  ]],
  ['Surfaces',[
    ['palette','Field colours',[['spectrum','Spectral palette'],['original','Original-led palette']]],
    ['surfaceMode','Surface behaviour',[['static','Static'],['flowing','Flowing colour'],['reactive','Gameplay reactive']]],
    ['activity','Surface activity',0,100],['lane','Reactive lane lighting'],['object','Shaded object interiors'],['details','Secondary geometry'],
    ['motion','Decorative motion'],['depthWeight','Depth-tapered lines'],['rimAlerts','Near-rim danger markers'],['enemyAnim','Animated enemy interiors'],
    ['hitFeedback','Contact edge highlight'],['evolve','Evolving field colours'],
  ]],
  ['Enemy treatments',[
    ['enemyDesign','Enemy silhouettes',[['redux','New Redux chassis'],['original','Original silhouettes']]],
    ['enemyStyle','Enemy materials',[['original','Original palette'],['class','Class-specific accents'],['faceted','Faceted armour'],['vertices','Illuminated vertices']]],['enemyAccent','Accent strength',0,100],
  ]],
  ['Fragment study',[
    ['particleDepth','Debris response',[['screen','Screen-space'],['depth','Depth-scaled motion']]],['particleSpeed','Fragment speed',25,175],['particleLife','Fragment life',25,175],
    ['particleSize','Fragment size',25,175],['particleSpin','Fragment spin',0,175],
  ]],
  ['Transitions',[
    ['transitionStars','Transition stars',[['streaks','Spectral streaks'],['points','Luminous points']]],['starStreak','Travel streak length',0,100],
  ]],
  ['Background & HUD',[
    ['background','Background',[['black','Black'],['depth','Subtle depth'],['stars','Sparse stars']]],['backgroundStrength','Background strength',0,100],
    ['hud','HUD strokes',[['original','Original'],['bright','Crisp bold']]],['scoreFeedback','Score feedback',[['off','Off'],['on','Score indicator']]],['reduced','Reduced motion / no added flashes'],
  ]],
  ['Archived approved effects',[
    ['shot','Player fire',[['original','Original spots'],['streak','Tapered streak'],['short','Short tracer']]],
    ['debris','Destruction',[['off','Original only'],['spray','Fine vector spray'],['coarse','Coarse fragments']]],
    ['trails','Ship trails',[['off','Off'],['subtle','Subtle (default)'],['long','Extended (muted)']]],
  ]],
];
export function startReduxStudy(data,win){
  const doc=win.document,$=id=>doc.getElementById(id),params=new URLSearchParams(win.location.search);
  let name=Object.hasOwn(M6A_SEQUENCES,params.get('seq'))?params.get('seq'):'d130-capture',session=new ReduxStudySession(data,name);
  const options={...STUDY_DEFAULTS}, controls=new Map();
  for(const [section,items] of STUDY_SECTIONS) {
    const box=doc.createElement(section.startsWith('Archived')?'details':'section');
    const h=doc.createElement(section.startsWith('Archived')?'summary':'h2');h.textContent=section;box.append(h);
    for(const [key,label,from,to] of items){
      const row=doc.createElement('label'),caption=doc.createElement('span');caption.textContent=label;
      let input;
      if(Array.isArray(from)){
        input=doc.createElement('select');
        for(const [value,text] of from){const el=doc.createElement('option');el.value=value;el.textContent=text;input.append(el);}
      }else{
        input=doc.createElement('input');
        if(typeof from==='number'){input.type='range';input.min=from;input.max=to;row.classList.add('range');}
        else{input.type='checkbox';row.classList.add('check');}
      }
      const out=doc.createElement('output');
      if(input.type==='checkbox'){row.append(input,caption);input.checked=options[key];}
      else{row.append(caption,out,input);input.value=options[key];}
      function sync(){if(input.type==='checkbox')input.checked=options[key];else input.value=options[key];if(input.type==='range')out.textContent=options[key]+'%';}
      input.id='study-'+key;controls.set(key,{input,sync});sync();
      input.addEventListener('input',()=>{options[key]=input.type==='checkbox'?input.checked:input.type==='range'?Number(input.value):input.value;sync();paint();});
      box.append(row);
    }
    $('controls').append(box);
  }
  if(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches){options.reduced=true;controls.get('reduced').sync();}
  for(const [k,seq] of Object.entries(M6A_SEQUENCES)){const el=doc.createElement('option');el.value=k;el.textContent=seq.label;$('scene').append(el);}
  $('scene').value=name;
  const panels=new Map();
  for(const [key,label] of Object.entries({classic:'Classic · approved reference',old:'Original silhouettes',...STUDY_LOOKS})){
    const article=doc.createElement('article'), header=doc.createElement('h2'), canvas=doc.createElement('canvas');header.textContent=key==='classic'||key==='old'?label:key+' · '+label;
    canvas.width=960;canvas.height=720;canvas.setAttribute('aria-label',header.textContent);article.dataset.look=key;article.append(header,canvas);$('views').append(article);panels.set(key,{article,header,ctx:canvas.getContext('2d')});
  }
  let playing=false,speed=1,prior=0,acc=0;
  function paint(){
    const mode=$('view').value;
    const pair=$('pair').value;
    for(const [key,p] of panels){
      const normal=key!=='old';
      p.article.hidden=!(mode==='all'&&normal||mode==='compare'&&normal&&key!=='classic'||mode===key||mode==='pair'&&['classic',pair].includes(key)||mode==='enemyPair'&&['old',pair].includes(key));
      if(!p.article.hidden){
        if(key==='old'){p.header.textContent=pair+' · Original silhouettes';session.draw(pair,p.ctx,{...options,enemyDesign:'original'});}
        else {if(key!=='classic')p.header.textContent=key+' · '+STUDY_LOOKS[key]+(mode==='enemyPair'?' · New silhouettes':'');session.draw(key,p.ctx,mode==='enemyPair'?{...options,enemyDesign:'redux'}:options);}
      }
    }
    $('views').classList.toggle('single',!['all','compare','pair','enemyPair'].includes(mode));$('views').classList.toggle('triple',mode==='compare');$('pair').hidden=!['pair','enemyPair'].includes(mode);
    $('timeline').max=session.max;$('timeline').value=session.stepNumber;
    $('time').textContent=(session.stepNumber/20.05).toFixed(2)+' s / '+(session.max/20.05).toFixed(2)+' s';
    $('source').textContent=M6A_SEQUENCES[name].source;
    const counts={};for(const a of session.trace.actors)counts[a.kind]=(counts[a.kind]||0)+1;
    $('actors').textContent=Object.entries(counts).map(([k,n])=>k+' '+n).join(' · ')||'No tagged draws on this frame';
    $('state').textContent='Level '+session.game.level.lvNumber+' · Score '+session.game.hero.score+' · '+session.game.phase+' · '+session.trace.births.length+' impact/crack births';
  }
  function setPlaying(v){playing=v;$('play').textContent=v?'Pause':'Play';$('play').setAttribute('aria-pressed',String(v));prior=0;acc=0;}
  function seek(n){setPlaying(false);session.seek(n);paint();}
  $('enemy').onchange=()=>{
    const kind=$('enemy').value;if(!kind)return;
    let best=null;
    // Select a real, large on-screen example using emitted vectors, never spawn an actor.
    for(const key of Object.keys(M6A_SEQUENCES)){
      const probe=M6A_SEQUENCES[key].make(data);
      for(let i=1;i<=M6A_SEQUENCES[key].steps;i++){
        const trace=studyStep(probe);
        for(const a of trace.actors.filter(a=>a.kind===kind)){
          let score=0;
          for(let j=0;j<a.lines.length;j+=5)score+=Math.hypot(a.lines[j+2]-a.lines[j],a.lines[j+3]-a.lines[j+1]);
          if(!a.lines.length&&a.spotEnd>a.spot)score=a.spotEnd-a.spot;
          if(!best||score>best.score)best={key,i,score};
        }
      }
    }
    if(best){name=best.key;$('scene').value=name;session=new ReduxStudySession(data,name);seek(best.i);}
    $('enemy').value='';
  };
  $('scene').onchange=()=>{name=$('scene').value;session=new ReduxStudySession(data,name);seek(1);};
  $('play').onclick=()=>{if(!playing&&session.stepNumber===session.max)session.seek(1);setPlaying(!playing);paint();};
  $('back').onclick=()=>seek(session.stepNumber-1);$('next').onclick=()=>seek(session.stepNumber+1);
  $('timeline').oninput=()=>seek(Number($('timeline').value));$('view').onchange=paint;$('pair').onchange=paint;
  $('speed').onchange=()=>{speed=Number($('speed').value);};
  for(const btn of doc.querySelectorAll('[data-preset]'))btn.onclick=()=>{
    const preset={subtle:[30,85,65,8],balanced:[70,100,100,25],intense:[95,125,135,50]}[btn.dataset.preset];
    ['energy','lines','surfaces','halo'].forEach((k,i)=>{options[k]=preset[i];controls.get(k).sync();});paint();
  };
  $('reset').onclick=()=>{Object.assign(options,STUDY_DEFAULTS);for(const c of controls.values())c.sync();paint();};
  $('link').onclick=()=>{const url=new URL(win.location.href);url.searchParams.set('seq',name);url.searchParams.set('step',session.stepNumber);$('address').value=url.href;$('address').hidden=false;$('address').select();};
  function loop(now){
    if(playing){if(prior)acc+=Math.min(now-prior,175)*speed;prior=now;let drew=false;while(acc>=1000/20.05){acc-=1000/20.05;session.advance();drew=true;if(session.stepNumber>=session.max){setPlaying(false);break;}}if(drew)paint();}
    win.requestAnimationFrame(loop);
  }
  const initial=params.has('step')?Number(params.get('step')):name==='d130-capture'?40:1;
  seek(Number.isFinite(initial)?initial:1);win.requestAnimationFrame(loop);
}
