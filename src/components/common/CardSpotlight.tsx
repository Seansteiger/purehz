import { useCallback, useRef, useState, type MouseEvent, type ReactNode } from 'react';

export interface CardSpotlightProps {
  children: ReactNode;
  className?: string;
  active?: boolean;
}

export function CardSpotlight({
  children,
  className = '',
  active = false,
}: CardSpotlightProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [visible, setVisible] = useState(false);

  const handleMouseMove = useCallback((event: MouseEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  }, []);

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      className={`relative overflow-hidden rounded-[20px] border bg-[var(--bg-surface)] shadow-[inset_0_1px_0_0_var(--bevel-top)] transition-colors duration-200 ${
        active ? 'border-[var(--accent)]' : 'border-[var(--border-hairline)]'
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: visible ? 1 : 0,
          background: `radial-gradient(420px circle at ${pos.x}px ${pos.y}px, var(--spotlight), transparent 45%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
