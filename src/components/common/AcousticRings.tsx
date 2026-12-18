export interface AcousticRingsProps {
  label: string;
  isPlaying: boolean;
}

export function AcousticRings({ label, isPlaying }: AcousticRingsProps) {
  const ringAnimation = (delay: string) =>
    isPlaying
      ? {
          animation: `purehz-breathe 6s ease-in-out ${delay} infinite`,
        }
      : undefined;

  return (
    <div
      className="relative flex h-36 w-36 shrink-0 items-center justify-center sm:h-44 sm:w-44"
      aria-label={`Acoustic resonance indicator: ${label}`}
    >
      {/* Outer hairline ring */}
      <span
        aria-hidden="true"
        style={ringAnimation('0s')}
        className="purehz-breathe-ring absolute inset-0 rounded-full border border-[var(--accent)]/20 transition-opacity duration-500 motion-reduce:animate-none"
      />
      {/* Middle hairline ring */}
      <span
        aria-hidden="true"
        style={ringAnimation('0.9s')}
        className="purehz-breathe-ring absolute inset-3.5 rounded-full border border-[var(--accent)]/30 transition-opacity duration-500 sm:inset-4 motion-reduce:animate-none"
      />
      {/* Inner hairline ring */}
      <span
        aria-hidden="true"
        style={ringAnimation('1.8s')}
        className="purehz-breathe-ring absolute inset-7 rounded-full border border-[var(--accent)]/45 transition-opacity duration-500 sm:inset-8 motion-reduce:animate-none"
      />
      {/* Soft sage core */}
      <div className="relative flex h-[4.75rem] w-[4.75rem] items-center justify-center rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] shadow-[inset_0_1px_0_0_var(--bevel-top)] sm:h-24 sm:w-24">
        <span className="font-mono-tech px-2 text-center text-xs font-medium tracking-tight text-[var(--accent-ink)] sm:text-sm">
          {label}
        </span>
      </div>
    </div>
  );
}
