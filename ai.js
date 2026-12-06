// On-device segmentation. Models are fetched once from the Hugging Face hub, cached by
// the browser, and run locally via ONNX/WASM. Photos never leave the device.
const LIB='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2';
const RMBG_PRE={do_normalize:true,do_pad:false,do_rescale:true,do_resize:true,image_mean:[.5,.5,.5],feature_extractor_type:'ImageFeatureExtractor',image_std:[1,1,1],resample:2,rescale_factor:1/255,size:{width:1024,height:1024}};
let libPromise=null,onProgress=()=>{};const loaded={};
const lib=()=>libPromise||(libPromise=import(LIB).then(T=>{T.env.allowLocalModels=false;return T;}).catch(e=>{libPromise=null;throw e;}));
const progress=p=>onProgress(p);
function cached(key,make){return loaded[key]||(loaded[key]=make().catch(e=>{delete loaded[key];throw e;}));}
const canvasURL=async c=>URL.createObjectURL(await new Promise(r=>c.toBlob(r,'image/png')));
// Salient-object matting: canvas -> {data:Uint8Array alpha, width, height}
export async function segment(canvas,cb){
 onProgress=cb||(()=>{});const T=await lib();
 const k=await cached('rmbg',async()=>{const id='briaai/RMBG-1.4';return {m:await T.AutoModel.from_pretrained(id,{config:{model_type:'custom'},dtype:'q8',progress_callback:progress}),p:await T.AutoProcessor.from_pretrained(id,{config:RMBG_PRE})};});
 const url=await canvasURL(canvas);
 try{
  const image=await T.RawImage.fromURL(url),{pixel_values}=await k.p(image),{output}=await k.m({input:pixel_values}),t=output[0].mul(255).to('uint8');
  const mask=await T.RawImage.fromTensor(t).resize(image.width,image.height);
  return {data:mask.data,width:image.width,height:image.height};
 }finally{URL.revokeObjectURL(url);}
}
// Tap-to-cut with SlimSAM. prepare() encodes the image once; cut() is then fast.
export async function prepareSam(canvas,cb){
 onProgress=cb||(()=>{});const T=await lib(),id='Xenova/slimsam-77-uniform';
 const k=await cached('sam',async()=>({m:await T.SamModel.from_pretrained(id,{dtype:'q8',progress_callback:progress}),p:await T.AutoProcessor.from_pretrained(id)}));
 const url=await canvasURL(canvas);
 try{const image=await T.RawImage.fromURL(url),inputs=await k.p(image);return {T,k,image,embeddings:await k.m.get_image_embeddings(inputs)};}
 finally{URL.revokeObjectURL(url);}
}
// points: [[x,y,label]] in image pixels, label 1 = object, 0 = background
export async function cutSam(ctx,points){
 const {T,k,image,embeddings}=ctx,inputs=await k.p(image,{input_points:[points.map(p=>[p[0],p[1]])],input_labels:[points.map(p=>p[2])]});
 const out=await k.m({...embeddings,input_points:inputs.input_points,input_labels:inputs.input_labels});
 const masks=await k.p.post_process_masks(out.pred_masks,inputs.original_sizes,inputs.reshaped_input_sizes),scores=out.iou_scores.data;
 let best=0;for(let i=1;i<scores.length;i++)if(scores[i]>scores[best])best=i;
 const m=masks[0],n=image.width*image.height,data=new Uint8Array(n);
 for(let i=0;i<n;i++)data[i]=m.data[best*n+i]?255:0;
 return {data,width:image.width,height:image.height};
}
