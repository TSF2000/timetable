import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { STAGES, STAGE_LABELS, type Stage } from '@timetable/shared';
import type { Student } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { Button, EmptyState, Input, Select, Spinner } from '../../components/ui';
import { PaymentForm } from './PaymentForm';
import { StudentForm } from './StudentForm';

const DEBT_FILTERS = ['all', 'owing', 'clear'] as const;
type DebtFilter = (typeof DEBT_FILTERS)[number];

const DEBT_FILTER_LABELS: Record<DebtFilter, string> = {
  all: '全部',
  owing: '有欠费',
  clear: '无欠费',
};

export function StudentsPage() {
  const [q, setQ] = useState('');
  const [stage, setStage] = useState<Stage | ''>('');
  const [debt, setDebt] = useState<DebtFilter>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [paying, setPaying] = useState<Student | null>(null);

  const query = useQuery({
    queryKey: ['students', q, stage],
    queryFn: () => {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (stage) params.set('stage', stage);
      return api<{ students: Student[] }>(`/api/students?${params.toString()}`);
    },
  });

  const students = useMemo(() => {
    const list = query.data?.students ?? [];
    if (debt === 'owing') return list.filter((student) => student.outstanding > 0);
    if (debt === 'clear') return list.filter((student) => student.outstanding <= 0);
    return list;
  }, [query.data, debt]);
  const summary = useMemo(() => {
    return {
      count: students.length,
      remaining: students.reduce((sum, student) => sum + student.remainingLessons, 0),
      outstanding: students.reduce((sum, student) => sum + student.outstanding, 0),
    };
  }, [students]);
  const hasFilters = !!q.trim() || !!stage || debt !== 'all';

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">学生</h1>
          <p className="text-xs text-slate-500">
            共 {summary.count} 人 · 剩余 {summary.remaining} 节 · 欠费 ¥{summary.outstanding.toFixed(2)}
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          <Plus size={15} /> 新增
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-8" placeholder="搜索姓名" value={q} onChange={(event) => setQ(event.target.value)} />
        </div>
        <div className="w-24 shrink-0 sm:w-28">
          <Select value={stage} onChange={(event) => setStage(event.target.value as Stage | '')}>
            <option value="">全部阶段</option>
            {STAGES.map((value) => (
              <option key={value} value={value}>
                {STAGE_LABELS[value]}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-20 shrink-0 sm:w-24">
          <Select value={debt} onChange={(event) => setDebt(event.target.value as DebtFilter)}>
            {DEBT_FILTERS.map((value) => (
              <option key={value} value={value}>
                {DEBT_FILTER_LABELS[value]}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {query.isLoading ? (
        <Spinner label="加载学生…" />
      ) : query.isError ? (
        <EmptyState title="加载失败" description={errorMessage(query.error)} />
      ) : students.length === 0 ? (
        <EmptyState
          title={hasFilters ? '没有符合筛选条件的学生' : '还没有学生'}
          description={hasFilters ? '试试调整搜索词或筛选条件。' : '先添加学生，再在课表里选学生排课。'}
          action={
            hasFilters ? undefined : (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                新增学生
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {students.map((student) => (
            <div key={student.id} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <Link to={`/students/${student.id}`} className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">{student.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {STAGE_LABELS[student.stage]} · ¥{student.pricePerHour}/小时
                  </p>
                </Link>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="soft"
                    className="h-10 px-3 whitespace-nowrap"
                    onClick={() => setPaying(student)}
                  >
                    收款
                  </Button>
                  <Button
                    variant="secondary"
                    className="h-10 px-3 whitespace-nowrap"
                    onClick={() => {
                      setEditing(student);
                      setFormOpen(true);
                    }}
                  >
                    编辑
                  </Button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1 text-center">
                <div className="rounded-lg bg-slate-50 py-1">
                  <p className="text-[10px] text-slate-500">剩余</p>
                  <p className="text-sm font-semibold text-slate-900">{student.remainingLessons}</p>
                </div>
                <div className="rounded-lg bg-slate-50 py-1">
                  <p className="text-[10px] text-slate-500">已上</p>
                  <p className="text-sm font-semibold text-slate-900">{student.completedCount}</p>
                </div>
                <div className="rounded-lg bg-slate-50 py-1">
                  <p className="text-[10px] text-slate-500">欠费</p>
                  <p className={student.outstanding > 0 ? 'text-sm font-semibold text-rose-600' : 'text-sm font-semibold text-slate-900'}>
                    ¥{student.outstanding.toFixed(0)}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <StudentForm open={formOpen} student={editing} onClose={() => setFormOpen(false)} />
      {paying ? <PaymentForm open student={paying} onClose={() => setPaying(null)} /> : null}
    </div>
  );
}
