import { describe, expect, it } from 'vitest';
import { backupFileSchema, toISOSeconds } from '@timetable/shared';
import { computeStats } from './serializers.js';

describe('computeStats', () => {
  it('按课程类型分别计算欠费后汇总，只有正课计入应收', () => {
    const stats = computeStats([
      {
        subject: 'vocabulary',
        format: 'offline',
        classKind: 'oneOnOne',
        remainingLessons: 8,
        completedCount: 5,
        billableCount: 3,
        totalDue: 360,
        totalReceived: 300,
      },
      {
        subject: 'grammar',
        format: 'online',
        classKind: 'group',
        remainingLessons: 2,
        completedCount: 2,
        billableCount: 2,
        totalDue: 240,
        totalReceived: 0,
      },
    ]);
    expect(stats.remainingLessons).toBe(10);
    expect(stats.completedCount).toBe(7);
    expect(stats.billableCount).toBe(5);
    expect(stats.totalDue).toBe(600);
    expect(stats.totalReceived).toBe(300);
    expect(stats.outstanding).toBe(300);
    expect(stats.types[0].outstanding).toBe(60);
    expect(stats.types[1].outstanding).toBe(240);
  });

  it('某类型多收款不会抵扣其他类型的欠费，且欠费不为负', () => {
    const stats = computeStats([
      {
        subject: 'vocabulary',
        format: 'offline',
        classKind: 'oneOnOne',
        remainingLessons: 0,
        completedCount: 1,
        billableCount: 1,
        totalDue: 100,
        totalReceived: 500,
      },
      {
        subject: 'grammar',
        format: 'offline',
        classKind: 'oneOnOne',
        remainingLessons: 0,
        completedCount: 2,
        billableCount: 2,
        totalDue: 200,
        totalReceived: 0,
      },
    ]);
    expect(stats.types[0].outstanding).toBe(0);
    expect(stats.outstanding).toBe(200);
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
        pricePerHour: 120,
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
