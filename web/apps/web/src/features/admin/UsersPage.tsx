import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, KeyRound, Plus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '../../api/client';
import { Badge, Button, EmptyState, Field, Input, Modal, Select, Spinner } from '../../components/ui';
import { useMe } from '../auth/useAuth';
import type { AdminUser } from '../../api/types';

const ROLE_LABELS: Record<AdminUser['role'], string> = {
  admin: '管理员',
  teacher: '教师',
};

function formatDate(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function UsersPage() {
  const me = useMe();
  const user = me.data?.user;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [resetting, setResetting] = useState<AdminUser | null>(null);

  const query = useQuery({
    queryKey: ['adminUsers'],
    queryFn: () => api<{ users: AdminUser[] }>('/api/admin/users'),
    enabled: user?.role === 'admin',
  });

  if (!user) return <Spinner label="加载账号…" />;
  if (user.role !== 'admin') {
    return (
      <EmptyState
        title="无权访问"
        description="只有管理员可以管理账号。"
        action={
          <Button size="sm" variant="secondary" onClick={() => navigate('/settings')}>
            返回设置
          </Button>
        }
      />
    );
  }

  const users = query.data?.users ?? [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => navigate('/settings')} aria-label="返回设置">
            <ArrowLeft size={16} />
          </Button>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">账号管理</h1>
            <p className="text-xs text-slate-500">共 {users.length} 个账号</p>
          </div>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus size={15} /> 创建账号
        </Button>
      </div>

      {query.isLoading ? (
        <Spinner label="加载账号…" />
      ) : query.isError ? (
        <EmptyState title="加载失败" description={errorMessage(query.error)} />
      ) : users.length === 0 ? (
        <EmptyState
          title="还没有账号"
          description="创建账号后，对方即可使用账号和密码登录。"
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              创建账号
            </Button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-100 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">账号</th>
                <th className="px-4 py-2.5 font-medium">昵称</th>
                <th className="px-4 py-2.5 font-medium">角色</th>
                <th className="px-4 py-2.5 font-medium">邮箱</th>
                <th className="px-4 py-2.5 font-medium">创建时间</th>
                <th className="px-4 py-2.5 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {users.map((item) => (
                <tr key={item.id} className="border-b border-slate-50 last:border-0">
                  <td className="px-4 py-2.5 font-medium text-slate-900">{item.username}</td>
                  <td className="px-4 py-2.5 text-slate-700">{item.displayName || '—'}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={item.role === 'admin' ? 'violet' : 'brand'}>{ROLE_LABELS[item.role]}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{item.email || '—'}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{formatDate(item.createdAt)}</td>
                  <td className="px-4 py-2.5 text-right">
                    <Button size="sm" variant="ghost" onClick={() => setResetting(item)}>
                      <KeyRound size={14} /> 重置密码
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={createOpen} title="创建账号" onClose={() => setCreateOpen(false)}>
        <CreateUserForm
          onCreated={() => {
            setCreateOpen(false);
            void queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
          }}
        />
      </Modal>

      <Modal open={!!resetting} title={`重置密码${resetting ? ` · ${resetting.username}` : ''}`} onClose={() => setResetting(null)}>
        {resetting ? (
          <ResetPasswordForm
            user={resetting}
            onDone={() => {
              setResetting(null);
              void queryClient.invalidateQueries({ queryKey: ['adminUsers'] });
            }}
          />
        ) : null}
      </Modal>

      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
        <Users size={14} className="text-brand-ink" />
        账号创建后，对方可在登录页使用「账号 + 密码」登录；管理员可随时重置密码。
      </div>
    </div>
  );
}

function CreateUserForm({ onCreated }: { onCreated: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<AdminUser['role']>('teacher');

  const mutation = useMutation({
    mutationFn: () =>
      api<{ user: AdminUser }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          password,
          displayName: displayName.trim(),
          role,
        }),
      }),
    onSuccess: () => {
      toast.success('账号已创建');
      onCreated();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate();
      }}
    >
      <Field label="账号" hint="3–32 位字母、数字或下划线，登录时不区分大小写">
        <Input
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          minLength={3}
          maxLength={32}
          required
        />
      </Field>
      <Field label="初始密码" hint="至少 8 位">
        <Input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          maxLength={72}
          required
        />
      </Field>
      <Field label="昵称" hint="选填，默认使用账号">
        <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={64} />
      </Field>
      <Field label="角色">
        <Select value={role} onChange={(event) => setRole(event.target.value as AdminUser['role'])}>
          <option value="teacher">教师</option>
          <option value="admin">管理员</option>
        </Select>
      </Field>
      {mutation.isError ? <p className="text-sm text-rose-600">{errorMessage(mutation.error)}</p> : null}
      <div className="flex justify-end gap-2">
        <Button type="submit" size="sm" disabled={mutation.isPending}>
          {mutation.isPending ? '创建中…' : '创建账号'}
        </Button>
      </div>
    </form>
  );
}

function ResetPasswordForm({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const [password, setPassword] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      api(`/api/admin/users/${user.id}/password`, {
        method: 'POST',
        body: JSON.stringify({ password }),
      }),
    onSuccess: () => {
      toast.success(`已重置 ${user.username} 的密码`);
      onDone();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate();
      }}
    >
      <Field label="新密码" hint="至少 8 位">
        <Input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          maxLength={72}
          required
        />
      </Field>
      <p className="text-xs text-slate-500">重置后该账号的其他登录状态会失效，需要用新密码重新登录。</p>
      {mutation.isError ? <p className="text-sm text-rose-600">{errorMessage(mutation.error)}</p> : null}
      <div className="flex justify-end gap-2">
        <Button type="submit" size="sm" disabled={mutation.isPending || password.length < 8}>
          {mutation.isPending ? '重置中…' : '确认重置'}
        </Button>
      </div>
    </form>
  );
}
