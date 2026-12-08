import { Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BarChart3, CalendarDays, LogOut, Settings, Users } from 'lucide-react';
import { cn, BrandName } from './ui';
import { useLogout, useMe } from '../features/auth/useAuth';

const navItems = [
  { to: '/schedule', label: '课表', icon: CalendarDays },
  { to: '/students', label: '学生', icon: Users },
  { to: '/stats', label: '统计', icon: BarChart3 },
  { to: '/settings', label: '设置', icon: Settings },
];

export function ProtectedShell() {
  const me = useMe();
  if (me.isLoading) {
    return (
      <div className="flex min-h-full items-center justify-center text-sm text-slate-500">
        <span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand-ink" />
        正在检查登录状态…
      </div>
    );
  }
  if (me.isError || !me.data) return <Navigate to="/login" replace />;
  if (me.data.user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <AppShell displayName={me.data.user.displayName} />;
}

function AppShell({ displayName }: { displayName: string }) {
  const navigate = useNavigate();
  const logout = useLogout();

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-30 border-b border-brand-ink/10 bg-brand-fill">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-3 sm:px-6">
          <div className="flex min-w-0 items-center">
            <BrandName className="select-none whitespace-nowrap text-[19px] font-normal" />
          </div>

          <nav className="ml-4 hidden items-center gap-1 sm:flex">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition',
                    isActive
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-700 hover:bg-white/60 hover:text-slate-900',
                  )
                }
              >
                <item.icon size={16} />
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden max-w-32 truncate text-xs text-slate-700 sm:block">{displayName}</span>
            <button
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-white/60 hover:text-slate-900"
              title="退出登录"
              onClick={() => {
                if (!window.confirm('确定要退出登录吗？')) return;
                void logout().then(() => navigate('/login', { replace: true }));
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3 pb-[calc(4rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-10">
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
        <div className="grid grid-cols-4">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition',
                  isActive ? 'text-brand-deep' : 'text-slate-400',
                )
              }
            >
              <item.icon size={20} />
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
