// SPDX-License-Identifier: GPL-2.0-only
// Review-only material and debris study. The replay driver owns every game rule.
// Instrument the existing drawing boundary only during a step; no production hooks.
import { DEPTH, STARTDEPTH, ZOOMDEPTH } from '../../core/grid.mjs';
import { COLOR_BG1, COLOR_BG2 } from '../../core/game.mjs';
import { collectScene, screenPalette, viewport, css } from '../scene.mjs';
import { VectorFieldRenderer } from './vectorfield.mjs';
import { fxRandom, fxRgb, fxCss, fxHot, fxClamp, fxFieldPoint, fxLocate } from './fxcore.mjs';

export const STUDY_LOOKS = {
  A: 'Spectral vector', B: 'Holographic glass', C: 'Electric rails',
};
export const STUDY_DEFAULTS = Object.freeze({
  energy: 95, lines: 125, surfaces: 135, halo: 50, activity: 70,
  palette: 'spectrum', surfaceMode: 'reactive', lane: true, object: true, details: true, motion: true,
  depthWeight: true, rimAlerts: true, enemyAnim: true, hitFeedback: true, evolve: true,
  shot: 'streak', debris: 'spray', trails: 'subtle', enemyDesign: 'redux', enemyStyle: 'class', enemyAccent: 70,
  particleDepth: 'screen', particleSpeed: 100, particleLife: 100, particleSize: 100, particleSpin: 100,
  playerDesign:'wing', projectileDesign:'dart', spikeDesign:'needle', zapDesign:'cascade', deathDesign:'shards', shellDesign:'material',
  background: 'black', backgroundStrength: 45, transitionStars: 'streaks', starStreak: 65, hud: 'original', scoreFeedback: 'off', reduced: false,
});
const STUDY_METHODS = {
  drawFlipper: 'Flipper', drawTanker: 'Tanker', drawSpiker: 'Spiker',
  drawFuseBall: 'Fuseball', drawPulsar: 'Pulsar', drawPlasma: 'Plasma',
  drawPlayer: 'Player', drawShot: 'Shot',
};

// Capture exact method, arguments, and emitted line/spot ranges. Ignore nested
// drawing in debris update: a Pulsar-shaped crack is not a live Pulsar.
export function studyStep(driver) {
  const g = driver.game, actors = [], births = [], restored = [], breaks = [], fields = [], starfields = [], spikeLines = [];
  let depth = 0, debris = 0, playerBreak = 0;
  function wrap(name, fn) {
    const original = g[name], own = Object.hasOwn(g, name);
    if (typeof original !== 'function') return;
    restored.push(() => { if (own) g[name] = original; else delete g[name]; });
    g[name] = function (...args) { return fn.call(this, original, args); };
  }
  for (const [method, kind] of Object.entries(STUDY_METHODS)) wrap(method, function (orig, args) {
    const top = depth++ === 0 && !debris, start = this.dl.lines.length, spot = this.dl.spots.length;
    try { return orig.apply(this, args); }
    finally {
      depth--;
      if (top) actors.push({ kind, args: args.slice(), start, end: this.dl.lines.length,
        spot, spotEnd: this.dl.spots.length, lines: this.dl.lines.slice(start) });
    }
  });
  // Observe the geometry while it is drawn, before the step moves the distance
  // or swaps the level/grid at the end of a fly-through. Never classify by colour.
  for(const method of ['fieldRide','flyGrid'])wrap(method,function(orig,args){
    const start=this.dl.lines.length, grid=this.grid, n=grid.numsegs, wraps=!!grid.wraps;
    const fly=method==='flyGrid',farDepth=fly?DEPTH-this.hero.flydepth:this.fieldDistance+DEPTH;
    const nearDepth=fly?Math.max(ZOOMDEPTH,Math.trunc((farDepth-DEPTH)/3)):this.fieldDistance;
    const fieldRGB=fxRgb(screenPalette(this)[fly?this.flyField:COLOR_BG2]), heroRGB=this.level.shColor?fxRgb(screenPalette(this)[this.level.shColor[0]]):fieldRGB;
    const lane=fly?this.hero.lane:-1;
    const r=orig.apply(this,args);
    const end=this.dl.lines.length,lines=this.dl.lines.slice(start,end);
    const borderCount=fly?n+(wraps?0:1):n+1;
    if(lines.length===5*(borderCount+2*n+(fly&&!wraps?2:0))){
      const borders=[];
      for(let i=0;i<borderCount;i++){
        const j=fly?borderCount-1-i:i,k=j*5;
        borders.push({near:lines.slice(k,k+2),far:lines.slice(k+2,k+4),color:lines[k+4]});
      }
      if(fly&&wraps)borders.push(borders[0]);
      fields.push({method,start,end,lines,n,wraps,borders,nearDepth,farDepth,fieldRGB,heroRGB,lane});
    }
    return r;
  });
  wrap('rideStars',function(orig,args){
    const start=this.dl.spots.length,r=orig.apply(this,args),end=this.dl.spots.length;
    const center=[(this.grid.frame.right>>1)+this.starTwist[0],(this.grid.frame.bottom>>1)+this.starTwist[1]];
    starfields.push({start,end,center,spots:this.dl.spots.slice(start,end)});
    return r;
  });
  for(const method of ['nukePlayer','crackPlayer'])wrap(method,function(orig,args){
    playerBreak++;try{return orig.apply(this,args);}finally{playerBreak--;}
  });
  wrap('flySpikes',function(orig,args){
    const start=this.dl.lines.length,r=orig.apply(this,args),end=this.dl.lines.length;
    for(let j=start;j<end;j+=5)if(this.dl.lines[j+4]===args[0]&&this.spikers.some((sp,i)=>{if(i>=this.grid.numsegs)return false;const lo=DEPTH-this.hero.flydepth,hi=Math.max(ZOOMDEPTH+1,sp.top-this.hero.flydepth);return hi<lo&&this.dl.lines[j]===this.grid.xc[i][lo]&&this.dl.lines[j+1]===this.grid.yc[i][lo]&&this.dl.lines[j+2]===this.grid.xc[i][hi]&&this.dl.lines[j+3]===this.grid.yc[i][hi];}))spikeLines.push({start:j,tip:this.dl.lines.slice(j+2,j+4),base:this.dl.lines.slice(j,j+2),color:args[0]});
    return r;
  });
  wrap('updateCracks', function (orig, args) {
    debris++; try { return orig.apply(this, args); } finally { debris--; }
  });
  wrap('blowUpLine', function (orig, args) {
    const start = [this.va.x, this.va.y, args[0], args[1]], before = this.cracks.length;
    const r = orig.apply(this, args);
    if (this.cracks.length > before) breaks.push({ line: start, crack: { ...this.cracks.at(-1) } });
    return r;
  });
  wrap('addCrack', function (orig, args) {
    const n = this.cracks.length, r = orig.apply(this, args);
    if (this.cracks.length > n) births.push({ kind: 'crack', ...this.cracks.at(-1), player:!!playerBreak });
    return r;
  });
  wrap('vaExplosion', function (orig, args) {
    const n = this.explosions.length, r = orig.apply(this, args);
    if (this.explosions.length > n) births.push({ kind: 'impact', ...this.explosions.at(-1), player:!!playerBreak });
    return r;
  });
  try { driver.step(); } finally { for (const restore of restored.reverse()) restore(); }
  return { actors, births, breaks, fields, starfields, spikeLines, zap:g.events.includes('ZZSuperZap'), frame: g.frameCounter };
}

// M6A's only initial window in intro is an already rendered starfield. All its
// spots are travel stars. Subsequent frames use the exact traced method ranges.
export function studyInitialTrace(g){
  const trace={actors:[],births:[],breaks:[],fields:[],starfields:[],spikeLines:[],zap:false,frame:g.frameCounter};
  if(g.phase==='intro'&&g.dl.lines.length===0&&g.dl.spots.length){
    trace.starfields.push({start:0,end:g.dl.spots.length,center:[(g.grid.frame.right>>1)+g.starTwist[0],(g.grid.frame.bottom>>1)+g.starTwist[1]],spots:g.dl.spots.slice()});
  }
  return trace;
}

// Project a fractional distance along a real emitted border, with the same
// perspective progression as the tube. Its endpoints are preserved exactly.
export function studyTransitionPoint(field,i,fraction){
  const b=field.borders[i],z0=STARTDEPTH+field.nearDepth,z1=STARTDEPTH+field.farDepth;
  if(fraction<=0)return b.near.slice();if(fraction>=1)return b.far.slice();
  const z=z0+(z1-z0)*fraction;
  const t=z1===z0?fraction:fxClamp((1/z0-1/z)/(1/z0-1/z1),0,1);
  return [b.near[0]+(b.far[0]-b.near[0])*t,b.near[1]+(b.far[1]-b.near[1])*t];
}

function studyLine(ctx, a, b, color, width) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
  ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
}
function studyPoly(ctx, points) {
  ctx.beginPath(); ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.closePath();
}
// Only fill polygons closed by the actual line list. Never hallucinate an outline.
export function studyClosedPaths(lines) {
  const result = []; let path = [];
  const equal = (a,b) => a[0] === b[0] && a[1] === b[1];
  for (let i=0; i<lines.length; i+=5) {
    const a=[lines[i], lines[i+1]], b=[lines[i+2], lines[i+3]];
    if (!path.length || !equal(path.at(-1), a)) path=[a];
    path.push(b);
    if (path.length>=4 && equal(path[0],b)) { result.push(path); path=[]; }
  }
  return result;
}
const studyAccents = { Flipper: [255,81,172], Tanker: [255,187,77], Spiker: [72,255,156], Fuseball: [255,115,51], Pulsar: [189,126,255], Plasma: [78,230,255], Player: [116,255,240] };
function studyMix(a,b,t) { return a.map((v,i)=>v+(b[i]-v)*t); }

// New, authored visual chassis: abstract machinery, not different gameplay actors.
// Six clearly distinct silhouettes; coordinates are normalized to each observed draw's
// local envelope. Open strokes carry motion/charge cues without creating collision geometry.
export const STUDY_ENEMY_KINDS = ['Flipper','Tanker','Spiker','Fuseball','Pulsar','Plasma'];
export const STUDY_TRAIL_MODES = { subtle: {life:4,alpha:.055}, long:{life:8,alpha:.075} };
function studyModelParts(kind,charge,tankType,variant){
  const closed=(points)=>({points,closed:true}), open=(points)=>({points,closed:false});
  const polar=(r,a)=>[r*Math.cos(a),r*Math.sin(a)];
  switch(kind){
    case 'Player':return variant==='split' ? [
      closed([[-1,.2],[-.78,-.82],[-.11,-.38],[-.34,.91]]),
      closed([[1,.2],[.78,-.82],[.11,-.38],[.34,.91]]),
      closed([[-.18,-.40],[0,-1],[.18,-.40],[0,.32]])
    ] : [
      closed([[-1,.27],[-.64,-.18],[0,-1],[.64,-.18],[1,.27],[.62,.78],[0,.45],[-.62,.78]]),
      closed([[-.19,-.17],[0,-.66],[.19,-.17],[0,.39]]),
      open([[-.66,.15],[-.24,.46]]),open([[.66,.15],[.24,.46]])
    ];
    // Twin scissor blades: angular, opposing hooks connected by a small power cell.
    case 'Flipper':return [
      closed([[-1,-.08],[-.76,-.88],[-.12,-1],[-.32,-.28],[-.15,.08],[-.58,.28]]),
      closed([[1,.08],[.76,.88],[.12,1],[.32,.28],[.15,-.08],[.58,-.28]]),
      closed([[-.19,0],[0,-.30],[.19,0],[0,.30]]),
    ];
    // Broad armoured carrier with a rectangular central bay and subtype ports.
    case 'Tanker':return [
      closed([[-1,-.42],[-.70,-.90],[.70,-.90],[1,-.42],[1,.42],[.70,.90],[-.70,.90],[-1,.42]]),
      closed([[-.46,-.52],[.46,-.52],[.58,0],[.46,.52],[-.46,.52],[-.58,0]]),
      open([[-.87,-.22],[-.69,0],[-.87,.22]]),open([[.87,-.22],[.69,0],[.87,.22]]),
      open([[-.27,-.17],[.27,-.17]]),...(tankType>0?[open([[-.27,.17],[.27,.17]])]:[]),
      ...(tankType>1?[open([[0,-.36],[0,.36]])]:[]),
    ];
    // Rotating three-prong cutter. Actual spiker rotation controls its orientation.
    case 'Spiker':return [
      ...[0,1,2].map(k=>{const a=k*Math.PI*2/3;return closed([polar(.28,a-.48),polar(.95,a-.24),polar(.89,a+.31),polar(.45,a+.6),polar(.30,a+.32)]);}),
      closed([[0,-.39],[.34,-.2],[.34,.2],[0,.39],[-.34,.2],[-.34,-.2]]),
    ];
    // Jagged, asymmetric orbiting blades around an exposed unstable core.
    case 'Fuseball':return [
      closed([[-.94,-.22],[-.57,-.97],[-.15,-.69],[-.36,-.13],[-.16,.13]]),
      closed([[.07,-.72],[.89,-.57],[.96,-.02],[.40,-.22],[.17,.09]]),
      closed([[.85,.27],[.32,.99],[-.18,.89],[.08,.28],[.28,.11]]),
      closed([[-.23,.08],[-.04,-.27],[.24,.07],[.07,.33]]),
    ];
    // Two electrode jaws and an energised zigzag; the actual pulsar charge contracts
    // the footprint and changes the conducting bar. No artificial attack timing.
    case 'Pulsar':return [
      closed([[-1,-.52],[-.70,-1],[-.34,-.72],[-.46,-.17],[-.20,0],[-.46,.17],[-.34,.72],[-.70,1],[-1,.52]]),
      closed([[1,-.52],[.70,-1],[.34,-.72],[.46,-.17],[.20,0],[.46,.17],[.34,.72],[.70,1],[1,.52]]),
      open([[-.45,0],[-.23,-.09-.50*charge],[0,.12+.60*charge],[.23,-.09-.50*charge],[.45,0]]),
    ];
    // Dart with split fins, pointing along the existing projectile's lane.
    case 'Plasma':if(variant==='orb')return [
      closed([[-.8,0],[-.54,-.7],[0,-1],[.54,-.7],[.8,0],[.54,.7],[0,1],[-.54,.7]]),
      closed([[-.36,0],[0,-.43],[.36,0],[0,.43]])
    ];return [
      closed([[-1,0],[-.04,-.48],[.83,-.83],[.53,-.23],[1,0],[.53,.23],[.83,.83],[-.04,.48]]),
      closed([[-.28,0],[.22,-.25],[.55,0],[.22,.25]]),
    ];
    default:return [];
  }
}
// Bounds come from real display-list vertices, so depth, mirroring, flips and size
// stay registered to the actual actor. At distant, collapsed geometry use original
// vectors instead of inventing a displaced shape.
export function studyEnemyModel(actor,grid,variant='dart'){
  if(!STUDY_ENEMY_KINDS.includes(actor.kind))return null;
  return studyFittedModel(actor,grid,variant);
}
export function studyPlayerModel(actor,variant='wing'){
  return actor.kind==='Player'&&variant!=='original'?studyFittedModel(actor,null,variant):null;
}
function studyFittedModel(actor,grid,variant){
  if(actor.lines.length<5)return null;
  const args=actor.args, kind=actor.kind;
  let angle=0;
  if(['Flipper','Tanker','Pulsar','Player'].includes(kind))angle=Math.atan2(args[3],args[2]);
  else if(['Spiker','Fuseball'].includes(kind))angle=args[3]*Math.PI/60;
  else if(kind==='Plasma'&&grid){
    const [lane,dep]=args,d=Math.min(DEPTH,Math.max(0,dep)),next=Math.min(DEPTH,d+1),prev=Math.max(0,d-1);if(!grid.xc[lane])return null;
    angle=Math.atan2(grid.yc[lane][next]-grid.yc[lane][prev],grid.xc[lane][next]-grid.xc[lane][prev]);
  }
  if(!Number.isFinite(angle))return null;
  const cos=Math.cos(angle),sin=Math.sin(angle),points=[];
  for(let i=0;i<actor.lines.length;i+=5)for(const j of [0,2]){
    const x=actor.lines[i+j],y=actor.lines[i+j+1];
    if(!Number.isFinite(x)||!Number.isFinite(y))return null;
    points.push([x*cos+y*sin,-x*sin+y*cos]);
  }
  const u=points.map(p=>p[0]),v=points.map(p=>p[1]),loU=Math.min(...u),hiU=Math.max(...u),loV=Math.min(...v),hiV=Math.max(...v);
  const cx=(loU+hiU)/2,cy=(loV+hiV)/2,w=(hiU-loU)/2,h=(hiV-loV)/2;
  if(Math.max(w,h)<2)return null;
  const rx=Math.max(w,h*.12,.55),ry=Math.max(h,w*.12,.55);
  const convert=p=>{const x=cx+p[0]*rx,y=cy+p[1]*ry;return [x*cos-y*sin,x*sin+y*cos];};
  const charge=kind==='Pulsar'?fxClamp(args[4]/30,0,1):0;
  return {kind,charge,colors:[...new Set(actor.lines.filter((_,i)=>i%5===4))],center:convert([0,0]),extent:[rx,ry],parts:studyModelParts(kind,charge,args[4],variant).map(p=>({...p,points:p.points.map(convert)}))};
}
function studyDrawModel(ctx,model,baseAccent,o,style,lw,px,energy,material,halo,animated,t,rgb){
  const charge=model.charge,center=model.center;
  for(const [partIndex,part] of model.parts.entries()){
    // Fuseballs retain their multicoloured sectors rather than inheriting only the
    // first vector colour; the redesigned shards still use the live palette.
    const originalPart=model.kind==='Fuseball'?rgb[model.colors[partIndex%model.colors.length]]:null;
    const accent=originalPart?studyMix(originalPart,baseAccent,o.enemyStyle==='original'?0:.17):baseAccent,hot=fxHot(accent,.50);
    if(part.closed){
      studyPoly(ctx,part.points);
      if(o.object){
        const span=Math.max(...model.extent,1),grad=ctx.createLinearGradient(center[0]-span,center[1]-span,center[0]+span,center[1]+span);
        grad.addColorStop(0,fxCss(fxHot(accent,.22),Math.min(.82,(style==='B'?.45:.31)*material)));grad.addColorStop(.55,fxCss(accent,.22*material));grad.addColorStop(1,fxCss(accent,.07*material));
        ctx.fillStyle=grad;ctx.fill();
      }
      if(o.enemyAnim&&animated&&model.kind==='Pulsar'&&charge>.15){ctx.save();ctx.clip();const y=center[1]+model.extent[1]*Math.sin(t*3);studyLine(ctx,[center[0]-model.extent[0],y],[center[0]+model.extent[0],y],fxCss(hot,.20+charge*.25),Math.max(px,lw*.75));ctx.restore();}
      if(o.details&&o.enemyStyle==='faceted'){ctx.save();ctx.clip();for(const p of part.points)studyLine(ctx,center,p,fxCss(hot,.35),px);ctx.restore();}
    }else{ctx.beginPath();ctx.moveTo(...part.points[0]);for(const p of part.points.slice(1))ctx.lineTo(...p);}
    // Clip-and-detail drawing can replace the current Canvas path; restore the model path.
    if(part.closed)studyPoly(ctx,part.points);else{ctx.beginPath();ctx.moveTo(...part.points[0]);for(const p of part.points.slice(1))ctx.lineTo(...p);}
    if(halo&&energy){ctx.strokeStyle=fxCss(accent,.22*halo*energy);ctx.lineWidth=lw+3;ctx.stroke();}
    ctx.strokeStyle=fxCss(accent,1);ctx.lineWidth=lw*1.15;ctx.stroke();
    ctx.strokeStyle=fxCss(hot,1);ctx.lineWidth=Math.max(px,lw*.64);ctx.stroke();
    if(o.enemyStyle==='vertices')for(const p of part.points){ctx.fillStyle=fxCss(hot,.85);ctx.fillRect(p[0]-.7,p[1]-.7,1.4,1.4);}
  }
}


function studySpike(ctx,tip,base,color,lw,px,variant){
  const dx=base[0]-tip[0],dy=base[1]-tip[1],len=Math.hypot(dx,dy);
  if(len<1)return;
  const w=Math.min(2.6,len*.08),nx=-dy/len*w,ny=dx/len*w,c=fxHot(color,.35),shoulder=[tip[0]+dx*.34,tip[1]+dy*.34];
  studyLine(ctx,tip,base,'#000',lw+3);
  if(variant==='needle'){
    studyPoly(ctx,[tip,[shoulder[0]+nx,shoulder[1]+ny],base,[shoulder[0]-nx,shoulder[1]-ny]]);
    const g=ctx.createLinearGradient(...tip,...base);g.addColorStop(0,fxCss(c,.9));g.addColorStop(.35,fxCss(color,.7));g.addColorStop(1,fxCss(color,.12));ctx.fillStyle=g;ctx.fill();
  }
  studyLine(ctx,tip,base,fxCss(c,.94),Math.max(px,lw*.8));
  ctx.fillStyle=fxCss(fxHot(color,.65));ctx.fillRect(tip[0]-1,tip[1]-1,2,2);
}

// Only emitted marks receive the selected material; never a full-screen flash.
export function drawStudyShell(ctx,screen,o,style,overlay=null){
  const scene=collectScene(screen,overlay),v=viewport(ctx.canvas.width,ctx.canvas.height,scene.frame),palette=screenPalette(screen).map(fxRgb);
  const near=style==='A'?[46,221,252]:style==='B'?[79,124,255]:[255,75,203],far=style==='C'?[125,70,255]:[143,76,250];
  const lw=Math.max(1/v.scale,o.lines/100),energy=o.energy/100;
  ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#000';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
  ctx.save();ctx.beginPath();ctx.rect(v.ox,v.oy,v.w*v.scale,v.h*v.scale);ctx.clip();ctx.setTransform(v.scale,0,0,v.scale,v.ox,v.oy);ctx.lineCap='round';ctx.lineJoin='round';
  if(o.background!=='black'){const g=ctx.createRadialGradient(v.w/2,v.h/2,0,v.w/2,v.h/2,Math.max(v.w,v.h)*.74);g.addColorStop(0,fxCss(far,.08*o.backgroundStrength/100));g.addColorStop(1,'#000');ctx.fillStyle=g;ctx.fillRect(0,0,v.w,v.h);}
  const draw=(map,staticLayer=false)=>{for(const [i,lines] of map){
    const grad=ctx.createLinearGradient(0,0,v.w,v.h);grad.addColorStop(0,fxCss(studyMix(near,fxHot(palette[i],.4),.45)));grad.addColorStop(1,fxCss(studyMix(far,fxHot(palette[i],.35),.4)));
    for(let j=0;j<lines.length;j+=4){const a=lines.slice(j,j+2),b=lines.slice(j+2,j+4);
      if(staticLayer){studyLine(ctx,a,b,fxCss(fxHot(palette[i],.32)),Math.max(1/v.scale,lw*.8));continue;}
      if(o.halo&&!o.reduced)studyLine(ctx,a,b,fxCss(near,.13*energy*o.halo/100),lw+4);
      studyLine(ctx,a,b,grad,lw*1.65);studyLine(ctx,a,b,fxCss(fxHot(studyMix(near,palette[i],.5),.57)),Math.max(1/v.scale,lw*.7));
    }
  }};
  draw(scene.staticLines,true);draw(scene.lines);draw(scene.extra);
  for(const list of [scene.spots,scene.pixels])for(let i=0;i<list.length;i+=3){ctx.fillStyle=fxCss(fxHot(palette[list[i+2]],.48));ctx.fillRect(list[i]-.75,list[i+1]-.75,1.5,1.5);}
  ctx.restore();
}

export class ReduxStudyRenderer extends VectorFieldRenderer {
  constructor(style) {
    super({treatment:'A'}); this.studyStyle=style; this.particles=[]; this.trail=[]; this.recent=[]; this.lastScore=null;this.lastZaps=null;this.zapAge=99;
  }
  observeStudy(g, trace) {
    this.particles=this.particles.filter(p=>++p.age<50);
    this.trail=this.trail.filter(p=>++p.age<STUDY_TRAIL_MODES.long.life);
    this.recent=this.recent.filter(p=>++p.age<16);
    this.playerPoint=null;
    for (const a of trace.actors) if (a.kind==='Player' && a.lines.length) {
      const point=[a.args[0]+a.args[2]/2,a.args[1]+a.args[3]/2];this.playerPoint=point;
      const last=this.trail.at(-1);
      if(!last||Math.hypot(point[0]-last.point[0],point[1]-last.point[1])>=4)this.trail.push({age:0,point,lines:a.lines.slice()});
    }
    const palette=screenPalette(g), rand=fxRandom((trace.frame*2654435761)>>>0);
    for (const birth of trace.births) {
      const rgb=fxRgb(palette[birth.color]); const loc=g.grid?fxLocate(g.grid,birth.x,birth.y):{lane:0,d:0};
      this.recent.push({age:0,...loc,x:birth.x,y:birth.y,rgb});
      const source=trace.breaks.find(b=>b.crack.x===birth.x && b.crack.y===birth.y && b.crack.rotation===birth.rotation);
      const count=birth.kind==='crack'?12:8;
      for(let i=0;i<count+(birth.player?12:0);i++) {
        const r=rand(), angle=source?Math.atan2(source.line[3]-source.line[1],source.line[2]-source.line[0]):rand()*Math.PI*2;
        const pos=source?rand():.5;
        const x=source?source.line[0]+(source.line[2]-source.line[0])*pos:birth.x;
        const y=source?source.line[1]+(source.line[3]-source.line[1])*pos:birth.y;
        const kick=rand()*Math.PI*2, speed=.7+rand()*3.3+(birth.player&&i>=count?1.8:0);
        this.particles.push({age:0,x,y,vx:(birth.xv||0)*.35+Math.cos(kick)*speed,vy:(birth.yv||0)*.35+Math.sin(kick)*speed,
          angle:angle+(rand()-.5)*.8,spin:(rand()-.5)*.8,len:1.5+rand()*5+(birth.player&&i>=count?3:0),life:9+rand()*15,rgb,depth:loc.d,screenRand:r,playerExtra:!!birth.player&&i>=count});
      }
    }
    if(this.particles.length>1600)this.particles.splice(0,this.particles.length-1600);
    this.zapAge++;if(trace.zap)this.zapAge=0;this.lastZaps=g.level.plSuperZaps;
    this.scoreDelta=this.lastScore===null?0:g.hero.score-this.lastScore;
    this.lastScore=g.hero.score;
    if(this.scoreDelta>0)this.scoreTick=trace.frame;
  }
  drawStudy(ctx,g,trace,o) {
    const style=this.studyStyle, s=collectScene(g), v=viewport(ctx.canvas.width,ctx.canvas.height,s.frame);
    const palette=o.displayPalette||screenPalette(g), colors=palette.map(css), rgb=palette.map(fxRgb);
    const px=1/v.scale, t=g.frameCounter/20, energy=o.energy/100, activity=o.activity/100, material=o.surfaces/100;
    const halo=o.halo/100, lw=Math.max(px,o.lines/100), animated=o.motion&&!o.reduced;
    ctx.setTransform(1,0,0,1,0,0); ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    ctx.fillStyle='#000';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
    ctx.save(); ctx.beginPath();ctx.rect(v.ox,v.oy,v.w*v.scale,v.h*v.scale);ctx.clip();
    ctx.setTransform(v.scale,0,0,v.scale,v.ox,v.oy);ctx.lineCap='round';ctx.lineJoin='round';
    const parts=this.split(g,s), grid=g.grid;
    const field=rgb[COLOR_BG2]||[80,180,255], cool=style==='A'?[71,231,255]:style==='B'?[64,171,255]:[255,62,155];
    const spectrum=o.palette==='spectrum';
    const baseNear=style==='A'?[44,211,255]:style==='B'?[39,116,255]:[255,68,205];
    const baseFar=style==='A'?[158,61,255]:style==='B'?[129,51,242]:[96,50,245];
    const mix=spectrum?baseNear:studyMix(field,cool,.38), evolving=animated&&o.evolve?.11*(1+Math.sin(t*.8)):0;
    const near=studyMix(mix,[78,255,224],evolving), far=spectrum?baseFar:studyMix(mix,[131,61,255],.58);
    const live=trace.actors.filter(a=>a.kind==='Shot');
    const bg=o.backgroundStrength/100;
    if(o.background!=='black' && grid) {
      const c=[grid.xcen+grid.outline.xoff,grid.ycen+grid.outline.yoff];
      const grad=ctx.createRadialGradient(c[0],c[1],0,c[0],c[1],340);
      grad.addColorStop(0,fxCss(far,.12*bg));grad.addColorStop(1,'#000');ctx.fillStyle=grad;ctx.fillRect(0,0,640,480);
      if(o.background==='stars') { const r=fxRandom(713);for(let i=0;i<90;i++){const x=r()*640,y=r()*480;ctx.fillStyle=fxCss(near,.10*bg+r()*.16*bg);ctx.fillRect(x,y,1,1);} }
    }
    const moving=trace.fields?.at(-1), movingRanges=new Set(), travelSpots=new Set();
    // The star tunnel is a real game layer even when the decorative background is black.
    // Keep its emitted heads exactly in place, add a short radial streak towards the
    // actual travelling vanishing point. No artificial new objects or full-screen flash.
    for(const stars of trace.starfields||[])for(let j=0;j<stars.spots.length;j+=3){
      travelSpots.add(stars.start+j);
      const x=stars.spots[j],y=stars.spots[j+1],color=stars.spots[j+2],brightness=fxClamp(1-color/7,.12,1);
      const tint=studyMix(far,near,brightness),radius=Math.hypot(x-stars.center[0],y-stars.center[1]);
      const strength=Math.pow(brightness,.76)*(.8+.2*Math.min(energy,1));
      const length=o.transitionStars==='streaks'&&!o.reduced&&animated?Math.min(30,radius*.16*Math.sqrt(brightness))*(o.starStreak/100):0;
      if(length>1&&radius>0){
        const tail=[x-(x-stars.center[0])/radius*length,y-(y-stars.center[1])/radius*length];
        const grad=ctx.createLinearGradient(...tail,x,y);grad.addColorStop(0,fxCss(tint,0));grad.addColorStop(1,fxCss(tint,strength*.75));
        if(halo)studyLine(ctx,tail,[x,y],fxCss(tint,strength*.12*halo),Math.max(px,2.7));
        studyLine(ctx,tail,[x,y],grad,Math.max(px,.8+brightness*.7));
      }
      const size=Math.max(px,1+brightness*1.6);
      ctx.fillStyle=fxCss(fxHot(tint,brightness*.55),strength);ctx.fillRect(x-size/2,y-size/2,size,size);
    }
    if(moving||grid&&g.fieldVisible) {
      if(moving)for(let i=moving.start;i<moving.end;i+=5)movingRanges.add(i);
      const point=moving?(i,d)=>studyTransitionPoint(moving,i,d/DEPTH):(i,d)=>[grid.x[i][d],grid.y[i][d]];
      const n=moving?moving.n:grid.numsegs, wraps=moving?moving.wraps:!!grid.wraps;
      const missing=i=>!moving&&g.hero.lanemissing[i];
      const travelLight=moving?fxClamp(Math.sqrt(STARTDEPTH/(STARTDEPTH+Math.max(0,moving.nearDepth))),.3,1):1;
      const fieldLW=lw*(.55+.45*travelLight);
      const stageMix=moving&&o.palette==='original'?studyMix(moving.fieldRGB,cool,.38):mix;
      const stageNear=moving&&o.palette==='original'?studyMix(stageMix,[78,255,224],evolving):near;
      const stageFar=moving&&o.palette==='original'?studyMix(stageMix,[131,61,255],.58):far;
      for(let i=0;i<n;i++){
        const a=point(i,0),b=point(i+1,0),c=point(i+1,DEPTH),d=point(i,DEPTH);
        const danger=!moving&&!!g.hero.lanestat[i], shots=live.filter(x=>x.args[0]===i).length;
        const hit=moving?0:this.recent.reduce((m,e)=>e.lane===i?Math.max(m,1-e.age/16):m,0);
        const active=o.surfaceMode==='reactive'?(shots*.16+hit*.7+(i===(moving?moving.lane:g.hero.lane)?.24:0))*activity:o.surfaceMode==='flowing'&&animated?(1+Math.sin(t*2+i*.71))*.22*activity:0;
        const zap=o.reduced||moving||o.zapDesign==='original'?0:Math.max(0,1-this.zapAge/5)*.35;
        const brightness=fxClamp(active+zap,0,1), face=style==='B';
        const laneNear=spectrum?studyMix(stageNear,i%3===0?[48,245,220]:i%3===1?[66,105,255]:[130,64,255],style==='C'?.28:.48):stageNear;
        const laneFar=spectrum?studyMix(stageFar,i%2?[196,42,255]:[95,36,255],.25):stageFar;
        if(o.lane && !missing(i)){
          const grad=ctx.createLinearGradient((a[0]+b[0])/2,(a[1]+b[1])/2,(c[0]+d[0])/2+.001,(c[1]+d[1])/2+.001);
          const base=face?.27:style==='A'?.085:.045;
          grad.addColorStop(0,fxCss(laneNear,Math.min(.46,(base+brightness*.20)*material*energy)*travelLight));
          grad.addColorStop(.38,fxCss(laneNear,Math.min(.24,(base*.60+brightness*.12)*material*energy)*travelLight));
          grad.addColorStop(1,fxCss(laneFar,.045*material*travelLight));
          studyPoly(ctx,[a,b,c,d]);ctx.fillStyle=grad;ctx.fill();
        }
        if(o.details&&(style==='B'||style==='C')&&!missing(i)){
          for(const dep of [15,40,78]){const p=point(i,dep),q=point(i+1,dep);studyLine(ctx,p,q,fxCss(laneFar,(style==='C'?.27:.17)*energy*travelLight),Math.max(px*.65,.6));}
        }
        // Exact borders, with a near/far gradient and a narrow luminous core.
        const grad=ctx.createLinearGradient(a[0],a[1],d[0]+.001,d[1]+.001);
        grad.addColorStop(0,fxCss(laneNear,.96*travelLight));grad.addColorStop(.48,fxCss(studyMix(laneNear,laneFar,.48),.85*travelLight));grad.addColorStop(1,fxCss(laneFar,.78*travelLight));
        if(halo&&energy)studyLine(ctx,a,d,fxCss(laneNear,.09*halo*energy*travelLight),fieldLW+3);
        if(o.depthWeight) {const mid=point(i,24);studyLine(ctx,a,mid,grad,fieldLW*1.25);studyLine(ctx,mid,d,grad,Math.max(px,fieldLW*.68));}
        else studyLine(ctx,a,d,grad,fieldLW);
        if(moving?.method==='flyGrid'&&(i===moving.lane||i===moving.lane+1||(wraps&&i===0&&moving.lane===n-1)))studyLine(ctx,a,d,fxCss(fxHot(moving.heroRGB,.25),.85),Math.max(px,fieldLW*.85));
        if(!missing(i)){
          if(halo&&energy)studyLine(ctx,a,b,fxCss(laneNear,.28*halo*energy*travelLight),fieldLW+(style==='C'?8:5));
          studyLine(ctx,a,b,fxCss(laneNear,.95*travelLight),fieldLW*(style==='C'?3.2:2.2));
          studyLine(ctx,a,b,fxCss(fxHot(laneNear,style==='C'?.55:.35),.96*travelLight),Math.max(px,fieldLW*.85));
          if(style==='C'&&o.details){const p=[a[0]*.88+b[0]*.12,a[1]*.88+b[1]*.12],q=[a[0]*.12+b[0]*.88,a[1]*.12+b[1]*.88];studyLine(ctx,p,q,fxCss(fxHot(laneNear,.65),.94*travelLight),fieldLW*.7);}
          studyLine(ctx,d,c,fxCss(laneFar,.75*travelLight),Math.max(px,fieldLW*.75));
          if(o.hitFeedback&&zap)studyLine(ctx,a,b,fxCss(fxHot(laneNear,.65),zap),lw*2.4);
          if(!moving&&!o.reduced&&o.zapDesign==='cascade'&&this.zapAge<9){
            const front=fxClamp(this.zapAge*17-i%3*3,0,DEPTH),tail=Math.max(0,front-25),strength=(1-this.zapAge/9)*.85,hot=fxHot(laneNear,.83);
            for(const j of [i,i+1]){studyLine(ctx,point(j,tail),point(j,front),fxCss(laneNear,strength*.22),lw+4);studyLine(ctx,point(j,tail),point(j,front),fxCss(hot,strength),lw*1.45);}
          }
          if(o.hitFeedback&&hit)studyLine(ctx,a,b,fxCss(fxHot(stageNear,.6),Math.min(.9,hit*energy)),lw*1.9);
          if(o.rimAlerts&&danger){const p=[a[0]*.72+b[0]*.28,a[1]*.72+b[1]*.28],q=[a[0]*.28+b[0]*.72,a[1]*.28+b[1]*.72];studyLine(ctx,p,q,'#ffae64',lw*1.9);}
        }
      }
      if(!wraps){
        studyLine(ctx,point(n,0),point(n,DEPTH),fxCss(stageNear,.8*travelLight),fieldLW);
        if(moving?.method==='flyGrid'&&moving.lane===n-1)studyLine(ctx,point(n,0),point(n,DEPTH),fxCss(fxHot(moving.heroRGB,.25),.85),Math.max(px,fieldLW*.85));
      }
    }else this.strokeList(ctx,parts.field,colors[COLOR_BG2],lw,px);
    // Original geometry fragments and explosion events drive irregular particles, never rings.
    if(o.debris!=='off'&&!o.reduced)for(const p of this.particles){
      const life=p.life*o.particleLife/100;if(p.playerExtra&&o.deathDesign==='original'||p.age>=life || (o.debris==='coarse'&&p.screenRand<.5))continue;
      const alpha=(1-p.age/life)*Math.min(1,energy), speed=o.particleSpeed/100;
      const perspective=o.particleDepth==='depth'?1+(1-p.depth/DEPTH)*.6:1;
      const x=p.x+p.vx*p.age*speed*perspective,y=p.y+p.vy*p.age*speed*perspective;
      const angle=p.angle+p.spin*p.age*o.particleSpin/100,len=p.len*(1-p.age/life*.6)*o.particleSize/100*(o.debris==='coarse'?1.8:1);
      studyLine(ctx,[x,y],[x+Math.cos(angle)*len,y+Math.sin(angle)*len],fxCss(fxHot(p.rgb,.35),alpha),Math.max(px*.8,.8));
    }
    const trailMode=STUDY_TRAIL_MODES[o.trails];
    if(trailMode&&!o.reduced&&this.playerPoint)for(const p of this.trail){
      const {life,alpha}=trailMode;if(p.age===0||p.age>=life||Math.hypot(p.point[0]-this.playerPoint[0],p.point[1]-this.playerPoint[1])<5)continue;
      const a=(1-p.age/life)**2*alpha*Math.min(1,energy);
      for(let i=0;i<p.lines.length;i+=5)studyLine(ctx,p.lines.slice(i,i+2),p.lines.slice(i+2,i+4),fxCss(rgb[p.lines[i+4]],a),Math.max(px,lw*.78));
    }
    // True shot lane and draw depth, not a fabricated projectile. Keep the actual spots on top.
    if(o.shot!=='original'&&grid&&!o.reduced)for(const a of live){
      const [lane,dep]=a.args;if(dep<0||dep>DEPTH||!grid.xc[lane])continue;
      const q=[grid.xc[lane][dep],grid.yc[lane][dep]],prev=Math.max(0,dep-(o.shot==='streak'?11:4)),p=[grid.xc[lane][prev],grid.yc[lane][prev]];
      const grad=ctx.createLinearGradient(p[0],p[1],q[0]+.001,q[1]+.001),col=rgb[g.level.shColor[0]];
      grad.addColorStop(0,fxCss(col,0));grad.addColorStop(1,fxCss(fxHot(col,.5),.9*energy));
      if(o.shot==='streak'){const dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy)||1,w=1.8;studyPoly(ctx,[p,[q[0]-dy/len*w,q[1]+dx/len*w],[q[0]+dy/len*w,q[1]-dx/len*w]]);ctx.fillStyle=grad;ctx.fill();}
      else studyLine(ctx,p,q,grad,lw*2.1);
    }
    const replaced=new Set(movingRanges),models=[];
    for(const a of trace.actors){
      if(!a.lines.length||a.kind==='Shot')continue;
      if(a.kind==='Player'&&o.playerDesign!=='original'||a.kind==='Plasma'&&o.projectileDesign!=='original'||o.enemyDesign==='redux'&&!['Player','Plasma'].includes(a.kind)){
        const model=a.kind==='Player'?studyPlayerModel(a,o.playerDesign):studyEnemyModel(a,grid,o.projectileDesign);
        if(model){
          for(let i=a.start;i<a.end;i+=5)replaced.add(i);
          const original=rgb[a.lines[4]],accent=o.enemyStyle==='original'?original:studyMix(original,studyAccents[a.kind]||original,o.enemyAccent/100*.48);
          models.push({model,accent});continue;
        }
      }
      const col=rgb[a.lines[4]], accent=o.enemyStyle!=='original'?studyMix(col,studyAccents[a.kind]||col,o.enemyAccent/100*.65):col;
      const paths=studyClosedPaths(a.lines);
      for(const path of paths){
        const xs=path.map(p=>p[0]),ys=path.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
        if(o.object){
          const grad=ctx.createLinearGradient(x,y,x+w+.001,y+h+.001), pul=a.kind==='Pulsar'?fxClamp(a.args[4]/30,0,1):0;
          grad.addColorStop(0,fxCss(fxHot(accent,.2),Math.min(.72,material*(style==='B'?.43:.24)+pul*.13)));
          grad.addColorStop(1,fxCss(accent,.085*material));
          studyPoly(ctx,path);ctx.fillStyle=grad;ctx.fill();
          if(o.enemyAnim&&animated){ctx.save();ctx.clip();const y2=y+h*((t*.8)%1);studyLine(ctx,[x,y2],[x+w,y2],fxCss(accent,.32*energy),1);ctx.restore();}
          if(o.enemyStyle==='faceted'&&o.details){ctx.save();ctx.clip();const cx=x+w*.5,cy=y+h*.5;for(const point of path.slice(0,-1)){studyLine(ctx,[cx,cy],point,fxCss(fxHot(accent,.25),.42),.75);}ctx.restore();}
        }
      }
      if(o.enemyStyle==='class'&&o.details&&a.kind!=='Player'){
        // Entirely cosmetic: a different edge finish on each actual draw class.
        for(let i=0;i<a.lines.length;i+=5){const p=a.lines.slice(i,i+2),q=a.lines.slice(i+2,i+4),mid=[(p[0]+q[0])/2,(p[1]+q[1])/2];
          if(a.kind==='Tanker'&&i%10===0)studyLine(ctx,p,mid,fxCss(accent,.55),lw+1.6);
          if(a.kind==='Pulsar'){const power=fxClamp(a.args[4]/30,0,1);studyLine(ctx,p,q,fxCss(accent,.12+power*.35),lw+2.5*power);}
          if(a.kind==='Fuseball'&&i%10===0)studyLine(ctx,mid,q,fxCss(fxHot(accent,.2),.55),lw+1.5);
          if(a.kind==='Spiker'&&i%15===0)studyLine(ctx,p,mid,fxCss(accent,.59),lw+1.6);
          if(a.kind==='Flipper'&&i%15===0)studyLine(ctx,p,mid,fxCss(accent,.58),lw+1.4);
        }
      }
      if(o.enemyStyle==='vertices')for(let i=0;i<a.lines.length;i+=5){ctx.fillStyle=fxCss(fxHot(accent,.6),.8);ctx.fillRect(a.lines[i]-1,a.lines[i+1]-1,2,2);}
      if(halo&&energy)for(let i=0;i<a.lines.length;i+=5)studyLine(ctx,a.lines.slice(i,i+2),a.lines.slice(i+2,i+4),fxCss(accent,.32*halo*energy),lw+4);
    }
    // Only the six tagged live enemy models are replaced. All untagged vectors,
    // Player, shots, original cracks, spikes and HUD stay exactly on their real path.
    for(const {model,accent} of models)studyDrawModel(ctx,model,accent,o,style,lw,px,energy,material,halo,animated,t,rgb);
    if(o.spikeDesign==='original')this.keyed(ctx,parts.spikes,colors[COLOR_BG1],lw,lw+2*px);
    else{
      for(let j=0;j<parts.spikes.length;j+=4)studySpike(ctx,parts.spikes.slice(j,j+2),parts.spikes.slice(j+2,j+4),rgb[COLOR_BG1],lw,px,o.spikeDesign);
      for(const sp of trace.spikeLines||[]){studySpike(ctx,sp.tip,sp.base,rgb[sp.color],lw,px,o.spikeDesign);replaced.add(sp.start);}
    }
    const remaining=replaced.size?new Map():s.lines;
    if(replaced.size)for(let i=0;i<g.dl.lines.length;i+=5)if(!replaced.has(i)){
      const color=g.dl.lines[i+4];if(!remaining.has(color))remaining.set(color,[]);remaining.get(color).push(...g.dl.lines.slice(i,i+4));
    }
    for(const [color,l] of remaining)this.strokeList(ctx,l,colors[color],lw,px);
    // A small hot core makes real objects legible even where the original palette is very dark.
    for(const a of trace.actors)if(!replaced.has(a.start))for(let i=0;i<a.lines.length;i+=5){const col=rgb[a.lines[i+4]];studyLine(ctx,a.lines.slice(i,i+2),a.lines.slice(i+2,i+4),fxCss(fxHot(col,.37)),Math.max(px,lw*.69));}
    for(let i=0;i<s.spots.length;i+=3){if(travelSpots.has(i))continue;const x=s.spots[i],y=s.spots[i+1];ctx.fillStyle=colors[s.spots[i+2]];ctx.fillRect(x-1.5,y-.5,3,1);ctx.fillRect(x-.5,y-1.5,1,3);}
    for(let i=0;i<s.pixels.length;i+=3){ctx.fillStyle=colors[s.pixels[i+2]];ctx.fillRect(s.pixels[i]-.5,s.pixels[i+1]-.5,1,1);}
    for(const [color,l] of parts.hud)this.strokeList(ctx,l,colors[color],Math.max(px,o.hud==='bright'?1.5:1),px,'square');
    if(o.scoreFeedback==='on'&&this.scoreTick!==undefined&&g.frameCounter-this.scoreTick<12){ctx.font='12px monospace';ctx.fillStyle='#9dfce6';ctx.fillText('SCORE ↑',16,100);}
    ctx.restore();
  }
}
