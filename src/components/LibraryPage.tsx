import { Search, ShieldCheck, WifiOff, ChevronRight, Atom, ClipboardEdit, Database, Boxes, Layers3, Network, Orbit, ScanLine, BookOpen, FlaskConical, PlayCircle, ListChecks, Wrench } from 'lucide-react'
import { useMemo, useState } from 'react'
import { categories, filterTemplates, templates, templateDiagnostics } from '../data/templates'
import type { LessonTemplate } from '../schema/lessonSchema'

interface LibraryPageProps { onOpen: (template: LessonTemplate) => void; onCreate: () => void; onStudentLab: () => void; onTeacherTasks: () => void; onCatalog: () => void; onWorkbench: () => void; onScientific: (restore?: boolean) => void }

const workbenchModules = [
  { id: 'molecular-geometry', icon: Orbit, number: '01', title: '分子空间结构推演器', question: '从电子域推到构型、键角与极性', example: 'NH₃ · H₂O · CO₂' },
  { id: 'unit-cell', icon: Boxes, number: '02', title: '晶胞拆解器', question: '复制、共享、均摊并推出化学式', example: 'NaCl · CsCl · FCC' },
  { id: 'crystal-packing', icon: Layers3, number: '03', title: '晶体堆积模拟器', question: '逐层回答“第二层压在哪里”', example: 'FCC · HCP · BCC' },
  { id: 'organic-geometry', icon: ScanLine, number: '04', title: '有机空间几何分析器', question: '区分必然共面与当前构象', example: '乙烯 · 乙炔 · 1,3-丁二烯' },
  { id: 'structure-property', icon: Network, number: '05', title: '结构—性质因果图', question: '逐节点建立有条件的因果链', example: 'H₂O · 金刚石/石墨 · NaCl' },
]

export function LibraryPage({ onOpen, onCreate, onStudentLab, onTeacherTasks, onCatalog, onWorkbench, onScientific }: LibraryPageProps) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>('全部')
  const [hasRecent] = useState(() => {
    try { return localStorage.getItem('microchem:project-recovery:v1') !== null }
    catch { return false }
  })
  const visible = useMemo(() => filterTemplates(templates, query, category), [query, category])
  return (
    <main className="library-page">
      <header className="resource-heading">
        <div><h1>教学资源</h1><span><WifiOff size={14} /> 核心课程可离线</span></div>
        <form role="search" onSubmit={event => {
          event.preventDefault()
          document.getElementById('templates')?.scrollIntoView({ block: 'start' })
          document.getElementById('template-title')?.focus({ preventScroll: true })
        }}>
          <Search size={18} />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索分步演示、分子式或知识点" aria-label="搜索教学模板" />
          <button aria-label="查看匹配的教学模板"><ChevronRight size={18} /></button>
        </form>
      </header>
      <nav className="resource-access" aria-label="常用工具">
        <div className="home-project-actions">
          <button onClick={() => { window.location.hash = '#/reactions/textbooks' }}>按课本上课 <BookOpen /></button>
          <button onClick={() => { window.location.hash = '#/reactions' }}>反应可视化 <FlaskConical /></button>
          <button onClick={() => { window.location.hash = '#/reactions/jiangsu' }}>江苏专题 <Layers3 /></button>
          <button onClick={onCatalog}>微观结构 <Atom /></button>
          <button onClick={() => onScientific()}>打开科学工作台 <Boxes /></button>
          {hasRecent && <button onClick={() => onScientific(true)}>继续最近工程 <ChevronRight /></button>}
          <button onClick={onWorkbench}>开始一节可判定课程 <PlayCircle /></button>
        </div>
        <div className="resource-links">
          <a href="#student-actions">学生练习</a><a href="#teacher-actions">教师工具</a><a href="#resource-actions">结构资料</a><a href="#templates">分步演示</a>
        </div>
      </nav>

      <section className="role-task-hub" aria-label="按用户任务进入"><div id="student-actions"><span>学生</span><h2>学习与练习</h2><div><button onClick={onWorkbench}><PlayCircle /> 开始学习<small>预测、观察与解释</small></button><button onClick={onWorkbench}><BookOpen /> 继续上次<small>恢复当前设备进度</small></button><button aria-label="学生实验室" onClick={onStudentLab}><ListChecks /> 专项练习<small>结构搭建与解释纠错</small></button><button aria-label="创建结构" onClick={onCreate}><Atom /> 自由搭建<small>校验后进入三维</small></button></div></div><div id="teacher-actions"><span>教师</span><h2>演示、编写与审核</h2><div><button onClick={onWorkbench}><Orbit /> 课堂演示<small>分步展示空间模型</small></button><button onClick={() => { window.location.hash = '#/workbench/molecular-geometry/vsepr-nh3/lesson-nh3-polarity/edit' }}><ClipboardEdit /> 课程编辑<small>编辑步骤与学生预览</small></button><button aria-label="教师任务" onClick={onTeacherTasks}><ListChecks /> 任务编辑<small>设置结构练习</small></button><button onClick={onCatalog}><ShieldCheck /> 审核队列<small>来源与审核状态</small></button></div></div><div id="resource-actions"><span>资料与工具</span><h2>结构与数据</h2><div><button onClick={onCatalog}><Database /> 结构资料库<small>来源、版本与许可</small></button><button onClick={onCreate}><Wrench /> 创建 / 导入结构<small>本地校验与素材导出</small></button></div></div></section>

      <section className="workbench-module-section" aria-labelledby="workbench-modules-title"><div className="section-heading"><div><span>推理课程</span><h2 id="workbench-modules-title">从典型课堂问题开始</h2></div><p>5 个推理模块 · 支持自由探索</p></div><div className="workbench-module-grid">{workbenchModules.map(({ id, icon: Icon, number, title, question, example }) => <article key={id}><span>{number}</span><Icon /><h3>{title}</h3><p>{question}</p><small>{example}</small><button onClick={() => { window.location.hash = `#/workbench/${id}` }}>查看模块 <ChevronRight /></button></article>)}</div></section>

      <section className="library" id="templates" aria-labelledby="template-title">
        <div className="demo-heading">
          <h2 id="template-title" tabIndex={-1}>课堂分步演示</h2>
          <span>选择一个知识点开始</span>
          <select aria-label="模板分类" value={category} onChange={event => setCategory(event.target.value)}>
            {categories.map(item => <option key={item} value={item}>{item === '全部' ? '全部分类' : item}</option>)}
          </select>
        </div>
        {templateDiagnostics.length > 0 && (
          <div className="diagnostic-banner" role="alert"><b>模板诊断</b>{templateDiagnostics.map((item) => <span key={`${item.templateId}-${item.field}`}>{item.templateId} · {item.field}：{item.message}</span>)}</div>
        )}
        {visible.length > 0 ? (
          <ul className="demo-list">
            {visible.map(template => (
              <li key={template.id}>
                <button onClick={() => onOpen(template)} aria-label={`打开模板：${template.title}`}>
                  <PlayCircle size={20} aria-hidden />
                  <strong>{template.title}{template.contentOrigin === 'user' && ' · 用户自建待审核'}</strong>
                  <span>{template.steps.length} 步 · 约 {template.durationMinutes} 分钟</span>
                  <ChevronRight size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-state"><span>∴</span><h3>暂时没有找到匹配模板</h3><p>试试分子式“CH₄”、知识点“键角”，或清除分类筛选。</p><button onClick={() => { setQuery(''); setCategory('全部') }}>查看全部模板</button></div>
        )}
        <details id="guide" className="demo-guide">
          <summary>演示快捷键</summary>
          <p>演示时可随时旋转、缩放。<span><kbd>空格</kbd> 播放</span><span><kbd>方向键</kbd> 换步</span><span><kbd>R</kbd> 重置视角</span><span><kbd>L</kbd> 切换标签</span></p>
        </details>
      </section>
      <footer><span>高中化学结构认知工作台</span><span>结构来源与课程审核状态请在详情中查看。</span></footer>
    </main>
  )
}
