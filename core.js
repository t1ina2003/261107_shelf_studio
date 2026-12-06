export const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
export function constrain(item){item.w=clamp(item.w,3,85);const h=item.w*item.ratio*0.75;item.x=clamp(item.x,0,100-item.w);item.y=clamp(item.y,0,Math.max(0,100-h));return item;}
export function snapToShelf(item,lines,threshold=2){const bottom=item.y+item.w*item.ratio*.75;const nearest=lines.reduce((a,b)=>Math.abs(a-bottom)<Math.abs(b-bottom)?a:b);if(Math.abs(nearest-bottom)<threshold)item.y=nearest-item.w*item.ratio*.75;return constrain(item);}
// Remove only border-connected, similar-colored pixels; keeps enclosed highlights.
export function removeBorderBackground(data,w,h,tolerance){const seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0;const samples=[[0,0],[w-1,0],[0,h-1],[w-1,h-1]].map(([x,y])=>[...data.slice((y*w+x)*4,(y*w+x)*4+3)]);const match=i=>{const j=i*4;return data[j+3]===0||samples.some(c=>Math.hypot(data[j]-c[0],data[j+1]-c[1],data[j+2]-c[2])<tolerance);};const push=i=>{if(!seen[i]){seen[i]=1;if(match(i))queue[tail++]=i;}};for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}for(let y=0;y<h;y++){push(y*w);push(y*w+w-1);}while(head<tail){const i=queue[head++];data[i*4+3]=0;const x=i%w,y=Math.floor(i/w);if(x)push(i-1);if(x<w-1)push(i+1);if(y)push(i-w);if(y<h-1)push(i+w);}return data;}
export const SCENE_ID=/^(dark|white|c-[A-Za-z0-9_-]{1,64})$/;
export const MAX_SCENES=8;
const DATA_IMAGE=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export function validateProject(v){
 if(!v||(v.version!==1&&v.version!==2)||!v.scenes||typeof v.scenes!=='object'||Array.isArray(v.scenes))throw Error('不是有效的層架備份');
 const keys=Object.keys(v.scenes);
 if(!['dark','white'].every(k=>keys.includes(k))||keys.length>MAX_SCENES||!keys.every(k=>SCENE_ID.test(k)))throw Error('不是有效的層架備份');
 const backgrounds={},given=v.backgrounds&&typeof v.backgrounds==='object'&&!Array.isArray(v.backgrounds)?v.backgrounds:{};
 for(const k of Object.keys(given)){const b=given[k];if(!keys.includes(k)||!b||typeof b.name!=='string'||b.name.length>60||typeof b.src!=='string'||!DATA_IMAGE.test(b.src)||b.src.length>8000000)throw Error('備份含不支援的背景');backgrounds[k]={name:b.name,src:b.src};}
 if(keys.some(k=>k.startsWith('c-')&&!backgrounds[k]))throw Error('備份缺少自訂場景的背景');
 const ids=new Set(),scenes={};
 for(const k of ['dark','white',...keys.filter(k=>k!=='dark'&&k!=='white')]){const list=v.scenes[k];if(!Array.isArray(list)||list.length>150)throw Error('備份格式錯誤');for(const o of list){if(!o||typeof o.id!=='string'||ids.has(o.id)||typeof o.name!=='string'||o.name.length>100||typeof o.src!=='string'||!DATA_IMAGE.test(o.src)||o.src.length>8000000||!['x','y','w','ratio','rotation'].every(q=>Number.isFinite(o[q]))||o.ratio<=0||o.ratio>30||Math.abs(o.rotation)>360)throw Error('備份含不支援的物件');ids.add(o.id);constrain(o);}scenes[k]=list;}
 return {version:2,scene:keys.includes(v.scene)?v.scene:'dark',scenes,backgrounds};
}
// Source rectangle that fills a tw × th target (like CSS object-fit: cover).
export function coverRect(sw,sh,tw,th){const s=Math.max(tw/sw,th/sh),w=tw/s,h=th/s;return {sx:(sw-w)/2,sy:(sh-h)/2,sw:w,sh:h};}
// 8-connected components of pixels whose alpha (RGBA data) exceeds thr.
export function labelComponents(data,w,h,thr=40){const n=w*h,labels=new Int32Array(n),queue=new Int32Array(n),comps=[];let next=0;
 for(let s=0;s<n;s++){if(labels[s]||data[s*4+3]<=thr)continue;const id=++next;let head=0,tail=0,minX=w,minY=h,maxX=0,maxY=0;labels[s]=id;queue[tail++]=s;
  while(head<tail){const i=queue[head++],x=i%w,y=(i-x)/w;if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;
   for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=h)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<0||xx>=w)continue;const j=yy*w+xx;if(!labels[j]&&data[j*4+3]>thr){labels[j]=id;queue[tail++]=j;}}}}
  comps.push({id,area:tail,minX,minY,maxX,maxY});}
 return {labels,comps};}
// Grow a 0/1 mask by r pixels (square window, separable).
export function dilateMask(mask,w,h,r){if(r<=0)return mask.slice();const tmp=new Uint8Array(w*h),out=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(let k=Math.max(0,x-r);k<=Math.min(w-1,x+r)&&!v;k++)v=mask[y*w+k];tmp[y*w+x]=v;}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(let k=Math.max(0,y-r);k<=Math.min(h-1,y+r)&&!v;k++)v=tmp[k*w+x];out[y*w+x]=v;}
 return out;}
// Fill hole pixels (hole[i]=1) of RGBA data from their surroundings: push-pull
// pyramid fill, then a few smoothing passes over the filled area only.
export function fillHoles(data,w,h,hole,smooth=40){
 const levels=[];let lw=w,lh=h,S=new Float32Array(w*h*3),W=new Float32Array(w*h);
 for(let i=0;i<w*h;i++)if(!hole[i]){W[i]=1;S[i*3]=data[i*4];S[i*3+1]=data[i*4+1];S[i*3+2]=data[i*4+2];}
 levels.push({w:lw,h:lh,S,W});
 while(lw>1||lh>1){const nw=Math.max(1,lw>>1),nh=Math.max(1,lh>>1),nS=new Float32Array(nw*nh*3),nW=new Float32Array(nw*nh),p=levels[levels.length-1];
  for(let y=0;y<lh;y++)for(let x=0;x<lw;x++){const i=y*lw+x;if(!p.W[i])continue;const j=Math.min(nh-1,y>>1)*nw+Math.min(nw-1,x>>1);nW[j]+=p.W[i];nS[j*3]+=p.S[i*3];nS[j*3+1]+=p.S[i*3+1];nS[j*3+2]+=p.S[i*3+2];}
  lw=nw;lh=nh;levels.push({w:lw,h:lh,S:nS,W:nW});}
 const top=levels[levels.length-1];if(!top.W[0])return data;
 let color=new Float32Array([top.S[0]/top.W[0],top.S[1]/top.W[0],top.S[2]/top.W[0]]);
 for(let L=levels.length-2;L>=0;L--){const lv=levels[L],up=levels[L+1],c=new Float32Array(lv.w*lv.h*3);
  for(let y=0;y<lv.h;y++)for(let x=0;x<lv.w;x++){const i=y*lv.w+x;if(lv.W[i]){c[i*3]=lv.S[i*3]/lv.W[i];c[i*3+1]=lv.S[i*3+1]/lv.W[i];c[i*3+2]=lv.S[i*3+2]/lv.W[i];}else{const fx=Math.min(up.w-1,Math.max(0,(x+.5)/2-.5)),fy=Math.min(up.h-1,Math.max(0,(y+.5)/2-.5)),x0=Math.floor(fx),y0=Math.floor(fy),x1=Math.min(up.w-1,x0+1),y1=Math.min(up.h-1,y0+1),tx=fx-x0,ty=fy-y0;for(let k=0;k<3;k++)c[i*3+k]=(color[(y0*up.w+x0)*3+k]*(1-tx)+color[(y0*up.w+x1)*3+k]*tx)*(1-ty)+(color[(y1*up.w+x0)*3+k]*(1-tx)+color[(y1*up.w+x1)*3+k]*tx)*ty;}}
  color=c;}
 for(let pass=0;pass<smooth;pass++){const next=color.slice();for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(!hole[i])continue;let r=0,g=0,b=0,n=0;for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=h)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<0||xx>=w)continue;const j=yy*w+xx;r+=color[j*3];g+=color[j*3+1];b+=color[j*3+2];n++;}}next[i*3]=r/n;next[i*3+1]=g/n;next[i*3+2]=b/n;}color=next;}
 for(let i=0;i<w*h;i++)if(hole[i]){data[i*4]=color[i*3];data[i*4+1]=color[i*3+1];data[i*4+2]=color[i*3+2];data[i*4+3]=255;}
 return data;}
