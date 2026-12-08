import type { ClassKind, LessonFormat, LessonKind, PaymentKind, Stage, Subject } from '@timetable/shared';

export interface User {
  id: number;
  username: string;
  email: string | null;
  displayName: string;
  role: 'admin' | 'teacher';
  mustChangePassword: boolean;
  timezone: string;
  defaultReminderMinutes: number;
}

export interface AdminUser extends User {
  createdAt: string;
}

export interface StudentPrice {
  subject: Subject;
  format: LessonFormat | null;
  classKind: ClassKind | null;
  price: number;
}

export interface CourseTypeStats {
  subject: Subject;
  format: LessonFormat;
  classKind: ClassKind;
  remainingLessons: number;
  completedCount: number;
  billableCount: number;
  totalDue: number;
  totalReceived: number;
  outstanding: number;
}

export interface Student {
  id: string;
  name: string;
  stage: Stage;
  note: string;
  pricePerHour: number;
  paymentMethod: string;
  /** 课程块风格 0–11；null 为老数据，前端按 id 稳定哈希 */
  style: number | null;
  createdAt: string;
  prices: StudentPrice[];
  remainingLessons: number;
  completedCount: number;
  billableCount: number;
  totalReceived: number;
  totalDue: number;
  outstanding: number;
  types: CourseTypeStats[];
}

export interface LessonStudent {
  id: string;
  name: string;
  stage: Stage;
  style: number | null;
  price: number;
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
  subject: Subject;
  format: LessonFormat;
  classKind: ClassKind;
  unitPrice: number;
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
