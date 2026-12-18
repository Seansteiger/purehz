import { useEffect, useRef, type ReactNode } from 'react';
import {
  Activity,
  Download,
  Headphones,
  Moon,
  SlidersHorizontal,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { AMBIENT_TRACKS } from '../../data/ambientTracks';
import { usePureHzStore } from '../../store/usePureHzStore';
import type { AppTab } from '../../types/audio';
import { MiniPlayer } from './MiniPlayer';

interface NavItem {
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'sessions', label: 'Sessions', shortLabel: 'Sessions', icon: Headphones },
  { id: 'mixer', label: 'Mixer', shortLabel: 'Mixer', icon: SlidersHorizontal },
  { id: 'lab', label: 'Audio Lab', shortLabel: 'Audio Lab', icon: Activity },
  { id: 'offline', label: 'Offline', shortLabel: 'Offline', icon: Download },
];

function PureHzMark() {
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--accent)]/20 bg-[var(--accent-soft)]"
    >
      <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[var(--accent)]/45">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
      </span>
    </span>
  );
}

export interface AppShellProps {
  children: ReactNode;
  onOpenSleepTimer: () => void;
}

export function AppShell({ children, onOpenSleepTimer }: AppShellProps) {
  const activeTab = usePureHzStore((state) => state.activeTab);
  const setActiveTab = usePureHzStore((state) => state.setActiveTab);
  const theme = usePureHzStore((state) => state.theme);
  const toggleTheme = usePureHzStore((state) => state.toggleTheme);
  const isOnline = usePureHzStore((state) => state.isOnline);
  const packStatus = usePureHzStore((state) => state.packStatus);

  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [activeTab]);

  const downloadedCount = AMBIENT_TRACKS.filter(
    (track) => packStatus[track.id]?.status === 'downloaded',
  ).length;

  const statusText = isOnline
    ? `Online · ${downloadedCount}/${AMBIENT_TRACKS.length} offline`
    : 'Offline Mode';

  const isDark = theme === 'dark';

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-20 md:flex md:w-60 md:flex-col md:border-r md:border-[var(--border-hairline)] md:bg-[var(--bg-surface)]">
        <div className="flex items-center gap-3 px-5 pb-5 pt-7">
          <PureHzMark />
          <span className="font-serif-display text-[26px] leading-none text-[var(--text-primary)]">
            PureHz
          </span>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3 py-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-[background-color,color,transform] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  active
                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-ink)]'
                    : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/70 hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'stroke-[2.2]' : 'stroke-[1.75]'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-[var(--border-hairline)] p-4">
          <p className="flex items-center gap-2 px-1 text-xs font-medium text-[var(--text-muted)] tabular-nums">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                isOnline ? 'bg-[var(--accent)]' : 'bg-amber-600/80 dark:bg-amber-400/80'
              }`}
              aria-hidden="true"
            />
            <span>{statusText}</span>
          </p>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to Daylight Mode' : 'Switch to Evening Mode'}
            className="flex w-full items-center justify-between rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--bg-subtle)]/80 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <span>{isDark ? 'Evening Mode' : 'Daylight Mode'}</span>
            {isDark ? (
              <Moon className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Sticky Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/88 px-4 py-2.5 backdrop-blur-xl pt-safe md:hidden">
        <div className="flex items-center gap-2.5">
          <PureHzMark />
          <span className="font-serif-display text-[24px] leading-none text-[var(--text-primary)]">
            PureHz
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!isOnline && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
              <span
                className="h-1.5 w-1.5 rounded-full bg-amber-600/80 dark:bg-amber-400/80"
                aria-hidden="true"
              />
              Offline
            </span>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to Daylight Mode' : 'Switch to Evening Mode'}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-[background-color,color,transform] duration-150 hover:text-[var(--text-primary)] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            {isDark ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Region */}
      <div className="md:pl-60">
        <main
          ref={mainRef}
          className="mx-auto w-full max-w-5xl px-5 pb-36 pt-6 sm:px-8 sm:pt-9 md:pb-28 lg:px-12"
        >
          {children}
        </main>
      </div>

      {/* Persistent Floating Mini-Player */}
      <MiniPlayer onOpenSleepTimer={onOpenSleepTimer} />

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/92 backdrop-blur-xl pb-safe md:hidden"
      >
        <div className="grid grid-cols-4 gap-1 px-2 pt-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1 text-[11px] transition-[color,transform] duration-150 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  active
                    ? 'font-semibold text-[var(--accent-ink)]'
                    : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150 ${
                    active ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : ''
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${active ? 'stroke-[2.2]' : 'stroke-[1.75]'}`}
                    aria-hidden="true"
                  />
                </span>
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
