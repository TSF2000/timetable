import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  CLASS_KINDS,
  CLASS_KIND_LABELS,
  FORMAT_LABELS,
  LESSON_FORMATS,
  PAYMENT_METHODS,
  STAGES,
  STAGE_LABELS,
  SUBJECTS,
  SUBJECT_LABELS,
  type ClassKind,
  type LessonFormat,
  type Stage,
  type Subject,
} from '@timetable/shared';
import type { Student } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { Button, Field, Input, Modal, Select, cn } from '../../components/ui';
import { STUDENT_STYLES, hashStudentStyle } from './studentStyles';

interface PriceRow {
  key: string;
  subject: Subject;
  format: LessonFormat | '';
  classKind: ClassKind | '';
  price: string;
}

let keySeed = 0;

// crypto.randomUUID 仅在安全上下文（https / localhost）可用，
// 经 natapp 等 http 域名访问时需要降级，否则生成 key 时会抛错导致白屏
function newKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  keySeed += 1;
  return `price-${Date.now().toString(36)}-${keySeed}-${Math.random().toString(36).slice(2, 10)}`;
}

function newRow(): PriceRow {
  return {
    key: newKey(),
    subject: 'vocabulary',
    format: '',
    classKind: '',
    price: '0',
  };
}

function rowsFromStudent(student: Student | null): PriceRow[] {
  if (!student) return [];
  return student.prices.map((price) => ({
    key: newKey(),
    subject: price.subject,
    format: price.format ?? '',
    classKind: price.classKind ?? '',
    price: String(price.price),
  }));
}

export function StudentForm({
  open,
  student,
  onClose,
}: {
  open: boolean;
  student: Student | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [stage, setStage] = useState<Stage>('junior1');
  const [pricePerHour, setPricePerHour] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<string>('微信');
  const [style, setStyle] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [rows, setRows] = useState<PriceRow[]>([]);

  useEffect(() => {
    if (!open) return;
    setName(student?.name ?? '');
    setStage(student?.stage ?? 'junior1');
    setPricePerHour(String(student?.pricePerHour ?? 0));
    setPaymentMethod(student?.paymentMethod ?? '微信');
    setStyle(student?.style ?? null);
    setNote(student?.note ?? '');
    setRows(rowsFromStudent(student));
  }, [open, student]);

  const mutation = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = {
        name: name.trim(),
        stage,
        pricePerHour: Number(pricePerHour) || 0,
        paymentMethod,
        note: note.trim(),
      };
      // 老数据保持 null：只有用户手动选过色块才写入 style
      if (style !== null) body.style = style;
      if (!student) {
        return api('/api/students', { method: 'POST', body: JSON.stringify(body) });
      }
      await api(`/api/students/${student.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      await api(`/api/students/${student.id}/prices`, {
        method: 'PUT',
        body: JSON.stringify({
          prices: rows.map((row) => ({
            subject: row.subject,
            format: row.format || null,
            classKind: row.classKind || null,
            price: Number(row.price) || 0,
          })),
        }),
      });
      return null;
    },
    onSuccess: () => {
      toast.success(student ? '学生资料已更新' : '学生已添加');
      void queryClient.invalidateQueries({ queryKey: ['students'] });
      void queryClient.invalidateQueries({ queryKey: ['student'] });
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const updateRow = (key: string, patch: Partial<PriceRow>) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const validatePrices = (): boolean => {
    const seen = new Set<string>();
    for (const row of rows) {
      const key = `${row.subject}|${row.format}|${row.classKind}`;
      if (seen.has(key)) {
        toast.error('价目表存在重复的课程类型');
        return false;
      }
      seen.add(key);
    }
    return true;
  };

  const autoStyle = student && style === null ? hashStudentStyle(student.id) : null;

  return (
    <Modal
      open={open}
      title={student ? '编辑学生' : '新增学生'}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            取消
          </Button>
          <Button
            onClick={() => {
              if (!name.trim()) {
                toast.error('请填写学生姓名');
                return;
              }
              if (student && !validatePrices()) return;
              mutation.mutate();
            }}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? '保存中…' : '保存'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="姓名">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="张三" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="阶段">
            <Select value={stage} onChange={(event) => setStage(event.target.value as Stage)}>
              {STAGES.map((value) => (
                <option key={value} value={value}>
                  {STAGE_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="默认时薪（元/小时）">
            <Input
              type="number"
              min={0}
              step="0.01"
              value={pricePerHour}
              onChange={(event) => setPricePerHour(event.target.value)}
            />
          </Field>
        </div>
        <Field label="默认收款方式">
          <Select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
            {PAYMENT_METHODS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="课程块风格">
          <div className="flex flex-wrap gap-2">
            {STUDENT_STYLES.map((item) => {
              const active = style === item.id;
              const derived = autoStyle === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={`选择${item.label}风格`}
                  aria-pressed={active}
                  onClick={() => setStyle(item.id)}
                  className={cn(
                    'h-9 w-9 rounded-lg border border-slate-200 transition hover:scale-105',
                    active && 'ring-2 ring-brand-ink ring-offset-2',
                    derived && 'outline-dashed outline-2 outline-offset-2 outline-slate-400',
                  )}
                  style={{
                    backgroundColor: item.backgroundColor,
                    backgroundImage: item.backgroundImage,
                  }}
                />
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400">
            {style !== null
              ? '已固定该颜色，课表按它显示。'
              : student
                ? '当前按学生 ID 自动匹配（虚线框），点击色块可固定保存。'
                : '未选择，保存后随机分配一种并保存。'}
          </p>
        </Field>
        <Field label="备注">
          <textarea
            className="min-h-20 w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-ink focus:ring-2 focus:ring-brand-fill"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
          />
        </Field>

        <div className="rounded-xl border border-slate-200 p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-700">例外价目表（元/小时）</p>
              <p className="text-[11px] text-slate-400">可选；没有匹配条目时回退到默认时薪</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={!student}
              onClick={() => setRows((prev) => [...prev, newRow()])}
            >
              <Plus size={14} /> 添加
            </Button>
          </div>

          {!student ? (
            <p className="mt-2 text-[11px] text-slate-400">创建学生后可在编辑页添加例外价。</p>
          ) : rows.length === 0 ? (
            <p className="mt-2 text-[11px] text-slate-400">暂未添加例外价，全部使用默认时薪。</p>
          ) : (
            <div className="mt-2 flex flex-col gap-2">
              {rows.map((row) => (
                <div key={row.key} className="rounded-lg border border-slate-200 p-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <Select
                      value={row.subject}
                      onChange={(event) => updateRow(row.key, { subject: event.target.value as Subject })}
                    >
                      {SUBJECTS.map((value) => (
                        <option key={value} value={value}>
                          {SUBJECT_LABELS[value]}
                        </option>
                      ))}
                    </Select>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={row.price}
                      onChange={(event) => updateRow(row.key, { price: event.target.value })}
                      placeholder="时薪"
                    />
                    <Select
                      value={row.format}
                      onChange={(event) =>
                        updateRow(row.key, {
                          format: event.target.value as LessonFormat | '',
                          classKind: event.target.value ? row.classKind : '',
                        })
                      }
                    >
                      <option value="">科目级（不限形式）</option>
                      {LESSON_FORMATS.map((value) => (
                        <option key={value} value={value}>
                          {FORMAT_LABELS[value]}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={row.classKind}
                      disabled={!row.format}
                      onChange={(event) =>
                        updateRow(row.key, { classKind: event.target.value as ClassKind | '' })
                      }
                    >
                      <option value="">形式级（不限班型）</option>
                      {CLASS_KINDS.map((value) => (
                        <option key={value} value={value}>
                          {CLASS_KIND_LABELS[value]}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="mt-1 flex justify-end">
                    <button
                      type="button"
                      className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                      title="删除该价格"
                      onClick={() => setRows((prev) => prev.filter((item) => item.key !== row.key))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="mt-2 text-[11px] text-slate-400">
            匹配顺序：科目+形式+班型 → 科目+形式 → 科目 → 默认时薪。修改时薪只影响之后新建的课程。
          </p>
        </div>
      </div>
    </Modal>
  );
}
