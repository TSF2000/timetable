import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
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
  addDaysISO,
  deductsCredit,
  hoursBetweenTimes,
  resolveUnitPrice,
  roundMoney,
  todayISO,
  type ClassKind,
  type LessonFormat,
  type LessonKind,
  type Stage,
  type Subject,
} from '@timetable/shared';
import type { Lesson, Student } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { Button, Field, Input, Modal, Segmented, Select, cn } from '../../components/ui';

const REMINDER_OPTIONS = [5, 10, 15, 20, 30, 60];

export function LessonEditor({
  open,
  lesson,
  defaultDate,
  defaultStartTime = '18:00',
  defaultEndTime = '19:00',
  students,
  weekLessons = [],
  defaultReminderMinutes,
  tz,
  onClose,
}: {
  open: boolean;
  lesson: Lesson | null;
  defaultDate: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  students: Student[];
  weekLessons?: Lesson[];
  defaultReminderMinutes: number;
  tz: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [kind, setKind] = useState<LessonKind>('regular');
  const [subject, setSubject] = useState<Subject>('vocabulary');
  const [stage, setStage] = useState<Stage>('junior1');
  const [format, setFormat] = useState<LessonFormat>('offline');
  const [classKind, setClassKind] = useState<ClassKind>('oneOnOne');
  const [date, setDate] = useState(todayISO(tz));
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('19:00');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderMinutes, setReminderMinutes] = useState(defaultReminderMinutes);
  const [isCompleted, setIsCompleted] = useState(false);
  const [repeatEnabled, setRepeatEnabled] = useState(false);
  const [repeatUntil, setRepeatUntil] = useState(addDaysISO(todayISO(tz), 84));
  const [scope, setScope] = useState<'single' | 'future'>('single');

  useEffect(() => {
    if (!open) return;
    if (lesson) {
      setStudentIds(lesson.students.map((s) => s.id));
      setKind(lesson.kind);
      setSubject(lesson.subject);
      setStage(lesson.stage);
      setFormat(lesson.format);
      setClassKind(lesson.classKind);
      setDate(lesson.date);
      setStartTime(lesson.startTime);
      setEndTime(lesson.endTime);
      setReminderEnabled(lesson.reminderEnabled);
      setReminderMinutes(lesson.reminderMinutes);
      setIsCompleted(lesson.isCompleted);
      setRepeatEnabled(false);
      setRepeatUntil(addDaysISO(lesson.date, 84));
      setScope('single');
    } else {
      setStudentIds([]);
      setKind('regular');
      setSubject('vocabulary');
      setStage('junior1');
      setFormat('offline');
      setClassKind('oneOnOne');
      setDate(defaultDate);
      setStartTime(defaultStartTime);
      setEndTime(defaultEndTime);
      setReminderEnabled(true);
      setReminderMinutes(defaultReminderMinutes);
      setIsCompleted(false);
      setRepeatEnabled(false);
      setRepeatUntil(addDaysISO(defaultDate, 84));
      setScope('single');
    }
  }, [open, lesson, defaultDate, defaultStartTime, defaultEndTime, defaultReminderMinutes]);

  const save = useMutation({
    mutationFn: async () => {
      if (studentIds.length === 0) throw new Error('请至少选择一位学生');
      if (endTime <= startTime) throw new Error('结束时间需要晚于开始时间');

      const conflict = weekLessons.find(
        (item) =>
          item.id !== lesson?.id &&
          item.date === date &&
          startTime < item.endTime &&
          item.startTime < endTime,
      );
      if (conflict) {
        throw new Error(
          `该时间与 ${conflict.date} ${conflict.startTime}-${conflict.endTime} 的${LESSON_KIND_LABELS[conflict.kind]}重叠，请调整时间后再保存`,
        );
      }

      const body: Record<string, unknown> = {
        students: studentIds,
        kind,
        subject,
        stage,
        format,
        classKind,
        date,
        startTime,
        endTime,
        reminderEnabled,
        reminderMinutes,
        isCompleted,
      };
      if (lesson) {
        body.scope = scope;
        return api(`/api/lessons/${lesson.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      }
      if (repeatEnabled) {
        body.repeat = { enabled: true, until: repeatUntil };
      }
      return api('/api/lessons', { method: 'POST', body: JSON.stringify(body) });
    },
    onSuccess: () => {
      toast.success(lesson ? '课程已更新' : repeatEnabled ? '重复课程已创建' : '课程已创建');
      void invalidateAll(queryClient);
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: () =>
      api(`/api/lessons/${lesson!.id}?scope=${lesson!.seriesId ? scope : 'single'}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('课程已删除');
      void invalidateAll(queryClient);
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const typeChanged =
    !!lesson &&
    (subject !== lesson.subject || format !== lesson.format || classKind !== lesson.classKind);

  const lessonHours = hoursBetweenTimes(startTime, endTime);
  const pricePreview = studentIds
    .map((studentId) => {
      const student = students.find((item) => item.id === studentId);
      if (!student) return null;
      const locked = lesson?.students.find((item) => item.id === studentId)?.price;
      const price =
        lesson && !typeChanged && locked !== undefined
          ? locked
          : resolveUnitPrice(student.pricePerHour, student.prices, subject, format, classKind);
      return {
        id: studentId,
        name: student.name,
        price,
        amount: roundMoney(price * lessonHours),
      };
    })
    .filter((item): item is { id: string; name: string; price: number; amount: number } => item !== null);

  const toggleStudent = (student: Student) => {
    const nextIds =
      classKind === 'oneOnOne'
        ? [student.id]
        : studentIds.includes(student.id)
          ? studentIds.filter((id) => id !== student.id)
          : [...studentIds, student.id];
    setStudentIds(nextIds);
    if (nextIds.length > 0) {
      const firstSelected = students.find((item) => item.id === nextIds[0]);
      if (firstSelected) setStage(firstSelected.stage);
    }
  };

  return (
    <Modal
      open={open}
      title={lesson ? '编辑课程' : '新增课程'}
      onClose={onClose}
      footer={
        <div className="flex items-center gap-2">
          {lesson ? (
            <Button
              variant="danger"
              onClick={() => {
                const tip = lesson.seriesId
                  ? scope === 'future'
                    ? '将删除本系列从这节课起的所有课程，并恢复已扣课时。确认删除？'
                    : '确认删除这节课？已扣课时会恢复。'
                  : '确认删除这节课？已扣课时会恢复。';
                if (window.confirm(tip)) remove.mutate();
              }}
              disabled={remove.isPending || save.isPending}
            >
              删除
            </Button>
          ) : null}
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
              取消
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? '保存中…' : '保存'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">学生</span>
            <span className="text-xs text-slate-400">已选 {studentIds.length} 人</span>
          </div>
          <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2">
            {students.length === 0 ? (
              <p className="col-span-2 py-3 text-center text-xs text-slate-400">还没有学生，请先到“学生”页添加</p>
            ) : (
              students.map((student) => {
                const selected = studentIds.includes(student.id);
                return (
                  <button
                    key={student.id}
                    type="button"
                    onClick={() => toggleStudent(student)}
                    className={cn(
                      'flex items-center justify-between rounded-lg border px-2 py-1.5 text-left text-xs transition',
                      selected ? 'border-brand-ink bg-brand-fill text-brand-deep' : 'border-slate-200 text-slate-600 hover:bg-slate-50',
                    )}
                  >
                    <span className="truncate font-medium">{student.name}</span>
                    <span className="ml-1 shrink-0 text-[10px] text-slate-400">{STAGE_LABELS[student.stage]}</span>
                  </button>
                );
              })
            )}
          </div>
          {classKind === 'oneOnOne' ? <p className="mt-1 text-[11px] text-slate-400">一对一只能选择一位学生</p> : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="课次类型">
            <Segmented
              value={kind}
              onChange={setKind}
              options={LESSON_KINDS.map((value) => ({ value, label: LESSON_KIND_LABELS[value] }))}
            />
          </Field>
          <Field label="班型">
            <Segmented
              value={classKind}
              disabled={isCompleted}
              onChange={(value) => {
                setClassKind(value);
                if (value === 'oneOnOne' && studentIds.length > 1) setStudentIds([studentIds[0]]);
              }}
              options={CLASS_KINDS.map((value) => ({ value, label: CLASS_KIND_LABELS[value] }))}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="科目">
            <Select
              value={subject}
              disabled={isCompleted}
              onChange={(event) => setSubject(event.target.value as Subject)}
            >
              {SUBJECTS.map((value) => (
                <option key={value} value={value}>
                  {SUBJECT_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="阶段">
            <Select
              value={stage}
              onChange={(event) => setStage(event.target.value as Stage)}
            >
              {STAGES.map((value) => (
                <option key={value} value={value}>
                  {STAGE_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="上课形式">
            <Segmented
              value={format}
              disabled={isCompleted}
              onChange={setFormat}
              options={LESSON_FORMATS.map((value) => ({ value, label: FORMAT_LABELS[value] }))}
            />
          </Field>
          <Field label="日期">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="开始时间">
            <Input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
          </Field>
          <Field label="结束时间">
            <Input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
          </Field>
        </div>

        {isCompleted ? (
          <p className="text-[11px] text-amber-600">
            已上课程锁定科目/形式/班型，如需修改请先取消下方的“已上完”。
          </p>
        ) : null}

        <div className="rounded-xl border border-slate-200 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">时薪快照</span>
            <span className="text-[11px] text-slate-400">
              按学生 × 科目 × 形式 × 班型匹配 · 本节 {lessonHours}h
            </span>
          </div>
          {pricePreview.length === 0 ? (
            <p className="mt-1 text-[11px] text-slate-400">选择学生后显示每位学生的时薪与本节金额</p>
          ) : (
            <ul className="mt-1 flex flex-col gap-0.5">
              {pricePreview.map((item) => (
                <li key={item.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">{item.name}</span>
                  <span className="text-slate-500">
                    ¥{item.price.toFixed(2)}/小时
                    <span className="ml-1 font-medium text-slate-900">本节 ¥{item.amount.toFixed(2)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-[11px] text-slate-400">
            时薪在创建课程时写入快照，之后修改价目表不会影响已有课程；未上课程改类型会重新匹配时薪。
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 p-3">
          <label className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">课前提醒</span>
            <input
              type="checkbox"
              checked={reminderEnabled}
              onChange={(event) => setReminderEnabled(event.target.checked)}
              className="h-4 w-4 accent-brand-ink"
            />
          </label>
          {reminderEnabled ? (
            <div className="mt-2 flex items-center gap-2">
              <span className="text-xs text-slate-500">提前</span>
              <Select
                className="h-8 w-24"
                value={reminderMinutes}
                onChange={(event) => setReminderMinutes(Number(event.target.value))}
              >
                {REMINDER_OPTIONS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes} 分钟
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </div>

        <div className="rounded-xl border border-slate-200 p-3">
          <label className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">已上完</span>
            <input
              type="checkbox"
              checked={isCompleted}
              onChange={(event) => setIsCompleted(event.target.checked)}
              className="h-4 w-4 accent-brand-ink"
            />
          </label>
          <p className="mt-1 text-[11px] text-slate-400">
            {deductsCredit(kind)
              ? '正课标记已上时，每位学生各扣 1 节课时；无剩余课时会记欠费。'
              : '复习课 / 试听课免费，不扣套餐课时，也不计入欠费。'}
          </p>
        </div>

        {!lesson ? (
          <div className="rounded-xl border border-slate-200 p-3">
            <label className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">每周重复</span>
              <input
                type="checkbox"
                checked={repeatEnabled}
                onChange={(event) => setRepeatEnabled(event.target.checked)}
                className="h-4 w-4 accent-brand-ink"
              />
            </label>
            {repeatEnabled ? (
              <div className="mt-2 flex items-center gap-2">
                <span className="shrink-0 text-xs text-slate-500">重复到</span>
                <Input
                  type="date"
                  value={repeatUntil}
                  min={date}
                  onChange={(event) => setRepeatUntil(event.target.value)}
                />
              </div>
            ) : null}
            <p className="mt-1 text-[11px] text-slate-400">
              按每周同一天生成，最多 120 节；寒暑假可提前结束旧系列，再新建新系列。
            </p>
          </div>
        ) : null}

        {lesson?.seriesId ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="mb-2 text-xs font-medium text-amber-800">这是一节重复课程，修改范围：</p>
            <Segmented
              value={scope}
              onChange={setScope}
              options={[
                { value: 'single', label: '仅此次' },
                { value: 'future', label: '此后全部' },
              ]}
            />
            <p className="mt-2 text-[11px] text-amber-700">
              此后全部只修改时分与课程属性，不改变每节课的日期；已上状态只作用于当前这节课。
            </p>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

function invalidateAll(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ['lessons'] });
  void queryClient.invalidateQueries({ queryKey: ['students'] });
  void queryClient.invalidateQueries({ queryKey: ['student'] });
  void queryClient.invalidateQueries({ queryKey: ['stats'] });
}
