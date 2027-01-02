import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Ketcher } from 'ketcher-core'
import { Editor, type ButtonsConfig } from 'ketcher-react'
import { StandaloneStructServiceProvider } from 'ketcher-standalone'
import 'ketcher-react/dist/index.css'

export interface KetcherPanelHandle {
  getMolfile: () => Promise<string>
  setStructure: (s:string)=>Promise<void>
  getReaction: ()=>Promise<string>
}

interface KetcherPanelProps { advanced: boolean; onDraftChange?: () => void }

const standalone = new StandaloneStructServiceProvider()
const SIMPLE_BUTTONS: ButtonsConfig = {
  analyse: { hidden: true }, recognize: { hidden: true }, miew: { hidden: true }, settings: { hidden: true },
  help: { hidden: true }, about: { hidden: true }, fullscreen: { hidden: true }, sgroup: { hidden: true },
  'reaction-plus': { hidden: true }, arrows: { hidden: true }, 'reaction-mapping-tools': { hidden: true },
  rgroup: { hidden: true }, shape: { hidden: true }, text: { hidden: true }, 'enhanced-stereo': { hidden: true },
  'create-monomer': { hidden: true },
}

const KetcherPanel = forwardRef<KetcherPanelHandle, KetcherPanelProps>(function KetcherPanel({ advanced, onDraftChange }, ref) {
  const ketcher = useRef<Ketcher | null>(null)
  const unsubscribe = useRef<(() => void) | undefined>(undefined)
  const [error, setError] = useState('')
  useEffect(() => () => unsubscribe.current?.(), [])
  useImperativeHandle(ref, () => ({
    setStructure: async s=>{if(!ketcher.current)throw Error('编辑器正在初始化');await ketcher.current.setMolecule(s)},
    getReaction: async ()=>{if(!ketcher.current)throw Error('编辑器正在初始化');return ketcher.current.getRxn()},
    getMolfile: async () => {
      if (!ketcher.current) throw new Error('二维编辑器仍在初始化，请稍候。')
      return ketcher.current.getMolfile()
    },
  }), [])
  return (
    <div className={`ketcher-frame ${advanced ? 'advanced' : 'simple'}`} data-testid="ketcher-editor">
      <Editor
        staticResourcesUrl="/"
        structServiceProvider={standalone}
        errorHandler={(message) => setError(message)}
        onInit={(instance) => {
          unsubscribe.current?.()
          ketcher.current = instance
          if (onDraftChange) {
            const changes = instance.editor.event.change
            changes.add(onDraftChange)
            unsubscribe.current = () => changes.remove(onDraftChange)
          }
        }}
        buttons={advanced ? undefined : SIMPLE_BUTTONS}
        disableMacromoleculesEditor
      />
      {error && <p className="inline-error" role="alert">二维编辑器：{error}</p>}
    </div>
  )
})

export default KetcherPanel
