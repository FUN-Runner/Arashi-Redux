// Reproduce the M0 inventory with Node.js; no dependencies.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
function extract(bytes,provenance){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(v.getUint32(0)!==0x00051607)throw Error("Not AppleDouble");
 let base=-1,length=0;for(let i=0;i<v.getUint16(24);i++){let p=26+12*i;if(v.getUint32(p)===2){base=v.getUint32(p+4);length=v.getUint32(p+8);}}
 if(base<0||base+length>bytes.length)throw Error("Invalid resource fork");
 const data=base+v.getUint32(base),map=base+v.getUint32(base+4),types=map+v.getUint16(map+24),names=map+v.getUint16(map+26);
 let shapes=[],palettes=[],inventory=[];
 for(let i=0;i<=v.getUint16(types);i++){let p=types+2+i*8;let type=String.fromCharCode(...bytes.slice(p,p+4));let count=v.getUint16(p+4)+1,refs=types+v.getUint16(p+6);
 for(let j=0;j<count;j++){let q=refs+12*j,id=v.getInt16(q),no=v.getInt16(q+2),off=v.getUint32(q+4)&0xffffff,start=data+off+4,size=v.getUint32(start-4);if(start+size>base+length)throw Error("Resource out of bounds");let name=no<0?"":String.fromCharCode(...bytes.slice(names+no+1,names+no+1+bytes[names+no]));inventory.push({type,id,name,size});
 if(type==="SPCE"){let n=v.getUint16(start);if(n>32||8+n*2>size)throw Error("invalid shape "+id);shapes.push({id,size,segments:n,wrapFlag:v.getInt8(start+2),segmentLength:v.getUint8(start+3),xOffset:v.getInt8(start+4),yOffset:v.getInt8(start+5),filler:v.getUint16(start+6),angleDeltas:Array.from({length:n},(_,k)=>v.getInt16(start+8+2*k))});}
 if(type==="CLOT"){if(size%8)throw Error("invalid color size");palettes.push({id,name,entries:Array.from({length:size/8},(_,k)=>({value:v.getUint16(start+8*k),rgb16:[v.getUint16(start+8*k+2),v.getUint16(start+8*k+4),v.getUint16(start+8*k+6)]}))});}
 }}
 shapes.sort((a,b)=>a.id-b.id);palettes.sort((a,b)=>a.id-b.id);
 return {provenance,shapes,palettes,inventory};
}
const provenance={"upstream":"pulkomandy/Arashi","revision":"9478ac6a1786c46b23c122a8f414b0e552576f41","path":"__MACOSX/Arashi/Game Source/._ STORM.rsrc","blob":"8ad817818eec74756f65329057ad3f99bb90071e","resourceVersion":"1.1d2","status":"candidate data; release parity not verified","anglesPerTurn":120};
const [input,output]=process.argv.slice(2);if(!input||!output)throw Error('Usage: node research/extract-resources.mjs <AppleDouble file> <output.json>');
const bytes=readFileSync(input);const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');if(sha!==provenance.blob)throw Error('Source blob mismatch: '+sha);
writeFileSync(output,JSON.stringify(extract(bytes,provenance),null,2)+'\n');
