import type { LessonTemplate } from '../schema/lessonSchema'

export function TemplateThumbnail({ template }: { template: LessonTemplate }) {
  const atomCount = template.id === 'carbon-allotropes' ? 9 : template.entityIds.length === 1 ? 5 : template.entityIds.length * 3
  return (
    <div className="template-thumbnail" style={{ '--accent': template.accent } as React.CSSProperties} aria-hidden="true">
      <div className="thumb-grid" />
      <div className={`thumb-molecule ${template.id}`}>
        {Array.from({ length: atomCount }).map((_, index) => <i key={index} style={{ '--i': index } as React.CSSProperties} />)}
      </div>
      <span>{template.entityIds.length > 1 ? '对比演示' : template.category}</span>
    </div>
  )
}
