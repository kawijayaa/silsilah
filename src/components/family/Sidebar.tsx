'use client';
import {
  BookOpen,
  Cake,
  ClipboardList,
  GitCompareArrows,
  LayoutDashboard,
  LogOut,
  Network,
  Settings2,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Role } from '@/lib/types';
import Brand from '../Brand';
import { PreferenceControls, usePreferences } from '../Preferences';
import { confirmDiscard } from '../progress';
import type { Page } from './types';

const sharedItems = [
  { id: 'tree', label: 'Silsilah keluarga', icon: Network },
  { id: 'relations', label: 'Cari hubungan', icon: GitCompareArrows },
  { id: 'birthdays', label: 'Ulang tahun', icon: Cake },
] as const;
const roleItems = {
  admin: [
    { id: 'requests', label: 'Permintaan', icon: ClipboardList },
    { id: 'manage', label: 'Kelola keluarga', icon: LayoutDashboard },
  ],
  family: [
    { id: 'proposals', label: 'Permintaan saya', icon: UserPlus },
    { id: 'account', label: 'Akun saya', icon: ShieldCheck },
  ],
} as const;

export default function Sidebar({
  role,
  username,
  page,
  pendingRequests,
  open,
  hidden,
  onNavigate,
  onClose,
  onHelp,
  onLogout,
}: {
  role: Role;
  username: string;
  page: Page;
  pendingRequests: number;
  /** Shown as a drawer on small screens. */
  open: boolean;
  hidden: boolean;
  onNavigate: (page: Page) => void;
  onClose: () => void;
  onHelp: () => void;
  onLogout: () => void;
}) {
  const { t } = usePreferences();
  return (
    <>
      <aside className={`sidebar ${open ? 'mobile-open' : ''}`} inert={hidden} aria-hidden={hidden}>
        <a
          href="/"
          className="brand"
          onClick={async (e) => {
            e.preventDefault();
            if (await confirmDiscard(true)) window.location.href = '/';
          }}
        >
          <Brand />
        </a>
        <Button
          size="icon"
          variant="ghost"
          className="mobile-navigation-close"
          aria-label={t('Tutup navigasi')}
          onClick={() => {
            onClose();
            document.querySelector<HTMLButtonElement>('.mobile-menu')?.focus();
          }}
        >
          <X size={22} />
        </Button>
        <nav aria-label={t('Navigasi utama')}>
          {[...sharedItems, ...roleItems[role]].map((item) => (
            <Button
              variant="bare"
              key={item.id}
              aria-label={t(item.label)}
              aria-current={page === item.id ? 'page' : undefined}
              className={`nav-item justify-start ${page === item.id ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <item.icon size={20} aria-hidden="true" />
              {t(item.label)}
              {item.id === 'requests' && pendingRequests > 0 && (
                <Badge
                  variant="secondary"
                  className="pending-badge"
                  aria-label={t('Permintaan menunggu tinjauan')}
                >
                  {pendingRequests}
                </Badge>
              )}
            </Button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Button variant="bare" className="nav-item" onClick={onHelp}>
            <BookOpen size={20} aria-hidden="true" />
            {t('Panduan singkat')}
          </Button>
          <div className="account">
            <span className="account-name">
              <strong>{username}</strong>
              <small>{t(role === 'admin' ? 'Pengelola' : 'Keluarga')}</small>
            </span>
            <Popover>
              <PopoverTrigger asChild>
                <Button size="icon" variant="ghost" aria-label={t('Pengaturan')}>
                  <Settings2 size={19} />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                side="top"
                align="start"
                className="settings-popover"
                aria-label={t('Pengaturan')}
              >
                <PreferenceControls />
              </PopoverContent>
            </Popover>
            <Button
              size="icon"
              variant="ghost"
              aria-label={t('Keluar dari perangkat ini')}

              onClick={onLogout}
            >
              <LogOut size={19} />
            </Button>
          </div>
        </div>
      </aside>
      {open && (
        // A plain element: the shared Button's size/background utilities would
        // shrink this full-screen scrim to one button's height.
        <button
          type="button"
          className="sidebar-overlay"
          aria-hidden="true"
          tabIndex={-1}
          onClick={onClose}
        />
      )}
    </>
  );
}
