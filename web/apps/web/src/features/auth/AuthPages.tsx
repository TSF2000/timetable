import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import { api, errorMessage } from '../../api/client';
import { Button, Field, Input } from '../../components/ui';
import type { User } from '../../api/types';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-b from-teal-50 via-slate-50 to-slate-100 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-md">
            <CalendarDays size={24} />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-500">{subtitle}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">{children}</div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      api<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['me'], data);
      navigate('/schedule', { replace: true });
    },
  });

  return (
    <AuthShell title="登录排课" subtitle="账号数据相互隔离，只看到自己的课表">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <Field label="邮箱">
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="密码">
          <Input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        {mutation.isError ? <p className="text-sm text-rose-600">{errorMessage(mutation.error)}</p> : null}
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? '登录中…' : '登录'}
        </Button>
      </form>
      <p className="mt-4 text-center text-xs text-slate-500">
        还没有账号？{' '}
        <Link className="font-medium text-teal-700 hover:underline" to="/register">
          注册
        </Link>
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      api<{ user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          displayName: displayName || undefined,
          inviteCode: inviteCode || undefined,
        }),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['me'], data);
      navigate('/schedule', { replace: true });
    },
  });

  return (
    <AuthShell title="注册账号" subtitle="本地默认开放注册，云端部署时可要求邀请码">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <Field label="称呼" hint="可留空，默认使用邮箱前缀">
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="王老师" />
        </Field>
        <Field label="邮箱">
          <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="密码" hint="至少 8 位">
          <Input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />
        </Field>
        <Field label="邀请码" hint="仅邀请制部署需要填写">
          <Input value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} placeholder="可留空" />
        </Field>
        {mutation.isError ? <p className="text-sm text-rose-600">{errorMessage(mutation.error)}</p> : null}
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? '注册中…' : '注册并登录'}
        </Button>
      </form>
      <p className="mt-4 text-center text-xs text-slate-500">
        已有账号？{' '}
        <Link className="font-medium text-teal-700 hover:underline" to="/login">
          登录
        </Link>
      </p>
    </AuthShell>
  );
}
