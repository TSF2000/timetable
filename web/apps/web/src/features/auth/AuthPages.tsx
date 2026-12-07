import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import { api, errorMessage } from '../../api/client';
import { BrandName, Button, Field, Input } from '../../components/ui';
import type { User } from '../../api/types';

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
      navigate('/schedule', { replace: true });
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
