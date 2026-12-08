import { useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import { api, errorMessage } from '../../api/client';
import { BrandName, Button, Field, Input } from '../../components/ui';
import type { User } from '../../api/types';
import { useMe } from './useAuth';

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-b from-brand-wash via-slate-50 to-slate-100 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-fill text-brand-deep shadow-sm ring-1 ring-inset ring-brand-ink/10">
            <CalendarDays size={24} />
          </div>
          <h1 className="text-xl font-normal">
            <BrandName />
          </h1>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">{children}</div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      api<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(['me'], data);
      navigate(data.user.mustChangePassword ? '/change-password' : '/schedule', { replace: true });
    },
  });

  return (
    <AuthShell>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <Field label="账号" hint="字母、数字或下划线，3–32 位">
          <Input
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            minLength={3}
            maxLength={32}
            required
          />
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
    </AuthShell>
  );
}

export function ChangePasswordPage() {
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      api('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    onSuccess: () => {
      queryClient.setQueryData<{ user: User }>(['me'], (old) =>
        old ? { user: { ...old.user, mustChangePassword: false } } : old,
      );
      navigate('/schedule', { replace: true });
    },
  });

  if (me.isLoading) {
    return (
      <AuthShell>
        <p className="flex items-center justify-center gap-2 py-4 text-sm text-slate-500">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand-ink" />
          正在检查登录状态…
        </p>
      </AuthShell>
    );
  }
  if (!me.data) return <Navigate to="/login" replace />;
  if (!me.data.user.mustChangePassword) return <Navigate to="/schedule" replace />;

  const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;
  const canSubmit =
    !mutation.isPending &&
    currentPassword.length > 0 &&
    newPassword.length >= 8 &&
    confirmPassword === newPassword;

  return (
    <AuthShell>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">设置新密码</h2>
          <p className="mt-1 text-xs text-slate-500">
            首次登录需要修改初始密码，修改成功后才能进入主界面。
          </p>
          <p className="mt-1 text-xs text-slate-400">账号：{me.data.user.username}</p>
        </div>
        <Field label="当前密码（初始密码）">
          <Input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
          />
        </Field>
        <Field label="新密码" hint="至少 8 位">
          <Input
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            minLength={8}
            maxLength={72}
            required
          />
        </Field>
        <Field label="确认新密码">
          <Input
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            minLength={8}
            maxLength={72}
            required
          />
        </Field>
        {mismatch ? <p className="text-sm text-rose-600">两次输入的新密码不一致</p> : null}
        {mutation.isError ? <p className="text-sm text-rose-600">{errorMessage(mutation.error)}</p> : null}
        <Button type="submit" disabled={!canSubmit}>
          {mutation.isPending ? '保存中…' : '保存并进入'}
        </Button>
      </form>
    </AuthShell>
  );
}
