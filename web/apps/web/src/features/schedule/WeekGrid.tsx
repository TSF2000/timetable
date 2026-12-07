import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { DateTime } from 'luxon';
import { Pencil } from 'lucide-react';
import { SUBJECT_LABELS, WEEKDAY_LABELS } from '@timetable/shared';
import type { Lesson } from '../../api/types';
import { cn } from '../../components/ui';
import { resolveStudentStyle } from '../students/studentStyles';

const START_HOUR = 9;
const END_HOUR = 22;
const HOUR_COUNT = END_HOUR - START_HOUR;

const DAY_COLUMN_CLASS =
  'w-[calc((100vw-70px)/3)] shrink-0 snap-start border-r border-slate-100 last:border-r-0 sm:w-auto sm:flex-1';

function toMinutes(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

function toTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function WeekGrid({
  dates,
  lessonsByDate,
  today,
  tz,
  onSlotClick,
  onOpenLesson,
  onToggleComplete,
}: {
  dates: string[];
  lessonsByDate: Map<string, Lesson[]>;
  today: string;
  tz: string;
  onSlotClick: (date: string, startTime: string, endTime: string) => void;
  onOpenLesson: (lesson: Lesson, date: string) => void;
  onToggleComplete: (lesson: Lesson) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const [hourHeight, setHourHeight] = useState(48);
  const gridHeight = hourHeight * HOUR_COUNT;

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const header = headerRef.current;
    if (!scroller || !header) return;

    const measure = () => {
      const available = scroller.clientHeight - header.offsetHeight;
      if (available > 0) setHourHeight(available / HOUR_COUNT);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  const [now, setNow] = useState(() => DateTime.now().setZone(tz));
  useLayoutEffect(() => {
    setNow(DateTime.now().setZone(tz));
    const timer = window.setInterval(() => setNow(DateTime.now().setZone(tz)), 30_000);
    return () => window.clearInterval(timer);
  }, [tz]);

  const isCurrentWeek = dates.includes(today);
  const nowMinutes = now.hour * 60 + now.minute;
  const showNowLine = isCurrentWeek && nowMinutes >= START_HOUR * 60 && nowMinutes <= END_HOUR * 60;
  const nowTop = ((nowMinutes - START_HOUR * 60) / 60) * hourHeight;

  const handleSlotClick = (event: MouseEvent<HTMLDivElement>, date: string) => {
    if ((event.target as HTMLElement).closest('[data-lesson-block]')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const rawMinutes = START_HOUR * 60 + ((event.clientY - rect.top) / hourHeight) * 60;
    const snapped = Math.round(rawMinutes / 30) * 30;
    const start = Math.max(START_HOUR * 60, Math.min(snapped, END_HOUR * 60 - 30));
    const end = Math.min(start + 60, END_HOUR * 60);
    onSlotClick(date, toTime(start), toTime(end));
  };

  const hours = Array.from({ length: HOUR_COUNT + 1 }, (_, index) => START_HOUR + index);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div
          ref={scrollerRef}
          className="week-grid-scroll h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden sm:snap-none"
        >
          <div className="relative flex h-full min-w-max flex-col sm:min-w-0">
            <div
              ref={headerRef}
              className="flex shrink-0 border-b border-slate-200 bg-white"
            >
              <div className="sticky left-0 z-30 w-11 shrink-0 border-r border-slate-200 bg-white sm:w-14" />
              {dates.map((date, index) => {
                const isToday = date === today;
                return (
                  <div
                    key={date}
                    className={cn(
                      'w-[calc((100vw-70px)/3)] shrink-0 border-r border-slate-100 px-1 py-1.5 text-center last:border-r-0 sm:w-auto sm:flex-1',
                      isToday && 'bg-brand-wash',
                    )}
                  >
                    <span
                      className={cn(
                        'block text-[11px] font-medium',
                        isToday ? 'text-brand-text' : 'text-slate-500',
                      )}
                    >
                      {WEEKDAY_LABELS[index]}
                    </span>
                    <span
                      className={cn(
                        'block text-xs font-semibold',
                        isToday ? 'text-brand-text' : 'text-slate-700',
                      )}
                    >
                      {date.slice(5).replace('-', '/')}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex min-h-0 flex-1">
              <div
                className="sticky left-0 z-30 w-11 shrink-0 border-r border-slate-200 bg-white sm:w-14"
                style={{ height: gridHeight }}
              >
                {hours.map((hour, index) => (
                  <span
                    key={hour}
                    className={cn(
                      'absolute right-1.5 text-[10px] leading-none text-slate-400',
                      index === 0
                        ? 'translate-y-0.5'
                        : index === hours.length - 1
                          ? '-translate-y-full'
                          : '-translate-y-1/2',
                    )}
                    style={{ top: index * hourHeight }}
                  >
                    {String(hour).padStart(2, '0')}:00
                  </span>
                ))}
                {showNowLine ? (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-20"
                    style={{ top: nowTop }}
                  >
                    <span className="absolute right-0.5 -translate-y-1/2 rounded bg-rose-500 px-1 py-0.5 text-[9px] font-semibold leading-none text-white">
                      {now.toFormat('HH:mm')}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="relative flex flex-1" style={{ height: gridHeight }}>
                <div className="pointer-events-none absolute inset-0 z-0">
                  {Array.from({ length: HOUR_COUNT * 2 }, (_, index) => {
                    const isHour = index % 2 === 1;
                    return (
                      <div
                        key={index}
                        className={cn(
                          'absolute inset-x-0 border-t',
                          isHour ? 'border-slate-200' : 'border-dashed border-slate-100',
                        )}
                        style={{ top: ((index + 1) * hourHeight) / 2 }}
                      />
                    );
                  })}
                </div>

                {dates.map((date) => (
                  <div
                    key={date}
                    className={cn(DAY_COLUMN_CLASS, 'relative transition-colors hover:bg-slate-50/70')}
                    onClick={(event) => handleSlotClick(event, date)}
                  >
                    {(lessonsByDate.get(date) ?? []).map((lesson) => (
                      <LessonBlock
                        key={lesson.id}
                        lesson={lesson}
                        hourHeight={hourHeight}
                        onOpen={() => onOpenLesson(lesson, date)}
                        onToggleComplete={() => onToggleComplete(lesson)}
                      />
                    ))}
                  </div>
                ))}

                {showNowLine ? (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                    style={{ top: nowTop }}
                  >
                    <span className="-ml-1 h-2 w-2 rounded-full bg-rose-500" />
                    <span className="h-0.5 flex-1 bg-rose-500" />
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function LessonBlock({
  lesson,
  hourHeight,
  onOpen,
  onToggleComplete,
}: {
  lesson: Lesson;
  hourHeight: number;
  onOpen: () => void;
  onToggleComplete: () => void;
}) {
  const startMinutes = Math.max(START_HOUR * 60, toMinutes(lesson.startTime));
  const endMinutes = Math.min(END_HOUR * 60, toMinutes(lesson.endTime));
  if (endMinutes <= startMinutes) return null;

  const fullHeight = ((endMinutes - startMinutes) / 60) * hourHeight;
  const top = ((startMinutes - START_HOUR * 60) / 60) * hourHeight;
  const done = lesson.isCompleted;
  // 班课取 order 最小的第一位学生；老数据 null 时按学生 ID 稳定哈希
  const firstStudent = lesson.students[0];
  const palette = resolveStudentStyle(firstStudent?.id, firstStudent?.style);
  const twoLines = fullHeight >= 21;
  const threeLines = fullHeight >= 40;

  const pressTimer = useRef<number | null>(null);
  const pressOrigin = useRef({ x: 0, y: 0 });
  const longPressFired = useRef(false);

  const clearPressTimer = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  useEffect(() => clearPressTimer, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const isNarrow = window.matchMedia('(max-width: 639px)').matches;
    if (event.pointerType !== 'touch' && !isNarrow) return;
    longPressFired.current = false;
    pressOrigin.current = { x: event.clientX, y: event.clientY };
    clearPressTimer();
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      longPressFired.current = true;
      if (typeof navigator.vibrate === 'function') navigator.vibrate(10);
      onOpen();
    }, 500);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pressTimer.current === null) return;
    const dx = event.clientX - pressOrigin.current.x;
    const dy = event.clientY - pressOrigin.current.y;
    if (Math.hypot(dx, dy) > 10) clearPressTimer();
  };

  return (
    <div
      data-lesson-block
      role="button"
      tabIndex={0}
      title={`${lesson.studentSummary} · ${SUBJECT_LABELS[lesson.subject]} · ${lesson.startTime}-${lesson.endTime}`}
      onClick={(event) => {
        event.stopPropagation();
        if (longPressFired.current) {
          longPressFired.current = false;
          return;
        }
        onToggleComplete();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.stopPropagation();
          onToggleComplete();
        }
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearPressTimer}
      onPointerCancel={clearPressTimer}
      onPointerLeave={clearPressTimer}
      onContextMenu={(event) => event.preventDefault()}
      className="group absolute left-0.5 right-0.5 z-10 cursor-pointer select-none rounded-lg transition hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-ink focus-visible:ring-offset-1"
      style={{
        top: top + 1,
        height: Math.max(fullHeight - 2, 14),
        backgroundColor: palette.backgroundColor,
        backgroundImage: palette.backgroundImage,
        filter: done ? 'grayscale(1) opacity(0.55)' : undefined,
      }}
    >
      <div className="flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-lg px-2 text-center">
        <p
          className={cn(
            'w-full truncate font-semibold leading-none text-slate-900',
            threeLines ? 'text-[11px]' : 'text-[10px]',
          )}
        >
          {lesson.studentSummary}
          {twoLines ? null : ` · ${SUBJECT_LABELS[lesson.subject]}`}
        </p>
        {twoLines ? (
          <p
            className={cn(
              'w-full truncate leading-none text-slate-700',
              threeLines ? 'mt-1 text-[10px]' : 'text-[9px]',
            )}
          >
            {SUBJECT_LABELS[lesson.subject]}
          </p>
        ) : null}
        {threeLines ? (
          <p className="mt-1 w-full truncate text-[9px] leading-none text-slate-600">
            {lesson.startTime}-{lesson.endTime}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        title="编辑课程"
        aria-label="编辑课程"
        onClick={(event) => {
          event.stopPropagation();
          onOpen();
        }}
        className="pointer-events-none absolute right-0.5 top-0.5 z-20 hidden h-6 w-6 items-center justify-center rounded-full bg-white/85 text-slate-600 opacity-0 shadow-sm hover:text-slate-900 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-visible:pointer-events-auto group-focus-visible:opacity-100 focus:pointer-events-auto focus:opacity-100 sm:flex"
      >
        <Pencil size={14} strokeWidth={2} />
      </button>
    </div>
  );
}
