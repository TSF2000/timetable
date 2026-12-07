import { Check, RotateCcw } from 'lucide-react';
import {
  CLASS_KIND_LABELS,
  FORMAT_LABELS,
  LESSON_KIND_LABELS,
  LESSON_KIND_COLORS,
  STAGE_LABELS,
  SUBJECT_LABELS,
} from '@timetable/shared';
import type { Lesson } from '../../api/types';
import { Badge, cn } from '../../components/ui';

export function LessonCard({
  lesson,
  onOpen,
  onToggleComplete,
  busy,
}: {
  lesson: Lesson;
  onOpen: () => void;
  onToggleComplete: () => void;
  busy?: boolean;
}) {
  const colors = LESSON_KIND_COLORS[lesson.kind];
  const done = lesson.isCompleted;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onOpen();
      }}
      className={cn(
        'group relative cursor-pointer rounded-xl border p-2 text-left transition hover:shadow-sm',
        done ? 'border-slate-200 bg-slate-100 text-slate-400' : `${colors.soft} text-slate-800`,
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <span className={cn('text-[11px] font-semibold', done ? 'text-slate-400' : colors.text)}>
          {lesson.startTime}–{lesson.endTime}
        </span>
        <button
          type="button"
          title={done ? '撤销已上' : '标记已上'}
          disabled={busy}
          onClick={(event) => {
            event.stopPropagation();
            onToggleComplete();
          }}
          className={cn(
            'flex h-5 w-5 items-center justify-center rounded-full border transition',
            done
              ? 'border-slate-300 bg-white text-slate-400 hover:text-teal-600'
              : 'border-teal-300 bg-white/70 text-teal-600 hover:bg-white',
          )}
        >
          {done ? <RotateCcw size={11} /> : <Check size={12} />}
        </button>
      </div>

      <p className={cn('mt-1 truncate text-xs font-semibold', done ? 'text-slate-500' : 'text-slate-900')}>
        {lesson.studentSummary}
      </p>
      <p className="mt-0.5 truncate text-[11px] text-slate-500">
        {SUBJECT_LABELS[lesson.subject]} · {STAGE_LABELS[lesson.stage]}
      </p>

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className={cn('inline-flex items-center rounded px-1 py-0.5 text-[10px] font-medium', done ? 'bg-slate-200 text-slate-500' : `${colors.accent} text-white`)}>
          {LESSON_KIND_LABELS[lesson.kind]}
        </span>
        <span className="text-[10px] text-slate-500">{FORMAT_LABELS[lesson.format]}</span>
        <span className="text-[10px] text-slate-400">·</span>
        <span className="text-[10px] text-slate-500">{CLASS_KIND_LABELS[lesson.classKind]}</span>
        {lesson.seriesId ? <Badge tone="slate">重复</Badge> : null}
      </div>
    </div>
  );
}
