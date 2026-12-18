import type { EvidenceLevel } from '../../types/audio';

const EVIDENCE_STYLES: Record<EvidenceLevel, string> = {
  'strong-evidence': 'bg-[var(--accent-soft)] text-[var(--accent-ink)]',
  'acoustic-masking': 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
  'entrainment-mixed': 'bg-[var(--accent-soft)]/70 text-[var(--accent-ink)]',
  'sound-bath': 'bg-[var(--warm-soft)] text-[var(--warm-ink)]',
};

export interface EvidenceBadgeProps {
  evidence: EvidenceLevel;
  label: string;
}

export function EvidenceBadge({ evidence, label }: EvidenceBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-[8px] px-2.5 py-0.5 text-[11px] font-medium leading-4 tracking-tight ${EVIDENCE_STYLES[evidence]}`}
    >
      {label}
    </span>
  );
}
