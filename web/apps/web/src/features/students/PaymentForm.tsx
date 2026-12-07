import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  CLASS_KINDS,
  CLASS_KIND_LABELS,
  FORMAT_LABELS,
  LESSON_FORMATS,
  PAYMENT_KIND_LABELS,
  PAYMENT_METHODS,
  SUBJECTS,
  SUBJECT_LABELS,
  packageAmount,
  resolveUnitPrice,
  roundMoney,
  type ClassKind,
  type LessonFormat,
  type PaymentKind,
  type Subject,
} from '@timetable/shared';
import type { Payment, Student } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { Badge, Button, Field, Input, Modal, Segmented, Select } from '../../components/ui';

function nowLocalInput(): string {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

// 收款表单选项顺序：单次课在前
const PAYMENT_KIND_OPTIONS: PaymentKind[] = ['single', 'package'];

export function PaymentForm({
  open,
  student,
  payment,
  onClose,
}: {
  open: boolean;
  student: Student;
  payment?: Payment | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<PaymentKind>('single');
  const [subject, setSubject] = useState<Subject>('vocabulary');
  const [format, setFormat] = useState<LessonFormat>('offline');
  const [classKind, setClassKind] = useState<ClassKind>('oneOnOne');
  const [unitPrice, setUnitPrice] = useState('0');
  const [amountInput, setAmountInput] = useState('0');
  const [lessonCount, setLessonCount] = useState('10');
  const [date, setDate] = useState(nowLocalInput());
  const [paymentMethod, setPaymentMethod] = useState(student.paymentMethod);
  const [note, setNote] = useState('');

  const resolvePrice = (nextSubject: Subject, nextFormat: LessonFormat, nextClassKind: ClassKind) =>
    resolveUnitPrice(student.pricePerHour, student.prices, nextSubject, nextFormat, nextClassKind);

  useEffect(() => {
    if (!open) return;
    if (payment) {
      setKind(payment.kind);
      setSubject(payment.subject);
      setFormat(payment.format);
      setClassKind(payment.classKind);
      setUnitPrice(String(payment.unitPrice));
      setAmountInput(String(payment.amount));
      setLessonCount(String(payment.lessonCount));
      setDate(toLocalInput(payment.date));
      setPaymentMethod(payment.paymentMethod || student.paymentMethod);
      setNote(payment.note);
      return;
    }
    const defaultSubject: Subject = 'vocabulary';
    const defaultFormat: LessonFormat = 'offline';
    const defaultClassKind: ClassKind = 'oneOnOne';
    setKind('single');
    setSubject(defaultSubject);
    setFormat(defaultFormat);
    setClassKind(defaultClassKind);
    const defaultHourly = resolvePrice(defaultSubject, defaultFormat, defaultClassKind);
    setUnitPrice(String(defaultHourly));
    setAmountInput('0');
    setLessonCount('10');
    setDate(nowLocalInput());
    setPaymentMethod(student.paymentMethod);
    setNote('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, student, payment]);

  const changeType = (next: { subject?: Subject; format?: LessonFormat; classKind?: ClassKind }) => {
    const nextSubject = next.subject ?? subject;
    const nextFormat = next.format ?? format;
    const nextClassKind = next.classKind ?? classKind;
    setSubject(nextSubject);
    setFormat(nextFormat);
    setClassKind(nextClassKind);
    const nextHourly = resolvePrice(nextSubject, nextFormat, nextClassKind);
    setUnitPrice(String(nextHourly));
  };

  const count = Number(lessonCount) || 0;
  const amount =
    kind === 'package'
      ? packageAmount(count, Number(unitPrice) || 0)
      : roundMoney(Number(amountInput) || 0);

  const mutation = useMutation({
    mutationFn: () => {
      const body = {
        subject,
        format,
        classKind,
        unitPrice: Number(unitPrice) || 0,
        amount: kind === 'single' ? roundMoney(Number(amountInput) || 0) : undefined,
        lessonCount: kind === 'package' ? Number(lessonCount) || 0 : 0,
        date: new Date(date).toISOString(),
        paymentMethod,
        note: note.trim(),
      };
      if (payment) {
        return api(`/api/payments/${payment.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      }
      return api('/api/payments', {
        method: 'POST',
        body: JSON.stringify({ ...body, studentId: student.id, kind }),
      });
    },
    onSuccess: () => {
      toast.success(payment ? '收款已更新' : '收款已记录');
      void queryClient.invalidateQueries({ queryKey: ['student', student.id] });
      void queryClient.invalidateQueries({ queryKey: ['students'] });
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <Modal
      open={open}
      title={payment ? `编辑 ${student.name} 的收款` : `为 ${student.name} 记录收款`}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            取消
          </Button>
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            {mutation.isPending ? '保存中…' : '保存'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="收款类型">
          {payment ? (
            <div>
              <Badge tone={payment.kind === 'package' ? 'brand' : 'slate'}>
                {PAYMENT_KIND_LABELS[payment.kind]}
              </Badge>
              <span className="ml-2 text-[11px] text-slate-400">收款类型创建后不可修改</span>
            </div>
          ) : (
            <Segmented
              value={kind}
              onChange={setKind}
              options={PAYMENT_KIND_OPTIONS.map((value) => ({ value, label: PAYMENT_KIND_LABELS[value] }))}
            />
          )}
        </Field>

        <div className="grid grid-cols-3 gap-2">
          <Field label="科目">
            <Select value={subject} onChange={(event) => changeType({ subject: event.target.value as Subject })}>
              {SUBJECTS.map((value) => (
                <option key={value} value={value}>
                  {SUBJECT_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="形式">
            <Select value={format} onChange={(event) => changeType({ format: event.target.value as LessonFormat })}>
              {LESSON_FORMATS.map((value) => (
                <option key={value} value={value}>
                  {FORMAT_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="班型">
            <Select value={classKind} onChange={(event) => changeType({ classKind: event.target.value as ClassKind })}>
              {CLASS_KINDS.map((value) => (
                <option key={value} value={value}>
                  {CLASS_KIND_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {kind === 'package' ? (
          <div className="grid grid-cols-3 gap-2">
            <Field label="时薪（元/小时）" hint="可改，用于折扣">
              <Input
                type="number"
                min={0}
                step="0.01"
                value={unitPrice}
                onChange={(event) => setUnitPrice(event.target.value)}
              />
            </Field>
            <Field label="课时数">
              <Input
                type="number"
                min={1}
                step="1"
                value={lessonCount}
                onChange={(event) => setLessonCount(event.target.value)}
              />
            </Field>
            <Field label="金额（元）" hint="课时数 × 2 小时 × 时薪">
              <Input value={amount.toFixed(2)} disabled readOnly />
            </Field>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Field label="时薪（元/小时）" hint="按课程类型自动带出">
              <Input value={unitPrice} disabled readOnly />
            </Field>
            <Field label="金额（元）" hint="手填，用于补缴">
              <Input
                type="number"
                min={0}
                step="0.01"
                value={amountInput}
                onChange={(event) => setAmountInput(event.target.value)}
              />
            </Field>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="收款时间">
            <Input type="datetime-local" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field label="收款方式">
            <Select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
              {PAYMENT_METHODS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="备注">
          <Input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} placeholder="可选" />
        </Field>
        <p className="text-[11px] text-slate-400">
          收款绑定完整课程类型。套餐金额 = 课时数 × 2 小时 × 时薪，自动计算；单次收款金额手填，用于补缴。套餐按“同类型、收款时间最早、仍有剩余课时”的顺序扣课；欠费按课程类型分别计算。
        </p>
      </div>
    </Modal>
  );
}
