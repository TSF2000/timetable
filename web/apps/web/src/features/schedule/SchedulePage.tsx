import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  LESSON_KINDS,
  LESSON_KIND_LABELS,
  WEEKDAY_LABELS,
  addDaysISO,
  formatDateRangeCN,
  todayISO,
  weekDates,
  weekStartISO,
} from '@timetable/shared';
import type { Lesson, Student } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { useMe } from '../auth/useAuth';
import { Button, EmptyState, Segmented, Spinner, cn } from '../../components/ui';
import { LessonCard } from './LessonCard';
import { LessonEditor } from './LessonEditor';

export function SchedulePage() {
  const me = useMe();
  const user = me.data?.user;
  const tz = user?.timezone ?? 'Asia/Shanghai';
  const today = todayISO(tz);

  const [searchParams, setSearchParams] = useSearchParams();
  const rawWeek = searchParams.get('week');
  const weekStart = weekStartISO(rawWeek && /^\d{4}-\d{2}-\d{2}$/.test(rawWeek) ? rawWeek : today, tz);
  const dates = weekDates(weekStart);
  const from = dates[0];
  const to = dates[6];

  const [statTab, setStatTab] = useState<'pending' | 'completed'>('pending');
  const [editor, setEditor] = useState<{ open: boolean; lesson: Lesson | null; date: string }>({
    open: false,
    lesson: null,
    date: today,
  });

  const queryClient = useQueryClient();

  const lessonsQuery = useQuery({
    queryKey: ['lessons', from, to],
    queryFn: () => api<{ lessons: Lesson[] }>(`/api/lessons?from=${from}&to=${to}`),
  });

  const studentsQuery = useQuery({
    queryKey: ['students'],
    queryFn: () => api<{ students: Student[] }>('/api/students'),
  });

  const completeMutation = useMutation({
    mutationFn: ({ id, completed }: { id: string; completed: boolean }) =>
      api(`/api/lessons/${id}/complete`, { method: 'POST', body: JSON.stringify({ completed }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['lessons'] });
      void queryClient.invalidateQueries({ queryKey: ['students'] });
      void queryClient.invalidateQueries({ queryKey: ['student'] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const lessonsByDate = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const lesson of lessonsQuery.data?.lessons ?? []) {
      const list = map.get(lesson.date) ?? [];
      list.push(lesson);
      map.set(lesson.date, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.startTime.localeCompare(b.startTime));
    return map;
  }, [lessonsQuery.data]);

  const statLessons = useMemo(() => {
    return (lessonsQuery.data?.lessons ?? []).filter((lesson) =>
      statTab === 'completed' ? lesson.isCompleted : !lesson.isCompleted,
    );
  }, [lessonsQuery.data, statTab]);

  const statCounts = LESSON_KINDS.map((kind) => ({
    kind,
    count: statLessons.filter((lesson) => lesson.kind === kind).length,
  }));

  const goWeek = (offset: number) => {
    setSearchParams({ week: addDaysISO(weekStart, offset * 7) });
  };

  if (!user) return <Spinner label="加载账号信息…" />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">周课表</h1>
          <p className="text-xs text-slate-500">{formatDateRangeCN(from, to)}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => goWeek(-1)} aria-label="上一周">
            <ChevronLeft size={16} />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setSearchParams({ week: today })}>
            本周
          </Button>
          <Button variant="secondary" size="sm" onClick={() => goWeek(1)} aria-label="下一周">
            <ChevronRight size={16} />
          </Button>
          <Button size="sm" onClick={() => setEditor({ open: true, lesson: null, date: today })}>
            <Plus size={15} /> 新增
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            className="w-40"
            value={statTab}
            onChange={setStatTab}
            options={[
              { value: 'pending', label: '待上课' },
              { value: 'completed', label: '已上课' },
            ]}
          />
          <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1">
            {statCounts.map(({ kind, count }) => (
              <div key={kind} className="flex items-baseline gap-1">
                <span className="text-xs text-slate-500">{LESSON_KIND_LABELS[kind]}</span>
                <span className="text-base font-semibold text-slate-900">{count}</span>
              </div>
            ))}
            <div className="flex items-baseline gap-1 border-l border-slate-200 pl-4">
              <span className="text-xs text-slate-500">合计</span>
              <span className="text-base font-semibold text-teal-700">{statLessons.length}</span>
            </div>
          </div>
        </div>
      </div>

      {lessonsQuery.isLoading ? (
        <Spinner label="加载课程…" />
      ) : lessonsQuery.isError ? (
        <EmptyState title="课程加载失败" description={errorMessage(lessonsQuery.error)} />
      ) : (
        <div className="overflow-x-auto pb-2">
          <div className="flex min-w-[780px] gap-2">
            {dates.map((date, index) => {
              const isToday = date === today;
              const dayLessons = lessonsByDate.get(date) ?? [];
              return (
                <div key={date} className="min-w-[104px] flex-1">
                  <div
                    className={cn(
                      'mb-2 flex flex-col items-center rounded-xl border px-1 py-1.5',
                      isToday ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-slate-600',
                    )}
                  >
                    <span className="text-[11px] font-medium">{WEEKDAY_LABELS[index]}</span>
                    <span className={cn('text-sm font-semibold', isToday ? 'text-teal-700' : 'text-slate-800')}>
                      {date.slice(5).replace('-', '/')}
                    </span>
                  </div>
                  <div className="flex min-h-24 flex-col gap-1.5">
                    {dayLessons.map((lesson) => (
                      <LessonCard
                        key={lesson.id}
                        lesson={lesson}
                        busy={completeMutation.isPending && completeMutation.variables?.id === lesson.id}
                        onOpen={() => setEditor({ open: true, lesson, date })}
                        onToggleComplete={() =>
                          completeMutation.mutate({ id: lesson.id, completed: !lesson.isCompleted })
                        }
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => setEditor({ open: true, lesson: null, date })}
                      className="flex h-7 items-center justify-center rounded-lg border border-dashed border-slate-300 text-[11px] text-slate-400 transition hover:border-teal-400 hover:text-teal-600"
                    >
                      + 添加
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <LessonEditor
        open={editor.open}
        lesson={editor.lesson}
        defaultDate={editor.date}
        students={studentsQuery.data?.students ?? []}
        defaultReminderMinutes={user.defaultReminderMinutes}
        tz={tz}
        onClose={() => setEditor((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
