import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PAYMENT_KINDS, PAYMENT_KIND_LABELS, PAYMENT_METHODS, type PaymentKind } from '@timetable/shared';
import type { Student } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { Button, Field, Input, Modal, Segmented, Select } from '../../components/ui';

function nowLocalInput(): string {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export function PaymentForm({
  open,
  student,
  onClose,
}: {
  open: boolean;
  student: Student;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<PaymentKind>('package');
  const [amount, setAmount] = useState('0');
  const [lessonCount, setLessonCount] = useState('10');
  const [date, setDate] = useState(nowLocalInput());
  const [paymentMethod, setPaymentMethod] = useState(student.paymentMethod);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setKind('package');
    setAmount('0');
    setLessonCount('10');
    setDate(nowLocalInput());
    setPaymentMethod(student.paymentMethod);
    setNote('');
  }, [open, student]);

  const mutation = useMutation({
    mutationFn: () =>
      api('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          kind,
          amount: Number(amount) || 0,
          lessonCount: kind === 'package' ? Number(lessonCount) || 0 : 0,
          date: new Date(date).toISOString(),
          paymentMethod,
          note: note.trim(),
        }),
      }),
    onSuccess: () => {
      toast.success('收款已记录');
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
      title={`为 ${student.name} 记录收款`}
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
          <Segmented
            value={kind}
            onChange={setKind}
            options={PAYMENT_KINDS.map((value) => ({ value, label: PAYMENT_KIND_LABELS[value] }))}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="金额（元）">
            <Input type="number" min={0} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
          </Field>
          {kind === 'package' ? (
            <Field label="课时数">
              <Input
                type="number"
                min={1}
                step="1"
                value={lessonCount}
                onChange={(event) => setLessonCount(event.target.value)}
              />
            </Field>
          ) : (
            <Field label="课时数" hint="单次课不增加套餐余额">
              <Input value="—" disabled />
            </Field>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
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
          套餐收款会按“收款时间最早、仍有剩余课时”的顺序自动扣减；已使用过的套餐不能直接删除。
        </p>
      </div>
    </Modal>
  );
}
