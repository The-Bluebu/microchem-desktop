import {table} from './plots'
self.onmessage = (event: MessageEvent<string>) => {
  try { self.postMessage({ p: table(event.data) }) }
  catch (error) { self.postMessage({ error: String(error) }) }
}
