import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props { children: ReactNode }
interface State { error: Error | null }

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State { return { error } }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MicroChemistry render failure', error, info)
  }

  render() {
    if (!this.state.error) return this.props.children
    return <main className="app-error-boundary" role="alert" data-testid="app-error-boundary">
      <span>RECOVERY MODE</span>
      <h1>页面暂时未能加载</h1>
      <p>检测到浏览器中的页面代码或离线缓存与当前版本不一致。可以安全清理本站缓存后重新进入；学习进度会由新版读取器修复。</p>
      <code>{this.state.error.message}</code>
      <div>
        <button onClick={() => window.location.reload()}>重新加载</button>
        <button onClick={() => window.location.assign('/reset-stage5-workbench.html')}>清理离线缓存并恢复</button>
      </div>
    </main>
  }
}
