import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  LESSON_KIND_LABELS,
  PAYMENT_KIND_LABELS,
  STAGE_LABELS,
  SUBJECT_LABELS,
  courseTypeLabel,
  formatLocalDateTime,
} from '@timetable/shared';
import type { StudentDetail } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { Badge, Button, EmptyState, Spinner, cn } from '../../components/ui';
import { useMe } from '../auth/useAuth';
import { StudentForm } from './StudentForm';
import { PaymentForm } from './PaymentForm';

export function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const tz = me.data?.user.timezone ?? 'Asia/Shanghai';
  const queryClient = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['student', id],
    queryFn: () => api<StudentDetail>(`/api/students/${id}`),
    enabled: !!id,
  });

  const deletePayment = useMutation({
    mutationFn: (paymentId: string) => api(`/api/payments/${paymentId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('收款已删除');
      void queryClient.invalidateQueries({ queryKey: ['student', id] });
      void queryClient.invalidateQueries({ queryKey: ['students'] });
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (query.isLoading) return <Spinner label="加载学生资料…" />;
  if (query.isError || !query.data) {
    return (
      <EmptyState
        title="学生资料加载失败"
        description={query.error ? errorMessage(query.error) : undefined}
        action={
          <Link to="/students">
            <Button size="sm" variant="secondary">
              返回学生列表
            </Button>
          </Link>
        }
      />
    );
  }

  const { student, payments, lessons } = query.data;
  const editingPayment = payments.find((payment) => payment.id === editingPaymentId) ?? null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Link to="/students" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
          <ArrowLeft size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold text-slate-900">{student.name}</h1>
          <p className="text-xs text-slate-500">
            {STAGE_LABELS[student.stage]} · 默认时薪 ¥{student.pricePerHour}/小时 · 例外价 {student.prices.length} 条 ·
            默认 {student.paymentMethod || '未设置'}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
          编辑
        </Button>
      </div>

      {student.note ? (
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">{student.note}</div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label="剩余课时" value={`${student.remainingLessons}`} />
        <StatCard label="累计已上" value={`${student.completedCount}`} hint={`其中正课 ${student.billableCount}`} />
        <StatCard label="累计收款" value={`¥${student.totalReceived.toFixed(2)}`} />
        <StatCard
          label="欠费"
          value={`¥${student.outstanding.toFixed(2)}`}
          hint={`应收 ¥${student.totalDue.toFixed(2)}`}
          danger={student.outstanding > 0}
        />
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-3 py-2">
          <h2 className="text-sm font-semibold text-slate-900">按课程类型</h2>
          <p className="text-[11px] text-slate-400">各类型独立核算：欠费 = 已上锁价合计 − 该类型收款合计（最小 0）</p>
        </div>
        {student.types.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-400">还没有课程或收款记录</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">课程类型</th>
                  <th className="px-3 py-2 text-right font-medium">剩余课时</th>
                  <th className="px-3 py-2 text-right font-medium">已上</th>
                  <th className="px-3 py-2 text-right font-medium">已收</th>
                  <th className="px-3 py-2 text-right font-medium">欠费</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {student.types.map((row) => (
                  <tr key={`${row.subject}-${row.format}-${row.classKind}`}>
                    <td className="px-3 py-2 text-slate-800">
                      {courseTypeLabel(row.subject, row.format, row.classKind)}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-700">{row.remainingLessons}</td>
                    <td className="px-3 py-2 text-right text-slate-700">
                      {row.billableCount}
                      {row.completedCount !== row.billableCount ? (
                        <span className="text-slate-400"> / {row.completedCount}</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-700">¥{row.totalReceived.toFixed(2)}</td>
                    <td
                      className={
                        row.outstanding > 0
                          ? 'px-3 py-2 text-right font-semibold text-rose-600'
                          : 'px-3 py-2 text-right text-slate-700'
                      }
                    >
                      ¥{row.outstanding.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
          <h2 className="text-sm font-semibold text-slate-900">收款流水</h2>
          <Button
            size="sm"
            onClick={() => {
              setEditingPaymentId(null);
              setPaymentOpen(true);
            }}
          >
            <Plus size={14} /> 收款
          </Button>
        </div>
        {payments.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-400">还没有收款记录</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {payments.map((payment) => (
              <li key={payment.id} className="flex items-start gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <Badge tone={payment.kind === 'package' ? 'brand' : 'slate'}>
                      {PAYMENT_KIND_LABELS[payment.kind]}
                    </Badge>
                    <span className="text-sm font-semibold text-slate-900">¥{payment.amount.toFixed(2)}</span>
                    {payment.kind === 'package' ? (
                      <span className="text-[11px] text-slate-500">
                        {payment.lessonCount} 节 · 剩 {payment.remainingLessons}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    {courseTypeLabel(payment.subject, payment.format, payment.classKind)} · ¥
                    {payment.unitPrice.toFixed(2)}/小时
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {formatLocalDateTime(payment.date, tz)}
                    {payment.paymentMethod ? ` · ${payment.paymentMethod}` : ''}
                    {payment.note ? ` · ${payment.note}` : ''}
                  </p>
                </div>
                <button
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-brand-fill hover:text-brand-ink"
                  title="编辑收款"
                  onClick={() => {
                    setEditingPaymentId(payment.id);
                    setPaymentOpen(true);
                  }}
                >
                  <Pencil size={15} />
                </button>
                <button
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500"
                  title="删除收款"
                  onClick={() => {
                    if (window.confirm('确认删除这条收款记录？已使用的套餐不能删除。')) {
                      deletePayment.mutate(payment.id);
                    }
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-3 py-2">
          <h2 className="text-sm font-semibold text-slate-900">最近课程</h2>
        </div>
        {lessons.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-400">还没有参与过课程</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {lessons.map((lesson) => (
              <li key={lesson.id} className="flex items-center gap-2 px-3 py-2">
                <div className="w-16 shrink-0 text-[11px] text-slate-500">
                  {lesson.date.slice(5).replace('-', '/')}
                  <div className="font-medium text-slate-700">{lesson.startTime}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-800">
                    {LESSON_KIND_LABELS[lesson.kind]} · {SUBJECT_LABELS[lesson.subject]}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">{lesson.studentSummary}</p>
                </div>
                <Badge tone={lesson.isCompleted ? 'slate' : 'brand'}>{lesson.isCompleted ? '已上' : '待上'}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <StudentForm open={editOpen} student={student} onClose={() => setEditOpen(false)} />
      <PaymentForm
        open={paymentOpen}
        student={student}
        payment={editingPayment}
        onClose={() => {
          setPaymentOpen(false);
          setEditingPaymentId(null);
        }}
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  danger,
}: {
  label: string;
  value: string;
  hint?: string;
  danger?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={cn('mt-0.5 text-lg font-semibold', danger ? 'text-rose-600' : 'text-slate-900')}>{value}</p>
      {hint ? <p className="text-[10px] text-slate-400">{hint}</p> : null}
    </div>
  );
}
