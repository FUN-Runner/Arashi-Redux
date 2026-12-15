import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fitShape,project,advance,directionalDelta,verify} from './geometry-core.mjs';
const data=JSON.parse(readFileSync(new URL('./arashi-resource-inventory.json',import.meta.url),'utf8'));
const html=readFileSync(new URL('./geometry-lab.html',import.meta.url),'utf8');
assert.equal(data.shapes.length,35);assert.equal(data.palettes.length,15);assert.equal(data.inventory.length,146);
for(const f of [fitShape,project,advance,directionalDelta,verify])assert.ok(html.includes(f.toString()),'viewer/core mismatch: '+f.name);
assert.ok(html.includes('const shapes='+JSON.stringify(data.shapes)+','),'viewer data mismatch');
console.log(verify(data.shapes)+' geometry assertions passed; source and embedded data match.');
