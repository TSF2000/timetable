export interface StudentStyle {
  id: number;
  label: string;
  backgroundColor: string;
  backgroundImage?: string;
}

/**
 * 0–5：青绿纯色由浅到深。
 * 6–11：浅色格纹，全部用 CSS 渐变模拟，不依赖图片。
 * 所有底色保持足够浅，配合深色文字。
 */
export const STUDENT_STYLES: StudentStyle[] = [
  { id: 0, label: '青绿 1', backgroundColor: '#e9fcfb' },
  { id: 1, label: '青绿 2', backgroundColor: '#d2f8f4' },
  { id: 2, label: '青绿 3', backgroundColor: '#b2f2ec' },
  { id: 3, label: '青绿 4', backgroundColor: '#8be9e1' },
  { id: 4, label: '青绿 5', backgroundColor: '#5dddd4' },
  { id: 5, label: '青绿 6', backgroundColor: '#2bcec4' },
  {
    id: 6,
    label: '细格',
    backgroundColor: '#e6f8f5',
    backgroundImage:
      'repeating-linear-gradient(0deg, rgba(13,148,136,0.28) 0 1px, transparent 1px 12px), repeating-linear-gradient(90deg, rgba(13,148,136,0.28) 0 1px, transparent 1px 12px)',
  },
  {
    id: 7,
    label: '大窗格',
    backgroundColor: '#eefaf7',
    backgroundImage:
      'repeating-linear-gradient(0deg, rgba(15,118,110,0.32) 0 2px, transparent 2px 16px), repeating-linear-gradient(90deg, rgba(15,118,110,0.32) 0 2px, transparent 2px 16px)',
  },
  {
    id: 8,
    label: '维希格',
    backgroundColor: '#dff5f0',
    backgroundImage:
      'repeating-linear-gradient(0deg, rgba(20,184,166,0.18) 0 7px, transparent 7px 14px), repeating-linear-gradient(90deg, rgba(20,184,166,0.18) 0 7px, transparent 7px 14px), repeating-linear-gradient(0deg, rgba(255,255,255,0.55) 0 1px, transparent 1px 14px), repeating-linear-gradient(90deg, rgba(255,255,255,0.55) 0 1px, transparent 1px 14px)',
  },
  {
    id: 9,
    label: '细条纹',
    backgroundColor: '#f0f9f5',
    backgroundImage:
      'repeating-linear-gradient(90deg, rgba(13,148,136,0.2) 0 4px, transparent 4px 12px), repeating-linear-gradient(0deg, rgba(181,150,94,0.22) 0 1px, transparent 1px 12px)',
  },
  {
    id: 10,
    label: '宽条格',
    backgroundColor: '#e8f7f2',
    backgroundImage:
      'repeating-linear-gradient(90deg, rgba(15,118,110,0.22) 0 8px, rgba(255,255,255,0.35) 8px 16px), repeating-linear-gradient(0deg, rgba(15,118,110,0.18) 0 1px, transparent 1px 16px)',
  },
  {
    id: 11,
    label: '苏格兰格',
    backgroundColor: '#f2faf6',
    backgroundImage:
      'repeating-linear-gradient(90deg, rgba(13,148,136,0.24) 0 4px, transparent 4px 16px), repeating-linear-gradient(0deg, rgba(13,148,136,0.2) 0 4px, transparent 4px 16px), repeating-linear-gradient(90deg, rgba(181,150,94,0.18) 0 1px, transparent 1px 16px), repeating-linear-gradient(0deg, rgba(181,150,94,0.18) 0 1px, transparent 1px 16px)',
  },
];

/** 老数据没有 style 时，用学生 ID 做稳定哈希，保证每次渲染一致且不写库 */
export function hashStudentStyle(id: string): number {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % STUDENT_STYLES.length;
}

export function resolveStudentStyle(id?: string | null, style?: number | null): StudentStyle {
  if (typeof style === 'number' && Number.isInteger(style) && style >= 0 && style < STUDENT_STYLES.length) {
    return STUDENT_STYLES[style];
  }
  if (!id) return STUDENT_STYLES[0];
  return STUDENT_STYLES[hashStudentStyle(id)];
}
