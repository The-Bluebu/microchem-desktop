// Bound non-settling IPC as well as the provider's separate transport timeout.
export async function providerStep<T>(request:()=>Promise<T>,controller:AbortController,ms:number){
 const {signal}=controller
 signal.throwIfAborted()
 const timer=setTimeout(()=>controller.abort('deadline'),ms)
 let stop:()=>void=()=>{}
 const interrupted=new Promise<never>((_,reject)=>{
  stop=()=>reject(new Error('interrupted'))
  signal.addEventListener('abort',stop,{once:true})
 })
 try{return await Promise.race([request(),interrupted])}
 finally{clearTimeout(timer);signal.removeEventListener('abort',stop)}
}
