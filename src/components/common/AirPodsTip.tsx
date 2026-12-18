import { Headphones, X } from 'lucide-react';
import { usePureHzStore } from '../../store/usePureHzStore';

export function AirPodsTip() {
  const airpodsTipDismissed = usePureHzStore((state) => state.airpodsTipDismissed);
  const dismissAirpodsTip = usePureHzStore((state) => state.dismissAirpodsTip);
  const frequencyMode = usePureHzStore((state) => state.frequency.mode);

  if (airpodsTipDismissed || frequencyMode !== 'binaural') {
    return null;
  }

  return (
    <div
      role="note"
      aria-label="Stereo headphone setup tip"
      className="relative flex items-start gap-3.5 rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-4 text-sm shadow-[inset_0_1px_0_0_var(--bevel-top)]"
    >
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] bg-[var(--warm-soft)] text-[var(--warm-ink)]">
        <Headphones className="h-4 w-4" aria-hidden="true" />
      </div>

      <div className="min-w-0 flex-1 pr-7">
        <p className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
          Headphone Channel Isolation
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
          Disable <span className="font-medium text-[var(--text-primary)]">Spatial Audio</span> and{' '}
          <span className="font-medium text-[var(--text-primary)]">Mono Audio</span> so left and right
          tones stay isolated. Enable{' '}
          <span className="font-medium text-[var(--text-primary)]">ANC</span> to listen comfortably at
          lower volumes.
        </p>
      </div>

      <button
        type="button"
        onClick={dismissAirpodsTip}
        aria-label="Dismiss headphone tip"
        className="active:scale-[0.98] absolute right-3.5 top-3.5 flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
