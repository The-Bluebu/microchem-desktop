import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, FolderPlus, Pencil } from 'lucide-react'
import type { SceneCommand, SceneDocument } from '../core'

type Group = SceneDocument['groups'][number]
type GroupDraft = { id: string; title: string; parentId?: string; original?: Group }

function byParent<Item>(items: readonly Item[], parentOf: (item: Item) => string | undefined) {
  const index = new Map<string | undefined, Item[]>()
  for (const item of items) {
    const parentId = parentOf(item)
    const siblings = index.get(parentId)
    if (siblings) siblings.push(item)
    else index.set(parentId, [item])
  }
  return index
}

export function SceneTree({ scene, selectedId, onSelect, onCommand }: {
  scene: SceneDocument
  selectedId?: string | null
  onSelect: (id: string) => void
  onCommand: (command: SceneCommand) => boolean | void
}) {
  const [draft, setDraft] = useState<GroupDraft | null>(null)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [error, setError] = useState('')
  const groupChildren = byParent(scene.groups, (group) => group.parentId)
  const groupStructures = byParent(scene.structures, (structure) => structure.groupId)
  const groupsById = new Map(scene.groups.map((group) => [group.id, group]))

  function describeGroup(group: Group): string {
    const parent = group.parentId ? groupsById.get(group.parentId) : undefined
    return parent ? describeGroup(parent) + ' / ' + group.title : group.title
  }

  function containsGroup(group: Group, targetId: string): boolean {
    let current: Group | undefined = group
    while (current) {
      if (current.id === targetId) return true
      current = current.parentId ? groupsById.get(current.parentId) : undefined
    }
    return false
  }

  function send(command: SceneCommand) {
    if (onCommand(command) === false) {
      setError('操作未保存。可重试或调整当前内容。')
      return false
    }
    setError('')
    return true
  }

  function startGroup(group?: Group) {
    setDraft(group ? { ...group, original: group } : { id: crypto.randomUUID(), title: '' })
    setError('')
  }

  function saveGroup(value: GroupDraft) {
    if (!value.title.trim()) {
      setError('请输入分组名称。')
      return
    }
    const current = groupsById.get(value.id)
    if (value.original && (!current || current.title !== value.original.title || current.parentId !== value.original.parentId)) {
      setError('该分组已在编辑期间变化。可将当前名称保存为新分组。')
      return
    }
    if (value.parentId && !groupsById.has(value.parentId)) {
      setError('上级分组已不存在。请选择另一个位置。')
      return
    }
    if (send({ type: 'group.upsert', group: {
      id: value.id, title: value.title, parentId: value.parentId, visible: current?.visible ?? true,
    } })) {
      setDraft(null)
      setCollapsed((groups) => groups.filter((id) => id !== value.parentId))
    }
  }

  function branch(parentId?: string, depth = 0, ancestorVisible = true): ReactNode {
    const groups = groupChildren.get(parentId) ?? []
    const structures = groupStructures.get(parentId) ?? []
    if (!groups.length && !structures.length) return null
    const indent = Math.min(depth, 5) * 8
    return (
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {groups.map((group) => {
          const open = !collapsed.includes(group.id)
          const visible = ancestorVisible && group.visible
          return (
            <li key={group.id}>
              <div className="mc-tree-item" style={{ marginInlineStart: indent }}>
                <button type="button" aria-expanded={open} title={group.title} onClick={() => setCollapsed((ids) =>
                  open ? [...ids, group.id] : ids.filter((id) => id !== group.id))}>
                  {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
                  <span>{group.title}</span>
                </button>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <input aria-label={'显示分组 ' + group.title} title={ancestorVisible ? '显示分组' : '上级分组当前隐藏'}
                    type="checkbox" checked={group.visible} onChange={(event) => send({
                      type: 'group.upsert', group: { ...group, visible: event.currentTarget.checked },
                    })} />
                  <button type="button" aria-label={'编辑分组 ' + group.title} title="编辑或解散分组" disabled={draft !== null}
                    onClick={() => startGroup(group)}><Pencil size={13} aria-hidden="true" /></button>
                </div>
              </div>
              {open && branch(group.id, depth + 1, visible)}
            </li>
          )
        })}
        {structures.map((structure) => (
          <li key={structure.id} style={{ marginInlineStart: indent }}>
            <div className="mc-tree-item" data-current={selectedId === structure.id}>
              <button type="button" aria-current={selectedId === structure.id || undefined}
                onClick={() => onSelect(structure.id)} title={structure.title}>{structure.title}</button>
              <input aria-label={'显示 ' + structure.title} title={ancestorVisible ? '显示结构' : '所属分组当前隐藏'} type="checkbox"
                checked={structure.visible} onChange={(event) => send({
                  type: 'structure.update', id: structure.id, changes: { visible: event.currentTarget.checked },
                })} />
            </div>
            {selectedId === structure.id && scene.groups.length > 0 && (
              <div className="mc-tree-item">
                <select aria-label={'移动 ' + structure.title + ' 到分组'} value={structure.groupId ?? ''} onChange={(event) => {
                  const groupId = event.currentTarget.value || undefined
                  if (send({ type: 'structure.update', id: structure.id, changes: { groupId } }) && groupId) {
                    setCollapsed((ids) => ids.filter((id) => {
                      const targetGroup = groupsById.get(groupId)
                      return !targetGroup || !containsGroup(targetGroup, id)
                    }))
                  }
                }}>
                  <option value="">不分组</option>
                  {scene.groups.map((group) => <option key={group.id} value={group.id}>{describeGroup(group)}</option>)}
                </select>
              </div>
            )}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <section aria-label="场景结构与分组">
      <div className="mc-tree-item">
        <button type="button" disabled={draft !== null || scene.groups.length >= 100} onClick={() => startGroup()}>
          <FolderPlus size={16} aria-hidden="true" />新建分组
        </button>
      </div>
      {draft && (
        <form className="mc-record" style={{ display: 'grid', gap: 6, margin: '5px 9px' }}
          aria-label={draft.original ? '编辑分组' : '新建分组'} onSubmit={(event) => { event.preventDefault(); saveGroup(draft) }}>
          <input aria-label="分组名称" placeholder="分组名称" maxLength={160} value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.currentTarget.value })} />
          <select aria-label="上级分组" value={draft.parentId ?? ''} onChange={(event) =>
            setDraft({ ...draft, parentId: event.currentTarget.value || undefined })}>
            <option value="">场景顶层</option>
            {scene.groups.filter((group) => !containsGroup(group, draft.id)).map((group) =>
              <option key={group.id} value={group.id}>{describeGroup(group)}</option>)}
          </select>
          <div className="mc-toolbar">
            <button type="submit">保存分组</button>
            <button type="button" onClick={() => { setDraft(null); setError('') }}>取消</button>
            {draft.original && groupsById.has(draft.id) && <button type="button" title="成员和子分组会移至上一级"
              onClick={() => { if (send({ type: 'group.remove', id: draft.id })) setDraft(null) }}>解散分组</button>}
            {draft.original && error && <button type="button" onClick={() => {
              setDraft({ id: crypto.randomUUID(), title: draft.title, parentId: draft.parentId })
              setError('')
            }}>转为新分组</button>}
          </div>
        </form>
      )}
      {error && <p role="alert" style={{ margin: '6px 9px' }}>{error}</p>}
      {!scene.structures.length && !scene.groups.length && <p className="mc-muted" style={{ margin: 12 }}>工程还没有结构。</p>}
      {branch()}
    </section>
  )
}
