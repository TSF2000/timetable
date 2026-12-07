import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarDays, Database, Download, Home, RefreshCw, Smartphone, Upload, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '../../api/client';
import { Button, Field, Input, Select, Spinner } from '../../components/ui';
import { useLogout, useMe } from '../auth/useAuth';
import { isIOS, isStandalone, promptInstall, useInstallAvailable } from './pwa';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function SettingsPage() {
  const me = useMe();
  const user = me.data?.user;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const logout = useLogout();
  const fileRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [reminderMinutes, setReminderMinutes] = useState(String(user?.defaultReminderMinutes ?? 15));
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ students: number; lessons: number; payments: number; snapshot: string } | null>(null);
  const installAvailable = useInstallAvailable();
  const [standalone, setStandalone] = useState(() => isStandalone());

  const saveProfile = useMutation({
    mutationFn: () =>
      api('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          email: email.trim(),
          defaultReminderMinutes: Number(reminderMinutes) || 15,
        }),
      }),
    onSuccess: () => {
      toast.success('资料已保存');
      void queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const changePassword = useMutation({
    mutationFn: () =>
      api('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    onSuccess: () => {
      toast.success('密码已修改');
      setCurrentPassword('');
      setNewPassword('');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const calendarQuery = useQuery({
    queryKey: ['calendarToken'],
    queryFn: () => api<{ token: string; path: string; webcalUrl: string }>('/api/calendar/token'),
  });

  const rotateCalendar = useMutation({
    mutationFn: () => api<{ token: string; path: string; webcalUrl: string }>('/api/calendar/token/rotate', { method: 'POST' }),
    onSuccess: (data) => {
      queryClient.setQueryData(['calendarToken'], data);
      toast.success('订阅地址已更新，旧地址立即失效');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!user) return <Spinner label="加载设置…" />;

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">设置</h1>
        <p className="text-xs text-slate-500">账号、提醒、日历订阅与备份</p>
      </div>

      <Section icon={<Smartphone size={16} />} title="账号">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="账号">
            <Input value={user.username} disabled />
          </Field>
          <Field label="邮箱" hint="选填，用于联系与找回">
            <Input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              maxLength={255}
            />
          </Field>
          <Field label="称呼">
            <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={64} />
          </Field>
          <Field label="默认提前提醒">
            <Select value={reminderMinutes} onChange={(event) => setReminderMinutes(event.target.value)}>
              {[5, 10, 15, 20, 30, 60].map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} 分钟
                </option>
              ))}
            </Select>
          </Field>
          <Field label="时区">
            <Input value={user.timezone} disabled />
          </Field>
        </div>
        <div className="mt-2 flex justify-end">
          <Button size="sm" onClick={() => saveProfile.mutate()} disabled={saveProfile.isPending}>
            保存资料
          </Button>
        </div>
      </Section>

      {user.role === 'admin' ? (
        <Section icon={<Users size={16} />} title="账号管理">
          <p className="text-xs text-slate-500">查看账号列表、创建账号或重置账号密码。</p>
          <div className="mt-3">
            <Button size="sm" variant="secondary" onClick={() => navigate('/admin/users')}>
              <Users size={14} /> 进入账号管理
            </Button>
          </div>
        </Section>
      ) : null}

      <Section icon={<Home size={16} />} title="添加到桌面">
        {standalone ? (
          <p className="text-xs text-brand-text">已添加到主屏幕，可以从桌面图标直接打开排课。</p>
        ) : (
          <>
            <p className="text-xs text-slate-500">
              {installAvailable
                ? '点击下面的按钮，即可像 App 一样从手机桌面打开排课。'
                : isIOS()
                  ? 'iPhone / iPad 需手动添加：点击浏览器底部的「分享」按钮，选择「添加到主屏幕」。'
                  : '点击下面的按钮安装；若浏览器不支持，请通过浏览器菜单中的「安装应用 / 添加到主屏幕」完成。'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={async () => {
                  const outcome = await promptInstall();
                  if (outcome === 'accepted') {
                    setStandalone(true);
                    toast.success('已添加到桌面');
                  } else if (outcome === 'unavailable') {
                    toast.info(
                      isIOS()
                        ? 'iOS 需手动添加：点击浏览器底部的「分享」按钮，选择「添加到主屏幕」'
                        : '当前浏览器不支持一键添加，请通过浏览器菜单中的「安装应用 / 添加到主屏幕」完成',
                      { duration: 8000 },
                    );
                  }
                }}
              >
                <Smartphone size={14} /> 一键添加到桌面
              </Button>
            </div>
          </>
        )}
      </Section>

      <Section icon={<Bell size={16} />} title="通知提醒">
        <p className="text-xs text-slate-500">
          iPhone 需要先把本站添加到主屏幕，再从主屏幕打开并允许通知；Web Push 需要 HTTPS 或 localhost。
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <PushButton />
        </div>
      </Section>

      <Section icon={<CalendarDays size={16} />} title="日历订阅">
        <p className="text-xs text-slate-500">把下面的地址添加到系统日历，可只读查看未来课程；轮换后旧地址立即失效。</p>
        {calendarQuery.isLoading ? (
          <p className="mt-2 text-xs text-slate-400">生成订阅地址…</p>
        ) : calendarQuery.data ? (
          <div className="mt-2 flex flex-col gap-2">
            <Input readOnly value={calendarQuery.data.webcalUrl} onFocus={(event) => event.currentTarget.select()} />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(calendarQuery.data!.webcalUrl);
                    toast.success('已复制订阅地址');
                  } catch {
                    window.prompt('复制下面的订阅地址', calendarQuery.data!.webcalUrl);
                  }
                }}
              >
                复制地址
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (window.confirm('轮换后旧订阅地址会立即失效，需要重新订阅。确认轮换？')) rotateCalendar.mutate();
                }}
              >
                <RefreshCw size={14} /> 轮换地址
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-rose-500">{errorMessage(calendarQuery.error)}</p>
        )}
      </Section>

      <Section icon={<Database size={16} />} title="备份">
        <p className="text-xs text-slate-500">
          导出 JSON 与 iOS 版结构兼容，可直接在 iOS 导入；导入会覆盖当前账号的数据，导入前会自动保存快照。
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a href="/api/backup/export">
            <Button size="sm" variant="secondary">
              <Download size={14} /> 导出 JSON
            </Button>
          </a>
          <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()} disabled={importing}>
            <Upload size={14} /> {importing ? '导入中…' : '导入 JSON'}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              if (file.size > 20 * 1024 * 1024) {
                toast.error('文件超过 20 MB，无法导入');
                return;
              }
              if (!window.confirm(`将用「${file.name}」覆盖当前账号的学生、课程与收款，确认导入？`)) return;
              setImporting(true);
              setImportResult(null);
              try {
                const text = await file.text();
                const json = JSON.parse(text);
                const result = await api<{ students: number; lessons: number; payments: number; snapshot: string }>(
                  '/api/backup/import',
                  { method: 'POST', body: JSON.stringify(json) },
                );
                setImportResult(result);
                toast.success('导入完成');
                void queryClient.invalidateQueries();
              } catch (error) {
                toast.error(errorMessage(error));
              } finally {
                setImporting(false);
              }
            }}
          />
        </div>
        {importResult ? (
          <div className="mt-2 rounded-xl bg-brand-fill px-3 py-2 text-xs text-brand-deep">
            已恢复 {importResult.students} 名学生、{importResult.lessons} 节课、{importResult.payments} 条收款。
            <a className="ml-2 underline" href={`/api/backup/pre-import/${importResult.snapshot}`}>
              下载导入前快照
            </a>
          </div>
        ) : null}
      </Section>

      <Section icon={<Database size={16} />} title="修改密码">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="当前密码">
            <Input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          </Field>
          <Field label="新密码" hint="至少 8 位">
            <Input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
          </Field>
        </div>
        <div className="mt-2 flex justify-end">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => changePassword.mutate()}
            disabled={changePassword.isPending || !currentPassword || newPassword.length < 8}
          >
            修改密码
          </Button>
        </div>
      </Section>

      <div className="flex justify-center py-2">
        <Button
          variant="ghost"
          onClick={() => {
            if (!window.confirm('确定要退出登录吗？')) return;
            void logout().then(() => navigate('/login', { replace: true }));
          }}
        >
          退出登录
        </Button>
      </div>
    </div>
  );
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
        <span className="text-brand-ink">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function PushButton() {
  const [busy, setBusy] = useState(false);
  const [subscribed, setSubscribed] = useState<boolean | null>(null);

  const check = async () => {
    if (!('serviceWorker' in navigator)) return;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    setSubscribed(!!subscription);
  };

  useEffect(() => {
    void check();
  }, []);

  const enable = async () => {
    setBusy(true);
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        toast.error('当前浏览器不支持 Web Push');
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        toast.error('未获得通知权限');
        return;
      }
      const { publicKey } = await api<{ publicKey: string }>('/api/push/public-key');
      if (!publicKey) {
        toast.error('服务端未配置 VAPID 密钥');
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      await api('/api/push/subscriptions', { method: 'POST', body: JSON.stringify(subscription.toJSON()) });
      setSubscribed(true);
      toast.success('推送已启用');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await api('/api/push/subscriptions', {
          method: 'DELETE',
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      toast.success('已关闭推送');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {subscribed ? (
        <Button size="sm" variant="secondary" onClick={disable} disabled={busy}>
          关闭推送
        </Button>
      ) : (
        <Button size="sm" onClick={enable} disabled={busy}>
          <Bell size={14} /> {busy ? '处理中…' : '启用推送'}
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        onClick={async () => {
          try {
            const result = await api<{ sent: number; failed: number }>('/api/push/test', { method: 'POST' });
            toast.success(`测试通知：成功 ${result.sent}，失败 ${result.failed}`);
          } catch (error) {
            toast.error(errorMessage(error));
          }
        }}
      >
        发送测试通知
      </Button>
      {subscribed === false ? <span className="text-[11px] text-slate-400">当前设备未订阅</span> : null}
    </div>
  );
}
