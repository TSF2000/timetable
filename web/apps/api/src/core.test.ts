import { describe, expect, it } from 'vitest';
import { backupFileSchema, toISOSeconds } from '@timetable/shared';
import { computeStats } from './serializers.js';

describe('computeStats', () => {
  it('只有正课计入应收，复习/试听只计入累计已上', () => {
    const stats = computeStats(120, {
      remaining: 8,
      completed: 5,
      billable: 3,
      received: 300,
    });
    expect(stats.remainingLessons).toBe(8);
    expect(stats.completedCount).toBe(5);
    expect(stats.billableCount).toBe(3);
    expect(stats.totalDue).toBe(360);
    expect(stats.outstanding).toBe(60);
  });

  it('欠费不会为负数', () => {
    const stats = computeStats(100, {
      remaining: 0,
      completed: 1,
      billable: 1,
      received: 500,
    });
    expect(stats.outstanding).toBe(0);
  });
});

describe('backup schema', () => {
  const base = {
    version: 1,
    exportedAt: '2026-12-07T08:00:00Z',
    students: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: '张三',
        stage: 'junior1',
        note: '',
        pricePerLesson: 120,
        paymentMethod: '微信',
        createdAt: '2026-12-01T00:00:00Z',
      },
    ],
    payments: [],
    lessons: [],
  };

  it('接受 iOS 风格的无毫秒 ISO 时间', () => {
    expect(backupFileSchema.safeParse(base).success).toBe(true);
  });

  it('拒绝引用不存在的学生', () => {
    const invalid = {
      ...base,
      lessons: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          kind: 'regular',
          subject: 'vocabulary',
          stage: 'junior1',
          format: 'offline',
          classKind: 'oneOnOne',
          startDate: '2026-12-07T10:00:00Z',
          endDate: '2026-12-07T11:00:00Z',
          isCompleted: false,
          reminderEnabled: true,
          reminderMinutes: 15,
          seriesID: null,
          createdAt: '2026-12-01T00:00:00Z',
          participants: [
            {
              studentID: '33333333-3333-4333-8333-333333333333',
              order: 0,
              consumedPaymentID: null,
            },
          ],
        },
      ],
    };
    expect(backupFileSchema.safeParse(invalid).success).toBe(false);
  });
});

describe('date serialization', () => {
  it('输出不带毫秒的 UTC 时间', () => {
    expect(toISOSeconds(new Date('2026-12-07T08:00:00.123Z'))).toBe('2026-12-07T08:00:00Z');
  });
});
