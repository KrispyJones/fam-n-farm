const assets=['worker.mjs','transformers.min.js','ort-wasm-simd.wasm','ort-wasm.wasm',
 ...['config.json','tokenizer.json','tokenizer_config.json','onnx/model_quantized.onnx'].map(f=>'Xenova/all-MiniLM-L6-v2/'+f),
 ...['config.json','tokenizer.json','tokenizer_config.json','generation_config.json','preprocessor_config.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx'].map(f=>'Xenova/whisper-tiny.en/'+f)]
export function localInterpreter(root){
 const base=new URL(root,document.baseURI).href
 const jobs=new Map()
 let worker,serial=0,ready
 function close(){
   worker?.terminate();worker=null;ready=null
   for(const job of jobs.values())job.reject(Error('Local engine stopped'))
   jobs.clear()
 }
 function request(op,value){
   return new Promise((resolve,reject)=>{
     const id=++serial
     jobs.set(id,{resolve,reject})
     worker.postMessage({id,op,value},op==='speech'?[value.buffer]:[])
   })
 }
 async function open(progress){
   const cache=await caches.open('amp-local-v1')
   for(const [i,path] of assets.entries()){
     const url=base+path
     if(!(await cache.match(url))){
       const response=await fetch(url,{credentials:'omit',mode:'same-origin'})
       if(!response.ok||response.headers.get('content-type')?.includes('text/html'))throw Error('Missing pack file')
       await cache.put(url,response)
     }
     progress?.(i+1,assets.length)
   }
   const src=await (await cache.match(base+'worker.mjs')).text()
   const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}))
   worker=new Worker(url,{type:'module'})
   URL.revokeObjectURL(url)
   worker.onerror=close
   worker.onmessage=({data:{id,error,result}})=>{
     const job=jobs.get(id)
     jobs.delete(id)
     if(error)job?.reject(Error(error))
     else job?.resolve(result)
   }
   await request('setup',base)
 }
 function enable(progress){
   if(!ready)ready=open(progress).catch(e=>{close();throw e})
   return ready
 }
 return {enable,close,
   async transcribe(samples){await enable();return request('speech',samples)},
   async rank(strings){await enable();return request('rank',strings)}
 }
}
