import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PAYMENT_METHODS, STAGES, STAGE_LABELS, type Stage } from '@timetable/shared';
import type { Student } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { Button, Field, Input, Modal, Select } from '../../components/ui';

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
  const [pricePerLesson, setPricePerLesson] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<string>('微信');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(student?.name ?? '');
    setStage(student?.stage ?? 'junior1');
    setPricePerLesson(String(student?.pricePerLesson ?? 0));
    setPaymentMethod(student?.paymentMethod ?? '微信');
    setNote(student?.note ?? '');
  }, [open, student]);

  const mutation = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        stage,
        pricePerLesson: Number(pricePerLesson) || 0,
        paymentMethod,
        note: note.trim(),
      };
      if (student) {
        return api(`/api/students/${student.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      }
      return api('/api/students', { method: 'POST', body: JSON.stringify(body) });
    },
    onSuccess: () => {
      toast.success(student ? '学生资料已更新' : '学生已添加');
      void queryClient.invalidateQueries({ queryKey: ['students'] });
      void queryClient.invalidateQueries({ queryKey: ['student'] });
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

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
          <Field label="课时单价（元）">
            <Input
              type="number"
              min={0}
              step="0.01"
              value={pricePerLesson}
              onChange={(event) => setPricePerLesson(event.target.value)}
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
        <Field label="备注">
          <textarea
            className="min-h-20 w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
          />
        </Field>
        <p className="text-[11px] text-slate-400">
          课时单价按学生各自设置；欠费按当前单价 × 已上正课节数 − 累计收款计算。
        </p>
      </div>
    </Modal>
  );
}
