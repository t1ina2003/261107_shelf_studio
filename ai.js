// On-device background removal. The RMBG-1.4 model (quantised, ~44 MB) is fetched once
// from the Hugging Face hub, cached by the browser, and runs locally via ONNX/WASM.
// Photos never leave the device.
const LIB='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2';
const MODEL='briaai/RMBG-1.4';
const PRE={do_normalize:true,do_pad:false,do_rescale:true,do_resize:true,image_mean:[.5,.5,.5],feature_extractor_type:'ImageFeatureExtractor',image_std:[1,1,1],resample:2,rescale_factor:1/255,size:{width:1024,height:1024}};
let loading=null,onProgress=()=>{};
function load(){
 if(!loading)loading=(async()=>{
  const T=await import(LIB);T.env.allowLocalModels=false;
  const model=await T.AutoModel.from_pretrained(MODEL,{config:{model_type:'custom'},dtype:'q8',progress_callback:p=>onProgress(p)});
  const processor=await T.AutoProcessor.from_pretrained(MODEL,{config:PRE});
  return {T,model,processor};
 })().catch(e=>{loading=null;throw e;});
 return loading;
}
// canvas -> {data:Uint8Array alpha 0..255, width, height}
export async function segment(canvas,progress){
 onProgress=progress||(()=>{});
 const {T,model,processor}=await load();
 const blob=await new Promise(r=>canvas.toBlob(r,'image/png')),url=URL.createObjectURL(blob);
 try{
  const image=await T.RawImage.fromURL(url),{pixel_values}=await processor(image),{output}=await model({input:pixel_values});
  const mask=await T.RawImage.fromTensor(output[0].mul(255).to('uint8')).resize(image.width,image.height);
  return {data:mask.data,width:image.width,height:image.height};
 }finally{URL.revokeObjectURL(url);}
}
