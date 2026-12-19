// SPDX-License-Identifier: GPL-2.0-only
// A shared visual language for the three review looks. These are material finishes,
// not enemy classes, gameplay parameters, or the owner's final preset values.
import { fxClamp, fxHot, fxLuminance } from './fxcore.mjs';

export const STUDY_MATERIALS=Object.freeze({
  A:Object.freeze({near:[44,221,255],far:[156,59,255],third:[64,249,177],edge:[106,242,255],face:.33,rim:2.15,bevel:.45,particle:.84}),
  B:Object.freeze({near:[75,142,255],far:[115,65,239],third:[42,238,215],edge:[162,221,255],face:.60,rim:2.25,bevel:.76,particle:.74}),
  C:Object.freeze({near:[255,67,192],far:[94,66,236],third:[255,160,84],edge:[255,175,219],face:.18,rim:2.85,bevel:.59,particle:.90}),
});
export function studyBlend(a,b,t){return a.map((v,i)=>v+(b[i]-v)*t);}

// Level hues are taken from the stable palette, not transient white flash frames.
// The amount is restrained so A/B/C keep their identity across different levels.
export function studyTheme(style,levelRGB,{spectrum=true,evolution=0}={}){
  const m=STUDY_MATERIALS[style]||STUDY_MATERIALS.A;
  const tint=levelRGB.some(v=>v>24)?levelRGB:m.near;
  const near=studyBlend(studyBlend(m.near,tint,spectrum?.20:.68),m.third,fxClamp(evolution,0,.22));
  const far=studyBlend(m.far,tint,spectrum?.13:.38);
  return {...m,near,far,third:studyBlend(m.third,tint,.10)};
}

// Dark blue and red stage palettes can be nearly unreadable on black. Preserve hue
// identity while raising the actual luminance to a defined (testable) minimum.
export function studyReadable(rgb,min=.48){
  let low=0,high=1;
  if(fxLuminance(rgb)>=min)return rgb.slice();
  for(let i=0;i<10;i++){const mid=(low+high)/2;if(fxLuminance(fxHot(rgb,mid))<min)low=mid;else high=mid;}
  return fxHot(rgb,high);
}
export function studyHUDInk(style,rgb){
  const m=STUDY_MATERIALS[style]||STUDY_MATERIALS.A;
  return studyReadable(studyBlend(rgb,m.edge,.20),.56);
}
export function studyActorInk(kind,original,accent,amount){
  // Semantic hues do not become the field colour. Keep the hero and the projectile
  // cores distinct even when they share an original palette entry.
  return studyReadable(studyBlend(original,accent,fxClamp(amount,0,.72)),kind==='Player'?.68:kind==='Plasma'?.42:.24);
}
