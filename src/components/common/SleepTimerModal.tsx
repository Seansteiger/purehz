import { useEffect, useState, type FormEvent } from 'react';
import { Moon, X } from 'lucide-react';
import { usePureHzStore } from '../../store/usePureHzStore';

const PRESET_MINUTES = [15, 30, 45, 60, 90] as const;

export function formatCountdownMMSS(totalSeconds: number | null): string {
  if (totalSeconds === null || !Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return '00:00';
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface SleepTimerModalProps {
  open: boolean;
  onClose: () => void;
}

export function SleepTimerModal({ open, onClose }: SleepTimerModalProps) {
  const sleepTimerTotalMin = usePureHzStore((state) => state.sleepTimerTotalMin);
  const sleepTimerEndsAt = usePureHzStore((state) => state.sleepTimerEndsAt);
  const sleepTimerRemainingSec = usePureHzStore((state) => state.sleepTimerRemainingSec);
  const isSleepFading = usePureHzStore((state) => state.isSleepFading);
  const startSleepTimer = usePureHzStore((state) => state.startSleepTimer);
  const cancelSleepTimer = usePureHzStore((state) => state.cancelSleepTimer);

  const [customMinutes, setCustomMinutes] = useState('25');

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const isTimerActive = sleepTimerEndsAt !== null;

  const handleCustomSubmit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = Number.parseInt(customMinutes, 10);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(240, Math.max(1, parsed));
    setCustomMinutes(String(clamped));
    startSleepTimer(clamped);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/30 p-4 backdrop-blur-sm dark:bg-[#111110]/70"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sleep-timer-title"
    >
      <div
        className="w-full max-w-md rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-[inset_0_1px_0_0_var(--bevel-top),0_20px_50px_rgba(28,25,23,0.14)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-[12px] bg-[var(--warm-soft)] text-[var(--warm-ink)]">
              <Moon className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="sleep-timer-title"
                className="font-serif-display text-2xl leading-none text-[var(--text-primary)]"
              >
                Sleep Timer
              </h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Gentle 30-second fade before pause
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sleep timer"
            className="active:scale-[0.98] flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {isTimerActive && (
          <div className="mt-5 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--warm-soft)]/70 px-4 py-4 text-center">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--warm-ink)]">
              {isSleepFading ? 'Fading out' : 'Remaining'}
            </p>
            <p
              className={`font-mono-tech mt-1 text-3xl font-medium tracking-tight text-[var(--text-primary)] ${
                isSleepFading ? 'opacity-75 transition-opacity duration-500' : ''
              }`}
            >
              {formatCountdownMMSS(sleepTimerRemainingSec)}
            </p>
          </div>
        )}

        <div className="mt-5">
          <p className="text-xs font-medium text-[var(--text-secondary)]">Duration</p>
          <div className="mt-2.5 grid grid-cols-5 gap-2">
            {PRESET_MINUTES.map((minutes) => {
              const selected = isTimerActive && sleepTimerTotalMin === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => startSleepTimer(minutes)}
                  className={`font-mono-tech active:scale-[0.98] rounded-[12px] border px-2 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    selected
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-on)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {minutes}m
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleCustomSubmit} className="mt-5">
          <label
            htmlFor="custom-sleep-minutes"
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Custom minutes (1–240)
          </label>
          <div className="mt-2 flex items-center gap-2">
            <input
              id="custom-sleep-minutes"
              type="number"
              min={1}
              max={240}
              step={1}
              value={customMinutes}
              onChange={(e) => setCustomMinutes(e.target.value)}
              className="font-mono-tech w-full rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] transition-colors focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="submit"
              className="active:scale-[0.98] shrink-0 rounded-[12px] border border-[var(--accent)] bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-on)] transition-colors hover:border-[var(--accent-hover)] hover:bg-[var(--accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              Start
            </button>
          </div>
        </form>

        <div className="mt-6 flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
          {isTimerActive && (
            <button
              type="button"
              onClick={cancelSleepTimer}
              className="active:scale-[0.98] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              Cancel Timer
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="active:scale-[0.98] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
