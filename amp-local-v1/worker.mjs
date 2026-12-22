// Runs in a dedicated module worker. Only read installed assets.
let encoder,recognizer,base
async function setup(root){
 base=root
 const cache=await caches.open('amp-local-v1')
 self.fetch=async input=>{
   const url=new URL(typeof input==='string'?input:input.url||input,base)
   if(!url.href.startsWith(base))throw Error('Outside local model pack')
   return await cache.match(url.href)||new Response(null,{status:404})
 }
 const src=await (await fetch(base+'transformers.min.js')).arrayBuffer()
 const runtime=URL.createObjectURL(new Blob([src],{type:'text/javascript'}))
 const {pipeline,env}=await import(runtime)
 URL.revokeObjectURL(runtime)
 env.allowRemoteModels=false
 env.localModelPath=base
 env.useBrowserCache=false
 env.backends.onnx.wasm.numThreads=1
 env.backends.onnx.wasm.wasmPaths=base
 encoder=await pipeline('feature-extraction','Xenova/all-MiniLM-L6-v2')
 recognizer=await pipeline('automatic-speech-recognition','Xenova/whisper-tiny.en')
}
async function rank(strings){
 const vectors=await encoder(strings,{pooling:'mean',normalize:true})
 const [query,...choices]=vectors.tolist()
 return choices.map(v=>v.reduce((n,x,i)=>n+x*query[i],0))
}
self.onmessage=async({data:{id,op,value}})=>{
 try{
   let result
   if(op==='setup')await setup(value)
   else if(op==='speech')result=(await recognizer(value,{max_new_tokens:64,num_beams:1})).text.trim()
   else if(op==='rank')result=await rank(value)
   self.postMessage({id,result})
 }catch(e){self.postMessage({id,error:String(e.message).slice(0,180)})}
}
