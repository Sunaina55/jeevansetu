import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Ambulance,
  Hospital,
  House,
  List,
  MapPin,
  ShieldCheck,
  SignOut,
  SquaresFour,
  X,
  type Icon,
} from '@phosphor-icons/react';
import type { AuthUser, SidebarNavKey, UserLocation } from '../types';
import { JeevanSetuLogo } from './JeevanSetuLogo';
import { ThemeToggleButton } from './ThemeToggleButton';

interface SidebarLayoutProps {
  activeNav: SidebarNavKey;
  onNavigate: (target: SidebarNavKey) => void;
  user: AuthUser;
  location: UserLocation;
  onEditLocation: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  key: SidebarNavKey;
  label: string;
  icon: Icon;
}> = [
  { key: 'triage', label: 'Dashboard', icon: SquaresFour },
  { key: 'dashboard', label: 'Find Hospital', icon: Hospital },
  { key: 'ambulance', label: 'Ambulance Assistance', icon: Ambulance },
  { key: 'family-assistance', label: 'Family Assistance', icon: House },
  { key: 'staff-portal', label: 'Hospital Staff Portal', icon: ShieldCheck },
];

export function SidebarLayout({
  activeNav,
  onNavigate,
  user,
  location,
  onEditLocation,
  onSignOut,
  children,
}: SidebarLayoutProps) {
  const prefersReducedMotion = useReducedMotion();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const initials = (user.name || user.email || 'J')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const handleNavClick = (key: SidebarNavKey) => {
    setIsDrawerOpen(false);
    onNavigate(key);
  };

  const renderSidebarContent = (showCloseButton: boolean) => (
    <div className="relative flex h-full flex-col justify-between bg-[var(--bg-chrome)] px-4 py-5">
      <div>
        <div
          className={`relative flex items-center justify-center px-1 pb-2 ${
            showCloseButton ? 'pt-6' : 'pt-1'
          }`}
        >
          <JeevanSetuLogo size="sidebar" className="max-w-full" />
          {showCloseButton && (
            <button
              type="button"
              onClick={() => setIsDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="absolute -top-1 right-0 inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-body)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]"
            >
              <X weight="bold" className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mt-5">
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)]">
            MAIN NAVIGATION
          </p>

          <nav className="mt-2.5 space-y-1.5" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleNavClick(item.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[42px] w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] ${
                    isActive
                      ? 'bg-[var(--bg-surface-active)] text-[var(--accent-teal-strong)] ring-1 ring-[#1F8A7E]/30 shadow-2xs'
                      : 'text-[var(--text-body)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon
                    weight="fill"
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? 'text-[var(--accent-teal)]' : 'text-[var(--text-subtle)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom Theme Toggle + User Profile */}
      <div className="space-y-2.5 border-t border-[var(--border-soft)] pt-4">
        <ThemeToggleButton variant="sidebar" />

        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {user.picture && !avatarFailed ? (
              <img
                src={user.picture}
                alt={user.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="h-8 w-8 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0B2545] to-[#1F8A7E] text-xs font-bold text-white">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[var(--text-primary)]">{user.name}</p>
              <p className="truncate text-[11px] text-[var(--text-subtle)]">
                {user.email || 'Signed in'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]"
          >
            <SignOut weight="fill" className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-1 overflow-x-clip">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:border-r lg:border-[var(--border-header)] lg:bg-[var(--bg-chrome)]">
        <div className="sticky top-0 h-dvh overflow-y-auto">{renderSidebarContent(false)}</div>
      </aside>

      {/* Main Content Area + Compact Mobile Top Navigation Row */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-[var(--border-header)] bg-[var(--bg-chrome-translucent)] px-2.5 backdrop-blur-md sm:px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            aria-label="Open navigation menu"
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)] min-[360px]:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
          >
            <List weight="bold" className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
            <span className="hidden min-[360px]:inline">Menu</span>
          </button>

          <JeevanSetuLogo size="sm" className="shrink-0" />

          <button
            type="button"
            onClick={onEditLocation}
            title={location.label}
            aria-label={`Change location: ${location.label}`}
            className="inline-flex h-9 max-w-[108px] shrink-0 items-center gap-1 rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-active)] min-[360px]:max-w-[126px] sm:max-w-[180px] sm:px-3 sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
          >
            <MapPin weight="fill" className="h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" aria-hidden="true" />
            <span className="truncate">{location.label}</span>
          </button>
        </div>

        <div className="min-w-0 flex-1">{children}</div>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {isDrawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
            <motion.div
              aria-hidden="true"
              className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDrawerOpen(false)}
            />

            <motion.aside
              initial={prefersReducedMotion ? { opacity: 0 } : { x: '-100%' }}
              animate={{ opacity: 1, x: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { x: '-100%' }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-10 h-full w-72 max-w-[85vw] border-r border-[var(--border-subtle)] bg-[var(--bg-chrome)] shadow-2xl"
            >
              {renderSidebarContent(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
