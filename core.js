export const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
// ar = stage width / height. Object height (in % of stage height) = w * ratio * ar.
export function constrain(item,ar=.75){item.w=clamp(item.w,3,85);const h=item.w*item.ratio*ar;item.x=clamp(item.x,0,100-item.w);item.y=clamp(item.y,0,Math.max(0,100-h));return item;}
export function snapToShelf(item,lines,threshold=2,ar=.75){const bottom=item.y+item.w*item.ratio*ar;const nearest=lines.reduce((a,b)=>Math.abs(a-bottom)<Math.abs(b-bottom)?a:b);if(Math.abs(nearest-bottom)<threshold)item.y=nearest-item.w*item.ratio*ar;return constrain(item,ar);}
// Remove only border-connected, similar-colored pixels; keeps enclosed highlights.
export function removeBorderBackground(data,w,h,tolerance){const seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0;const samples=[[0,0],[w-1,0],[0,h-1],[w-1,h-1]].map(([x,y])=>[...data.slice((y*w+x)*4,(y*w+x)*4+3)]);const match=i=>{const j=i*4;return data[j+3]===0||samples.some(c=>Math.hypot(data[j]-c[0],data[j+1]-c[1],data[j+2]-c[2])<tolerance);};const push=i=>{if(!seen[i]){seen[i]=1;if(match(i))queue[tail++]=i;}};for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}for(let y=0;y<h;y++){push(y*w);push(y*w+w-1);}while(head<tail){const i=queue[head++];data[i*4+3]=0;const x=i%w,y=Math.floor(i/w);if(x)push(i-1);if(x<w-1)push(i+1);if(y)push(i-w);if(y<h-1)push(i+w);}return data;}
export const SCENE_ID=/^(dark|white|c-[A-Za-z0-9_-]{1,64})$/;
export const MAX_SCENES=8;
export const clampAr=a=>clamp(a,.5,2);
// Scene canvas size (multiples of 4, longest side 1536) for an aspect ratio.
export function sceneSize(ar){ar=clampAr(ar);const L=1536;return ar>=1?{w:L,h:Math.round(L/ar/4)*4}:{w:Math.round(L*ar/4)*4,h:L};}
const DATA_IMAGE=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export function validateProject(v){
 if(!v||(v.version!==1&&v.version!==2)||!v.scenes||typeof v.scenes!=='object'||Array.isArray(v.scenes))throw Error('不是有效的層架備份');
 const keys=Object.keys(v.scenes);
 if(!['dark','white'].every(k=>keys.includes(k))||keys.length>MAX_SCENES||!keys.every(k=>SCENE_ID.test(k)))throw Error('不是有效的層架備份');
 const backgrounds={},given=v.backgrounds&&typeof v.backgrounds==='object'&&!Array.isArray(v.backgrounds)?v.backgrounds:{};
 for(const k of Object.keys(given)){const b=given[k];if(!keys.includes(k)||!b||typeof b.name!=='string'||b.name.length>60||typeof b.src!=='string'||!DATA_IMAGE.test(b.src)||b.src.length>8000000)throw Error('備份含不支援的背景');const ar=b.ar===undefined?.75:b.ar;if(!Number.isFinite(ar)||ar<.5||ar>2||(b.source!==undefined&&(typeof b.source!=='string'||!DATA_IMAGE.test(b.source)||b.source.length>8000000)))throw Error('備份含不支援的背景');backgrounds[k]={name:b.name,src:b.src,ar};if(b.source)backgrounds[k].source=b.source;}
 if(keys.some(k=>k.startsWith('c-')&&!backgrounds[k]))throw Error('備份缺少自訂場景的背景');
 const ids=new Set(),scenes={};
 for(const k of ['dark','white',...keys.filter(k=>k!=='dark'&&k!=='white')]){const list=v.scenes[k];if(!Array.isArray(list)||list.length>150)throw Error('備份格式錯誤');for(const o of list){if(!o||typeof o.id!=='string'||ids.has(o.id)||typeof o.name!=='string'||o.name.length>100||typeof o.src!=='string'||!DATA_IMAGE.test(o.src)||o.src.length>8000000||!['x','y','w','ratio','rotation'].every(q=>Number.isFinite(o[q]))||o.ratio<=0||o.ratio>30||Math.abs(o.rotation)>360)throw Error('備份含不支援的物件');ids.add(o.id);constrain(o,backgrounds[k]?.ar||.75);}scenes[k]=list;}
 return {version:2,scene:keys.includes(v.scene)?v.scene:'dark',scenes,backgrounds};
}
// Source rectangle that fills a tw × th target (like CSS object-fit: cover).
export function coverRect(sw,sh,tw,th){const s=Math.max(tw/sw,th/sh),w=tw/s,h=th/s;return {sx:(sw-w)/2,sy:(sh-h)/2,sw:w,sh:h};}
// 8-connected components of pixels whose alpha (RGBA data) exceeds thr.
export function labelComponents(data,w,h,thr=40,stride=4,off=3){const n=w*h,labels=new Int32Array(n),queue=new Int32Array(n),comps=[];let next=0;
 for(let s=0;s<n;s++){if(labels[s]||data[s*stride+off]<=thr)continue;const id=++next;let head=0,tail=0,minX=w,minY=h,maxX=0,maxY=0;labels[s]=id;queue[tail++]=s;
  while(head<tail){const i=queue[head++],x=i%w,y=(i-x)/w;if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;
   for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=h)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<0||xx>=w)continue;const j=yy*w+xx;if(!labels[j]&&data[j*stride+off]>thr){labels[j]=id;queue[tail++]=j;}}}}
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

// Flat-lay separation: the dominant colour of the photo is the "paper"; everything else
// is foreground. Small gaps are closed first so regions enclosed by an object are filled
// (even when their colour resembles the paper), then thin lines (ribbon, string) are cut by a morphological opening, and objects touching the paper's edge (floor) are dropped.
// Returns {alpha:Uint8Array 0..255, crop:{x,y,w,h}|null, count}.
export const erodeMask=(m,w,h,r)=>{const inv=new Uint8Array(w*h);for(let i=0;i<inv.length;i++)inv[i]=m[i]?0:1;const g=dilateMask(inv,w,h,r);for(let i=0;i<inv.length;i++)inv[i]=g[i]?0:1;return inv;};
// Marker-based split of touching regions: cores = mask eroded by r; every mask pixel joins the
// nearest core (multi-source BFS). Returns a 0/1 seam mask (≈4px wide) along region borders.
export function splitSeams(solid,w,h,r){
 const n=w*h,cores=erodeMask(solid,w,h,r),cm=new Uint8Array(n);for(let i=0;i<n;i++)cm[i]=cores[i]?255:0;
 const {labels}=labelComponents(cm,w,h,0,1,0),queue=new Int32Array(n);let head=0,tail=0;
 for(let i=0;i<n;i++)if(labels[i])queue[tail++]=i;
 while(head<tail){const i=queue[head++],x=i%w,l=labels[i];if(x>0&&solid[i-1]&&!labels[i-1]){labels[i-1]=l;queue[tail++]=i-1;}if(x<w-1&&solid[i+1]&&!labels[i+1]){labels[i+1]=l;queue[tail++]=i+1;}if(i>=w&&solid[i-w]&&!labels[i-w]){labels[i-w]=l;queue[tail++]=i-w;}if(i<n-w&&solid[i+w]&&!labels[i+w]){labels[i+w]=l;queue[tail++]=i+w;}}
 const edge=new Uint8Array(n);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,l=labels[i];if(!l)continue;if((x<w-1&&labels[i+1]&&labels[i+1]!==l)||(y<h-1&&labels[i+w]&&labels[i+w]!==l)){edge[i]=1;if(x<w-1&&labels[i+1]!==l)edge[i+1]=1;if(y<h-1&&labels[i+w]!==l)edge[i+w]=1;}}
 return dilateMask(edge,w,h,1);
}
export function separateByColor(data,w,h,{tol=36,open=1,close=2,split=0,discardBorder=true}={}){
 const n=w*h,hist=new Uint32Array(4096);
 for(let i=0;i<n;i+=3)hist[((data[i*4]>>4)<<8)|((data[i*4+1]>>4)<<4)|(data[i*4+2]>>4)]++;
 let top=0;for(let i=1;i<4096;i++)if(hist[i]>hist[top])top=i;
 let sr=0,sg=0,sb=0,sn=0;for(let i=0;i<n;i+=3){const b=((data[i*4]>>4)<<8)|((data[i*4+1]>>4)<<4)|(data[i*4+2]>>4);if(b===top){sr+=data[i*4];sg+=data[i*4+1];sb+=data[i*4+2];sn++;}}
 const r0=sr/sn,g0=sg/sn,b0=sb/sn,y0=.299*r0+.587*g0+.114*b0,cb0=b0-y0,cr0=r0-y0;
 let fg=new Uint8Array(n);
 for(let i=0;i<n;i++){const r=data[i*4],g=data[i*4+1],b=data[i*4+2],y=.299*r+.587*g+.114*b;fg[i]=Math.hypot(b-y-cb0,r-y-cr0,.5*(y-y0))>=tol?1:0;}
 if(close>0)fg=erodeMask(dilateMask(fg,w,h,close),w,h,close);
 // paper = largest background component; other background pockets are enclosed by objects
 const bgm=new Uint8Array(n);for(let i=0;i<n;i++)bgm[i]=fg[i]?0:255;
 const bl=labelComponents(bgm,w,h,0,1,0);if(!bl.comps.length)return {alpha:new Uint8Array(n),crop:null,count:0};
 const paper=bl.comps.reduce((a,b)=>b.area>a.area?b:a);
 const mx=Math.round(w*.01),my=Math.round(h*.01),crop=discardBorder?{x:paper.minX+mx,y:paper.minY+my,w:paper.maxX-paper.minX+1-2*mx,h:paper.maxY-paper.minY+1-2*my}:null;
 let solid=new Uint8Array(n);for(let i=0;i<n;i++)solid[i]=bl.labels[i]===paper.id?0:1;if(open>0)solid=dilateMask(erodeMask(solid,w,h,open),w,h,open);let seam=null;if(split>0){seam=splitSeams(solid,w,h,split);for(let i=0;i<n;i++)if(seam[i])solid[i]=0;}for(let i=0;i<n;i++)solid[i]=solid[i]?255:0;
 const fl=labelComponents(solid,w,h,0,1,0),keep=new Uint8Array(fl.comps.length+1);let count=0;
 for(const c of fl.comps){if(discardBorder){const out=c.maxX<crop.x||c.minX>=crop.x+crop.w||c.maxY<crop.y||c.minY>=crop.y+crop.h,touch=c.minX<=crop.x+1||c.minY<=crop.y+1||c.maxX>=crop.x+crop.w-2||c.maxY>=crop.y+crop.h-2;if(out||touch)continue;}keep[c.id]=1;count++;}
 const bin=new Uint8Array(n);for(let i=0;i<n;i++)bin[i]=keep[fl.labels[i]]?255:0;
 const alpha=new Uint8Array(n);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,k=0;for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=h)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<0||xx>=w)continue;s+=bin[yy*w+xx];k++;}}alpha[y*w+x]=s/k;}
 if(seam)for(let i=0;i<n;i++)if(seam[i])alpha[i]=0;
 return {alpha,crop,count};
}
