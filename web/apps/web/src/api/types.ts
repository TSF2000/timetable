import type { ClassKind, LessonFormat, LessonKind, PaymentKind, Stage, Subject } from '@timetable/shared';

export interface User {
  id: number;
  email: string;
  displayName: string;
  role: 'admin' | 'teacher';
  timezone: string;
  defaultReminderMinutes: number;
}

export interface Student {
  id: string;
  name: string;
  stage: Stage;
  note: string;
  pricePerLesson: number;
  paymentMethod: string;
  createdAt: string;
  remainingLessons: number;
  completedCount: number;
  billableCount: number;
  totalReceived: number;
  totalDue: number;
  outstanding: number;
}

export interface LessonStudent {
  id: string;
  name: string;
  stage: Stage;
  pricePerLesson: number;
  order: number;
  consumedPaymentId: string | null;
}

export interface Lesson {
  id: string;
  seriesId: string | null;
  kind: LessonKind;
  subject: Subject;
  stage: Stage;
  format: LessonFormat;
  classKind: ClassKind;
  startAt: string;
  endAt: string;
  date: string;
  startTime: string;
  endTime: string;
  isCompleted: boolean;
  completedAt: string | null;
  reminderEnabled: boolean;
  reminderMinutes: number;
  studentSummary: string;
  students: LessonStudent[];
}

export interface Payment {
  id: string;
  studentId: string;
  kind: PaymentKind;
  amount: number;
  lessonCount: number;
  remainingLessons: number;
  date: string;
  paymentMethod: string;
  note: string;
  createdAt: string;
  studentName?: string;
}

export interface StudentDetail {
  student: Student;
  payments: Payment[];
  lessons: Lesson[];
}

export interface StatsResponse {
  range: { from: string; to: string };
  lessons: { total: number; regular: number; review: number; trial: number };
  payments: { total: number };
  byStudent: {
    studentId: string;
    name: string;
    total: number;
    regular: number;
    review: number;
    trial: number;
    paymentTotal: number;
  }[];
}
