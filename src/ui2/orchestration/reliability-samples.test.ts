import { describe, expect, it } from 'vitest';
type GeneralizationCase = { goal: string; check: string }

export const generalizationCases: GeneralizationCase[] = [
  {
    goal: '请给学生出一个判断可逆反应的思考题，先别公布答案。',
    check: '提问且未给答案',
  },
  {
    goal: '展示二氧化碳的球棍模型，测量一根碳氧键的长度。',
    check: '原生球棍和碳氧键长',
  },
  {
    goal: '给学生看金刚石晶胞，打开元素标记，从正上方俯视。',
    check: '晶胞、元素、俯视',
  },
  {
    goal: '打开氯化银沉淀的反应动画，播放并停在四分之一处。',
    check: '原生动画进度保持 25%',
  },
  {
    goal: '从公共数据库找出 Ibuprofen 的单一 S 构型 Dexibuprofen，画出它的三维结构并给出来源。',
    check: '核对 S 构型、数据库身份、构象、来源',
  },
  {
    goal: '请把内置的甲烷教学模板和搭建甲烷的练习合成一份可编辑的演示。',
    check: '模板步骤后有独立练习',
  },
];

describe('generalization cases reliability samples', () => {
  it('contains exactly six cases', () => {
    expect(generalizationCases).toHaveLength(6);
  });

  it('has six unique goals', () => {
    const goals = generalizationCases.map((item) => item.goal);
    expect(new Set(goals).size).toBe(6);
  });

  it('has non-empty goal and check strings for every case', () => {
    for (const item of generalizationCases) {
      expect(typeof item.goal).toBe('string');
      expect(item.goal.trim().length).toBeGreaterThan(0);
      expect(typeof item.check).toBe('string');
      expect(item.check.trim().length).toBeGreaterThan(0);
    }
  });
});
