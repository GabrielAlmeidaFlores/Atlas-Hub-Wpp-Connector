import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ClipboardList,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  QrCode,
  Webhook,
  X,
} from 'lucide-react';
import { Logo } from '@/components/shared/logo';
import { Tooltip } from '@/components/ui/tooltip';
import { IconButton } from '@/components/ui/icon-button';
import { NavButton } from '@/components/ui/nav-button';
import { useAuth } from '@/lib/auth/AuthContext';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/connection', label: 'Conexão', icon: QrCode, end: false },
  { to: '/queue', label: 'Fila', icon: ListOrdered, end: false },
  { to: '/dlq', label: 'DLQ', icon: AlertTriangle, end: false },
  { to: '/jobs', label: 'Jobs', icon: ClipboardList, end: false },
  { to: '/worker', label: 'Worker', icon: Activity, end: false },
  { to: '/endpoints', label: 'Endpoints', icon: Webhook, end: false },
  { to: '/api-keys', label: 'API keys', icon: KeyRound, end: false },
] as const;

const PAGE_LABELS: Record<string, string> = {
  '/': 'Dashboard',
  '/connection': 'Conexão',
  '/queue': 'Fila',
  '/dlq': 'DLQ',
  '/jobs': 'Jobs',
  '/worker': 'Worker',
  '/endpoints': 'Endpoints',
  '/api-keys': 'API keys',
};

function Sidebar({ onClose }: { readonly onClose?: () => void }): ReactNode {
  const { session, signOut } = useAuth();
  const navigate = useNavigate();
  const email = session?.email ?? '';
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async (): Promise<void> => {
    setIsLoggingOut(true);
    try {
      await signOut();
      navigate('/login');
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className="flex h-[4.25rem] items-center justify-between border-b border-sidebar-border px-5">
        <Logo size="lg" />
        {onClose !== undefined ? (
          <IconButton label="Fechar menu" variant="outline" className="lg:hidden" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconButton>
        ) : null}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5">
        <p className="mb-3 px-3 text-[11px] font-medium text-muted-foreground">MENU</p>
        <ul className="space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onClose}
                className={({ isActive }) => cn('nav-item', isActive && 'nav-item-active')}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-sidebar-border p-4">
        <div className="mb-3 flex items-center gap-3 px-1 py-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-navy-200 bg-navy-50 text-[11px] font-bold text-navy">
            {email.length > 0 ? email.charAt(0).toUpperCase() : 'A'}
          </div>
          <div className="min-w-0">
            <Tooltip content={email} side="top">
              <span className="block cursor-default truncate text-xs font-semibold text-foreground">
                {email}
              </span>
            </Tooltip>
            <p className="text-[10px] font-medium text-muted-foreground">Administrador</p>
          </div>
        </div>
        <NavButton
          tone="danger"
          icon={<LogOut className="h-4 w-4" />}
          isLoading={isLoggingOut}
          onClick={() => {
            void handleLogout();
          }}
        >
          Sair
        </NavButton>
      </div>
    </div>
  );
}

export function Layout(): ReactNode {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const currentLabel = PAGE_LABELS[location.pathname] ?? 'Administração';

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <aside className="hidden w-64 shrink-0 border-r border-sidebar-border min-[1000px]:block">
        <Sidebar />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 min-[1000px]:hidden">
          <div
            className="absolute inset-0 bg-navy-dark/40 backdrop-blur-[2px]"
            onClick={() => {
              setMobileOpen(false);
            }}
          />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-sidebar-border bg-sidebar shadow-xl">
            <Sidebar
              onClose={() => {
                setMobileOpen(false);
              }}
            />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="shrink-0 border-b border-border bg-card/95 backdrop-blur-sm">
          <div className="page-rail flex h-14 items-center gap-3">
            <IconButton
              label="Abrir menu"
              variant="outline"
              className="min-[1000px]:hidden"
              onClick={() => {
                setMobileOpen(true);
              }}
            >
              <Menu className="h-4 w-4" />
            </IconButton>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-medium uppercase tracking-widest text-muted-foreground">
                Admin
              </span>
              <span className="text-border">/</span>
              <span className="font-semibold text-foreground">{currentLabel}</span>
            </div>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
