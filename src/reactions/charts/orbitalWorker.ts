import {fieldGrid,orbital} from './orbital'
self.onmessage=e=>{
 try{
  const result=fieldGrid(orbital.parse(e.data.q),e.data.text)
  self.postMessage({result},{transfer:[result.data.buffer]})
 }catch(err){self.postMessage({error:String(err)})}
}
