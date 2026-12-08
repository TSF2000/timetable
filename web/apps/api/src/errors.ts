import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: { field?: string; message: string }[],
  ) {
    super(message);
  }
}

export function parseOrThrow<T>(result: { success: true; data: T } | { success: false; error: ZodError }): T {
  if (result.success) return result.data;
  throw new AppError(
    422,
    'VALIDATION_ERROR',
    '请求参数不合法',
    result.error.issues.map((issue) => ({
      field: issue.path.join('.') || undefined,
      message: issue.message,
    })),
  );
}

export function notFound(message = '资源不存在') {
  return new AppError(404, 'NOT_FOUND', message);
}

export function forbidden(message = '无权访问该资源') {
  return new AppError(403, 'FORBIDDEN', message);
}

export async function errorHandler(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      error: { code: error.code, message: error.message, details: error.details },
    });
  }
  if (error instanceof ZodError) {
    return reply.status(422).send({
      error: {
        code: 'VALIDATION_ERROR',
        message: '请求参数不合法',
        details: error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      },
    });
  }
  const err = error as { statusCode?: number; code?: string; message?: string };
  if (err.statusCode === 429) {
    return reply.status(429).send({ error: { code: 'RATE_LIMITED', message: '请求过于频繁，请稍后再试' } });
  }
  if (err.statusCode === 413) {
    return reply.status(413).send({ error: { code: 'PAYLOAD_TOO_LARGE', message: '请求内容过大' } });
  }
  request.log.error(
    { err: error, method: request.method, path: request.url, status: 500, ip: request.ip },
    '请求处理异常',
  );
  return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: '服务器内部错误' } });
}
