function fitShape(shape,w,h){
  const points=[[0,0]];let a=0,x=0,y=0;
  for(const delta of shape.angleDeltas){a+=delta*Math.PI*2/120;x+=Math.cos(a);y-=Math.sin(a);points.push([x,y]);}
  let xmin=Math.min(...points.map(p=>p[0]))-1.05,xmax=Math.max(...points.map(p=>p[0]))+1.05,ymin=Math.min(...points.map(p=>p[1]))-1.05,ymax=Math.max(...points.map(p=>p[1]))+1.05;
  const px=shape.xOffset/32,py=shape.yOffset/32;
  xmin=Math.min(xmin,(xmin-px)/7+px);xmax=Math.max(xmax,(xmax-px)/7+px);
  ymin=Math.min(ymin,(ymin-py)/7+py);ymax=Math.max(ymax,(ymax-py)/7+py);
  const scale=Math.min(w/(xmax-xmin),h/(ymax-ymin));
  const coords=points.map(p=>[Math.trunc(scale*(p[0]-(xmin+xmax)/2)+.5),Math.trunc(scale*(p[1]-(ymin+ymax)/2)+.5)]);
  if(shape.wrapFlag)coords[coords.length-1]=coords[0].slice();
  return {coords,pivot:[Math.trunc(px*scale),Math.trunc(py*scale)],center:[Math.floor(w/2),Math.floor(h/2)],scale};
}

function project(world,i,depth){const p=world.coords[i],q=world.pivot,c=world.center;return [Math.trunc((p[0]-q[0])*20/(20+depth))+c[0]+q[0],Math.trunc((p[1]-q[1])*20/(20+depth))+c[1]+q[1]];}

function advance(pos,delta,n,wrap){const steps=n*8;return wrap?((pos+delta)%steps+steps)%steps:Math.max(0,Math.min(steps-1,pos+delta));}

function directionalDelta(dx,dy,lane,world,shape){let l=lane-1,r=lane+2,n=shape.segments;if(shape.wrapFlag){if(l<0)l+=n;if(r>n)r-=n;}else{l=Math.max(0,l);r=Math.min(n,r);}const a=world.coords[l],b=world.coords[r];return ((b[0]-a[0])*dx+(b[1]-a[1])*dy>0?1:-1)*(Math.abs(dx)+Math.abs(dy));}

function verify(shapes){let checks=0;function ok(c,m){if(!c)throw Error(m);checks++;}for(const s of shapes){const n=s.segments;ok(s.angleDeltas.length===n,"angle count "+s.id);const w=fitShape(s,800,560);ok(w.coords.length===n+1,"vertex count");ok(w.coords.every(p=>p.every(Number.isFinite)),"finite");for(let i=0;i<=n;i++){const p=project(w,i,0),q=project(w,i,120);ok(p.every(Number.isFinite)&&q.every(Number.isFinite),"projection");ok(p[0]>=0&&p[0]<=800&&p[1]>=0&&p[1]<=560,"bounds");}if(s.wrapFlag)ok(w.coords[0].join()===w.coords[n].join(),"closure");ok(advance(0,-1,n,s.wrapFlag)===(s.wrapFlag?n*8-1:0),"left edge");ok(advance(n*8-1,1,n,s.wrapFlag)===(s.wrapFlag?0:n*8-1),"right edge");ok(advance(0,8,n,s.wrapFlag)===8,"lane advance");}return checks;}
export {fitShape,project,advance,directionalDelta,verify};
