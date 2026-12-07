import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  addDaysISO,
  formatDateRangeCN,
  todayISO,
  weekDates,
  weekStartISO,
} from '@timetable/shared';
import type { Lesson, Student } from '../../api/types';
import { api, errorMessage } from '../../api/client';
import { useMe } from '../auth/useAuth';
import { Button, EmptyState, Spinner } from '../../components/ui';
import { LessonEditor } from './LessonEditor';
import { WeekGrid } from './WeekGrid';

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

  const [editor, setEditor] = useState<{
    open: boolean;
    lesson: Lesson | null;
    date: string;
    startTime?: string;
    endTime?: string;
  }>({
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

  const goWeek = (offset: number) => {
    setSearchParams({ week: addDaysISO(weekStart, offset * 7) });
  };

  if (!user) return <Spinner label="加载账号信息…" />;

  return (
    <div className="flex h-[calc(100dvh-8.5rem-env(safe-area-inset-bottom))] flex-col gap-3 sm:h-[calc(100dvh-7rem)]">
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

      {lessonsQuery.isLoading ? (
        <Spinner label="加载课程…" />
      ) : lessonsQuery.isError ? (
        <EmptyState title="课程加载失败" description={errorMessage(lessonsQuery.error)} />
      ) : (
        <WeekGrid
          dates={dates}
          lessonsByDate={lessonsByDate}
          today={today}
          tz={tz}
          onSlotClick={(date, startTime, endTime) =>
            setEditor({ open: true, lesson: null, date, startTime, endTime })
          }
          onOpenLesson={(lesson, date) => setEditor({ open: true, lesson, date })}
          onToggleComplete={(lesson) =>
            completeMutation.mutate({ id: lesson.id, completed: !lesson.isCompleted })
          }
        />
      )}

      <LessonEditor
        open={editor.open}
        lesson={editor.lesson}
        defaultDate={editor.date}
        defaultStartTime={editor.startTime}
        defaultEndTime={editor.endTime}
        students={studentsQuery.data?.students ?? []}
        weekLessons={lessonsQuery.data?.lessons ?? []}
        defaultReminderMinutes={user.defaultReminderMinutes}
        tz={tz}
        onClose={() => setEditor((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
