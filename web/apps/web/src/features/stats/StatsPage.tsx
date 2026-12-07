import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import {
  CLASS_KINDS,
  CLASS_KIND_LABELS,
  FORMAT_LABELS,
  LESSON_FORMATS,
  LESSON_KINDS,
  LESSON_KIND_LABELS,
  STAGES,
  STAGE_LABELS,
  SUBJECTS,
  SUBJECT_LABELS,
  todayISO,
  type ClassKind,
  type LessonFormat,
  type LessonKind,
  type Stage,
  type Subject,
} from '@timetable/shared';
import type { StatsResponse, Student } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { Button, EmptyState, Field, Input, Select, Spinner } from '../../components/ui';
import { useMe } from '../auth/useAuth';

export function StatsPage() {
  const me = useMe();
  const tz = me.data?.user.timezone ?? 'Asia/Shanghai';
  const today = todayISO(tz);
  const [from, setFrom] = useState(DateTime.now().startOf('month').toISODate()!);
  const [to, setTo] = useState(today);
  const [studentId, setStudentId] = useState('');
  const [stage, setStage] = useState<Stage | ''>('');
  const [subject, setSubject] = useState<Subject | ''>('');
  const [kind, setKind] = useState<LessonKind | ''>('');
  const [format, setFormat] = useState<LessonFormat | ''>('');
  const [classKind, setClassKind] = useState<ClassKind | ''>('');

  const studentsQuery = useQuery({
    queryKey: ['students'],
    queryFn: () => api<{ students: Student[] }>('/api/students'),
  });

  const params = new URLSearchParams({ from, to });
  if (studentId) params.set('studentId', studentId);
  if (stage) params.set('stage', stage);
  if (subject) params.set('subject', subject);
  if (kind) params.set('kind', kind);
  if (format) params.set('format', format);
  if (classKind) params.set('classKind', classKind);

  const query = useQuery({
    queryKey: ['stats', params.toString()],
    queryFn: () => api<StatsResponse>(`/api/stats?${params.toString()}`),
    enabled: !!from && !!to,
  });

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">统计</h1>
        <p className="text-xs text-slate-500">只统计已上课程；收款仅受时间、学生、阶段筛选影响。</p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Field label="开始日期">
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </Field>
          <Field label="结束日期">
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </Field>
          <Field label="学生">
            <Select value={studentId} onChange={(event) => setStudentId(event.target.value)}>
              <option value="">全部学生</option>
              {(studentsQuery.data?.students ?? []).map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="阶段">
            <Select value={stage} onChange={(event) => setStage(event.target.value as Stage | '')}>
              <option value="">全部阶段</option>
              {STAGES.map((value) => (
                <option key={value} value={value}>
                  {STAGE_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="科目">
            <Select value={subject} onChange={(event) => setSubject(event.target.value as Subject | '')}>
              <option value="">全部科目</option>
              {SUBJECTS.map((value) => (
                <option key={value} value={value}>
                  {SUBJECT_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="课次类型">
            <Select value={kind} onChange={(event) => setKind(event.target.value as LessonKind | '')}>
              <option value="">全部类型</option>
              {LESSON_KINDS.map((value) => (
                <option key={value} value={value}>
                  {LESSON_KIND_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="线上/线下">
            <Select value={format} onChange={(event) => setFormat(event.target.value as LessonFormat | '')}>
              <option value="">全部形式</option>
              {LESSON_FORMATS.map((value) => (
                <option key={value} value={value}>
                  {FORMAT_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="班型">
            <Select value={classKind} onChange={(event) => setClassKind(event.target.value as ClassKind | '')}>
              <option value="">全部班型</option>
              {CLASS_KINDS.map((value) => (
                <option key={value} value={value}>
                  {CLASS_KIND_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="mt-2 flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStudentId('');
              setStage('');
              setSubject('');
              setKind('');
              setFormat('');
              setClassKind('');
            }}
          >
            清空筛选
          </Button>
        </div>
      </div>

      {query.isLoading ? (
        <Spinner label="统计中…" />
      ) : query.isError ? (
        <EmptyState title="统计失败" description={errorMessage(query.error)} />
      ) : query.data ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Metric label="已上课" value={query.data.lessons.total} />
            <Metric label="正课" value={query.data.lessons.regular} />
            <Metric label="复习课" value={query.data.lessons.review} />
            <Metric label="试听课" value={query.data.lessons.trial} />
            <Metric label="收款合计" value={`¥${query.data.payments.total.toFixed(2)}`} accent />
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-3 py-2">
              <h2 className="text-sm font-semibold text-slate-900">按学生</h2>
            </div>
            {query.data.byStudent.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-slate-400">该范围内没有已上课程或收款</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">学生</th>
                      <th className="px-3 py-2 text-right font-medium">已上</th>
                      <th className="px-3 py-2 text-right font-medium">正课</th>
                      <th className="px-3 py-2 text-right font-medium">复习</th>
                      <th className="px-3 py-2 text-right font-medium">试听</th>
                      <th className="px-3 py-2 text-right font-medium">收款</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {query.data.byStudent.map((row) => (
                      <tr key={row.studentId}>
                        <td className="px-3 py-2 font-medium text-slate-800">{row.name}</td>
                        <td className="px-3 py-2 text-right text-slate-700">{row.total}</td>
                        <td className="px-3 py-2 text-right text-slate-700">{row.regular}</td>
                        <td className="px-3 py-2 text-right text-slate-700">{row.review}</td>
                        <td className="px-3 py-2 text-right text-slate-700">{row.trial}</td>
                        <td className="px-3 py-2 text-right text-slate-700">¥{row.paymentTotal.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

function Metric({ label, value, accent }: { label: string; value: number | string; accent?: boolean }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={accent ? 'mt-0.5 text-lg font-semibold text-brand-text' : 'mt-0.5 text-lg font-semibold text-slate-900'}>
        {value}
      </p>
    </div>
  );
}
