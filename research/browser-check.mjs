// M0 browser exercise of research/geometry-lab.html. Optional: needs a Playwright install.
// Usage: NODE_PATH="$(npm root -g)" node research/browser-check.mjs [chrome|chromium|firefox] [screenshot-dir]
// chrome = the installed Google Chrome; chromium = Playwright's bundled build (software canvas, its GPU canvas fails headless on macOS 12).
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
let playwright;
try{playwright=require('playwright');}catch{console.error('Playwright not found. Install it globally and run with NODE_PATH="$(npm root -g)".');process.exit(2);}
const engine=process.argv[2]||'chrome',shots=process.argv[3]||'';
if(shots)mkdirSync(shots,{recursive:true});
const url='file://'+fileURLToPath(new URL('./geometry-lab.html',import.meta.url)).split('/').map(encodeURIComponent).join('/');
const browser=engine==='chrome'?await playwright.chromium.launch({channel:'chrome'}):engine==='chromium'?await playwright.chromium.launch({args:['--disable-gpu']}):await playwright[engine].launch();
const page=await browser.newPage({viewport:{width:1200,height:1000}});
const problems=[];
// The readback warning is caused by this script's own getImageData calls, not by the lab.
page.on('console',m=>{if((m.type()==='error'||m.type()==='warning')&&!m.text().includes('willReadFrequently'))problems.push(m.type()+': '+m.text());});
page.on('pageerror',e=>problems.push('pageerror: '+e.message));
await page.goto(url);
const state=async()=>{const t=await page.textContent('#status');const m=t.match(/lane (\d+)\/(\d+) · raw (\d+) · (wrap|clamp)/);return {lane:+m[1],lanes:+m[2],raw:+m[3],mode:m[4],paused:(await page.textContent('#pause'))==='Resume'};};
const settle=()=>page.waitForTimeout(260);          // five 20 Hz steps
const resume=async()=>{if((await state()).paused)await page.click('#pause');assert.equal((await state()).paused,false,'resume');};
const box=await page.locator('#screen').boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2;
const setSens=v=>page.$eval('#sens',(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));},String(v));
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const ids=await page.$$eval('#shape option',o=>o.map(x=>+x.value));
ok(ids.length===35,'35 shapes listed');
// Every primary shape and three alternates: renders, starts paused, keyboard moves, boundary rule.
for(const id of [...ids.filter(i=>i<=16),100,103,200]){
  await page.selectOption('#shape',String(id));
  let s=await state();ok(s.raw===0&&s.lane===1,'reset '+id);
  const lit=await page.evaluate(()=>{const c=document.getElementById('screen'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]+d[i+1]+d[i+2]>60)n++;return n;});
  ok(lit>1500,'shape '+id+' drawn ('+lit+' lit pixels)');
  await page.keyboard.down('ArrowRight');await settle();await page.keyboard.up('ArrowRight');
  ok((await state()).raw===0,'paused ignores keys '+id);
  await resume();
  await page.keyboard.down('ArrowLeft');await settle();await page.keyboard.up('ArrowLeft');
  s=await state();
  if(s.mode==='wrap')ok(s.raw>s.lanes*8/2,'wraps past lane 1 on closed shape '+id+' raw '+s.raw);
  else ok(s.raw===0,'clamps at lane 1 on open shape '+id);
  await page.keyboard.down('KeyD');await page.waitForTimeout(s.lanes*8/8*50+900);await page.keyboard.up('KeyD');
  const e=await state();
  if(e.mode==='clamp')ok(e.raw===e.lanes*8-1,'clamps at last substep on open shape '+id+' raw '+e.raw);
  else ok(e.raw<e.lanes*8,'stays in range on closed shape '+id);
  if(shots&&[1,5,8,11,16,103,200].includes(id))await page.locator('#screen').screenshot({path:`${shots}/${engine}-shape-${String(id).padStart(3,'0')}.png`});
  await page.keyboard.press('Escape');ok((await state()).paused,'Escape pauses '+id);
}
// Drag, wheel, sensitivity, invert, axis modes on shape 1.
await page.selectOption('#shape','1');await resume();
await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+40,cy,{steps:4});await settle();await settle();
let s=await state();ok(s.raw===40,'horizontal drag of 40 px moves 40 substeps at sensitivity 8, got '+s.raw);
await page.mouse.move(cx+40,cy-30,{steps:3});await settle();ok((await state()).raw===40,'vertical motion ignored on horizontal axis');
await page.mouse.up();await page.mouse.move(cx+90,cy,{steps:2});await settle();ok((await state()).raw===40,'no movement without drag or capture');
await page.selectOption('#axis','y');await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx,cy-16,{steps:2});await settle();
ok((await state()).raw===56,'vertical axis: up is positive');
await page.selectOption('#axis','tangent');const before=(await state()).raw;await page.mouse.move(cx+24,cy-16,{steps:2});await settle();await settle();
ok((await state()).raw!==before,'geometry-relative drag moves');await page.mouse.up();
await page.selectOption('#axis','x');await page.selectOption('#shape','1');await resume();
await page.mouse.move(cx,cy);await page.mouse.wheel(0,100);await settle();ok((await state()).raw===8,'one wheel notch is one lane');
await page.mouse.wheel(0,-100);await settle();ok((await state()).raw===0,'wheel back');
await setSens(16);await page.mouse.down();await page.mouse.move(cx+10,cy,{steps:2});await settle();await settle();
ok((await state()).raw===20,'sensitivity 16 doubles movement, got '+(await state()).raw);
await page.mouse.up();await page.locator('#invert').check();await page.mouse.move(cx+10,cy);await page.mouse.down();await page.mouse.move(cx+20,cy,{steps:2});await settle();await settle();ok((await state()).raw===0,'invert reverses');await page.mouse.up();
await page.locator('#invert').uncheck();await setSens(8);
// Movement cap: 12 substeps per 20 Hz step with the excess carried.
await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+80,cy,{steps:1});await page.waitForTimeout(60);const early=(await state()).raw;await page.waitForTimeout(500);
ok(early<=36&&(await state()).raw===80,'capped per step ('+early+') then carried to 80');await page.mouse.up();
// Focus loss pauses and stays paused; held input is cleared.
await page.keyboard.down('KeyD');await page.evaluate(()=>window.dispatchEvent(new Event('blur')));const atBlur=(await state()).raw;await settle();
s=await state();ok(s.paused&&s.raw===atBlur,'blur pauses and holds position');
await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await settle();ok((await state()).paused,'stays paused after focus returns');
await resume();await settle();ok((await state()).raw===atBlur,'held key cleared by pause');await page.keyboard.up('KeyD');
// Pointer capture.
await page.click('#lock');await page.waitForTimeout(300);
const locked=await page.evaluate(()=>document.pointerLockElement===document.getElementById('screen'));
if(locked){const r0=(await state()).raw;await page.mouse.move(cx+30,cy+5,{steps:3});await settle();await settle();ok((await state()).raw!==r0,'captured mouse moves the player');
  await page.evaluate(()=>document.exitPointerLock());await page.waitForTimeout(200);ok((await state()).paused,'losing capture pauses');}
const version=browser.version();await browser.close();
console.log(`${engine} ${version}: ${checks} lab checks passed; pointer capture ${locked?'exercised':'not available in this automation run'}; console problems: ${problems.length?problems.join(' | '):'none'}`);
if(problems.length)process.exit(1);
