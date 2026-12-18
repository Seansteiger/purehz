import { useEffect, useRef } from 'react';
import { audioEngine } from '../../audio/AudioEngine';
import { logHzToSlider } from '../../audio/dspMath';
import { usePureHzStore } from '../../store/usePureHzStore';

export interface SpectrumCanvasProps {
  active: boolean;
  mode: 'oscilloscope' | 'fft';
}

const MIN_FREQ_HZ = 20;
const MAX_FREQ_HZ = 20000;
const AXIS_TICKS = [
  { hz: 50, label: '50' },
  { hz: 200, label: '200' },
  { hz: 1000, label: '1k' },
  { hz: 4000, label: '4k' },
  { hz: 16000, label: '16k' },
] as const;

interface LogLookupTable {
  width: number;
  sampleRate: number;
  binCount: number;
  binLo: Uint16Array;
  binHi: Uint16Array;
  binFrac: Float32Array;
}

function buildLogLookup(
  width: number,
  sampleRate: number,
  binCount: number
): LogLookupTable {
  const cols = Math.max(1, Math.floor(width));
  const binLo = new Uint16Array(cols);
  const binHi = new Uint16Array(cols);
  const binFrac = new Float32Array(cols);
  const nyquist = sampleRate / 2;
  const maxBin = Math.max(1, binCount - 1);
  const denom = Math.max(1, cols - 1);

  for (let x = 0; x < cols; x++) {
    const t = x / denom;
    const freq = MIN_FREQ_HZ * Math.pow(MAX_FREQ_HZ / MIN_FREQ_HZ, t);
    const exactBin = Math.min(maxBin, Math.max(0, (freq / nyquist) * maxBin));
    const lo = Math.floor(exactBin);
    const hi = Math.min(maxBin, lo + 1);
    binLo[x] = lo;
    binHi[x] = hi;
    binFrac[x] = exactBin - lo;
  }

  return { width: cols, sampleRate, binCount, binLo, binHi, binFrac };
}

export function SpectrumCanvas({ active, mode }: SpectrumCanvasProps) {
  const theme = usePureHzStore((s) => s.theme);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 0,
    height: 0,
    dpr: 1,
  });

  // Pre-allocated DSP read buffers & log-frequency lookup (zero allocations inside rAF)
  const timeBufferRef = useRef<Float32Array<ArrayBuffer> | null>(null);
  const freqBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const lookupRef = useRef<LogLookupTable | null>(null);
  const fillGradientRef = useRef<{ key: string; gradient: CanvasGradient } | null>(null);
  const drawStaticRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const palette =
      theme === 'dark'
        ? {
            bg: '#151412',
            stroke: '#8CB0A0',
            fillTop: 'rgba(140, 176, 160, 0.16)',
            fillBottom: 'rgba(140, 176, 160, 0)',
            grid: 'rgba(237, 232, 223, 0.06)',
            baseline: 'rgba(237, 232, 223, 0.14)',
            axisText: '#756F65',
          }
        : {
            bg: '#FAF8F4',
            stroke: '#46685B',
            fillTop: 'rgba(70, 104, 91, 0.14)',
            fillBottom: 'rgba(70, 104, 91, 0)',
            grid: 'rgba(28, 25, 23, 0.06)',
            baseline: 'rgba(28, 25, 23, 0.14)',
            axisText: '#8A8378',
          };

    fillGradientRef.current = null;

    const getSpectrumFill = (ctx: CanvasRenderingContext2D, plotBottom: number) => {
      const key = `${theme}:${plotBottom}`;
      if (fillGradientRef.current?.key === key) {
        return fillGradientRef.current.gradient;
      }
      const gradient = ctx.createLinearGradient(0, 8, 0, plotBottom);
      gradient.addColorStop(0, palette.fillTop);
      gradient.addColorStop(1, palette.fillBottom);
      fillGradientRef.current = { key, gradient };
      return gradient;
    };

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      const targetW = Math.floor(width * dpr);
      const targetH = Math.floor(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      sizeRef.current = { width, height, dpr };
    };

    const drawGridAndTicks = (
      ctx: CanvasRenderingContext2D,
      width: number,
      height: number
    ) => {
      ctx.save();
      ctx.lineWidth = 1;

      if (mode === 'fft') {
        const plotBottom = height - 18;
        ctx.strokeStyle = palette.grid;
        ctx.fillStyle = palette.axisText;
        ctx.font = "500 10px 'JetBrains Mono', ui-monospace, monospace";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';

        // Horizontal reference lines (25%, 50%, 75%)
        for (let i = 1; i <= 3; i++) {
          const y = Math.round((plotBottom * i) / 4) + 0.5;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }

        // Logarithmic frequency vertical ticks
        for (const tick of AXIS_TICKS) {
          const norm = logHzToSlider(tick.hz, MIN_FREQ_HZ, MAX_FREQ_HZ);
          const x = Math.round(norm * (width - 1)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(x, 4);
          ctx.lineTo(x, plotBottom);
          ctx.stroke();
          ctx.fillText(tick.label, x, height - 2);
        }

        ctx.strokeStyle = palette.baseline;
        ctx.beginPath();
        ctx.moveTo(0, plotBottom + 0.5);
        ctx.lineTo(width, plotBottom + 0.5);
        ctx.stroke();
      } else {
        const midY = Math.round(height / 2) + 0.5;
        ctx.strokeStyle = palette.grid;
        for (const frac of [0.25, 0.75]) {
          const y = Math.round(height * frac) + 0.5;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
        }
        ctx.strokeStyle = palette.baseline;
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(width, midY);
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawStaticBaseline = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { width, height, dpr } = sizeRef.current;
      if (width <= 0 || height <= 0) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, width, height);
      drawGridAndTicks(ctx, width, height);

      ctx.save();
      ctx.strokeStyle = palette.stroke;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      if (mode === 'fft') {
        const y = height - 18.5;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      } else {
        const y = height / 2;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    drawStaticRef.current = drawStaticBaseline;
    syncCanvasSize();

    let resizeTimer: number | null = null;
    const observer = new ResizeObserver(() => {
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        syncCanvasSize();
        if (!active) {
          drawStaticRef.current();
        }
      }, 60);
    });
    observer.observe(container);

    if (!active) {
      drawStaticBaseline();
      return () => {
        if (resizeTimer !== null) window.clearTimeout(resizeTimer);
        observer.disconnect();
      };
    }

    let rafId = 0;

    const renderFrame = () => {
      const ctx = canvas.getContext('2d');
      const { width, height, dpr } = sizeRef.current;

      if (ctx && width > 0 && height > 0) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = palette.bg;
        ctx.fillRect(0, 0, width, height);
        drawGridAndTicks(ctx, width, height);

        const analyser = audioEngine.getAnalyser();

        if (!analyser) {
          // AudioContext not initialized yet: draw calm flat line
          ctx.save();
          ctx.strokeStyle = palette.stroke;
          ctx.globalAlpha = 0.35;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          const y = mode === 'fft' ? height - 18.5 : height / 2;
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();
          ctx.restore();
        } else if (mode === 'oscilloscope') {
          const fftSize = analyser.fftSize;
          if (!timeBufferRef.current || timeBufferRef.current.length !== fftSize) {
            timeBufferRef.current = new Float32Array(fftSize);
          }
          const timeBuf = timeBufferRef.current;
          analyser.getFloatTimeDomainData(timeBuf);

          // Find clean rising zero-crossing trigger in the first half for jitter-free display
          const searchEnd = Math.floor(fftSize * 0.5);
          let triggerIdx = 0;
          for (let i = 1; i < searchEnd; i++) {
            if (timeBuf[i - 1] <= 0 && timeBuf[i] > 0) {
              triggerIdx = i;
              break;
            }
          }

          const windowSamples = Math.min(fftSize - triggerIdx, Math.floor(fftSize * 0.5));
          const midY = height / 2;
          const ampY = height * 0.41;

          ctx.save();
          ctx.strokeStyle = palette.stroke;
          ctx.lineWidth = 1.6;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.beginPath();

          for (let x = 0; x < width; x++) {
            const samplePos =
              triggerIdx + Math.floor((x / Math.max(1, width - 1)) * (windowSamples - 1));
            const sample = timeBuf[samplePos] ?? 0;
            const clamped = Math.max(-1, Math.min(1, sample));
            const y = midY - clamped * ampY;
            if (x === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
          ctx.restore();
        } else {
          // Log-FFT mode
          const binCount = analyser.frequencyBinCount;
          if (!freqBufferRef.current || freqBufferRef.current.length !== binCount) {
            freqBufferRef.current = new Uint8Array(binCount);
          }
          const freqBuf = freqBufferRef.current;
          analyser.getByteFrequencyData(freqBuf);

          const sampleRate = audioEngine.getSampleRate();
          if (
            !lookupRef.current ||
            lookupRef.current.width !== width ||
            lookupRef.current.sampleRate !== sampleRate ||
            lookupRef.current.binCount !== binCount
          ) {
            lookupRef.current = buildLogLookup(width, sampleRate, binCount);
          }

          const { binLo, binHi, binFrac } = lookupRef.current;
          const plotBottom = height - 18;
          const plotHeight = Math.max(10, plotBottom - 8);

          ctx.save();
          ctx.strokeStyle = palette.stroke;
          ctx.fillStyle = getSpectrumFill(ctx, plotBottom);
          ctx.lineWidth = 1.6;
          ctx.lineJoin = 'round';

          ctx.beginPath();
          for (let x = 0; x < width; x++) {
            const lo = freqBuf[binLo[x]] ?? 0;
            const hi = freqBuf[binHi[x]] ?? 0;
            const mag = (lo + (hi - lo) * binFrac[x]) / 255;
            const y = plotBottom - mag * plotHeight;
            if (x === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();

          // Subtle gradient area fill under spectrum curve
          ctx.lineTo(width - 1, plotBottom);
          ctx.lineTo(0, plotBottom);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [active, mode, theme]);

  return (
    <div
      ref={containerRef}
      style={{ backgroundColor: theme === 'dark' ? '#151412' : '#FAF8F4' }}
      className="relative h-44 w-full overflow-hidden rounded-[14px] border border-[var(--border-hairline)] sm:h-52"
    >
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        aria-label={
          mode === 'oscilloscope'
            ? 'Real-time audio oscilloscope waveform'
            : 'Real-time logarithmic FFT spectrum analyzer'
        }
      />
    </div>
  );
}
