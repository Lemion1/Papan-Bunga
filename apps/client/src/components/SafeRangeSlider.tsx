import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

interface SafeRangeSliderProps {
  id: string;
  ariaLabel: string;
  min: number;
  max: number;
  step: number;
  buttonStep?: number;
  value: number;
  onChange: (next: number) => void;
}

interface GestureState {
  pointerId: number;
  startX: number;
  startY: number;
  mode: 'pending' | 'dragging' | 'cancelled';
}

function getStepDecimals(step: number): number {
  const str = String(step);
  const dotIdx = str.indexOf('.');
  return dotIdx >= 0 ? str.length - dotIdx - 1 : 0;
}

function snapValue(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, raw));
  const steps = Math.round((clamped - min) / step);
  const snapped = min + steps * step;
  const decimals = Math.max(getStepDecimals(step), getStepDecimals(min));
  const factor = Math.pow(10, decimals);
  return Math.min(max, Math.max(min, Math.round(snapped * factor) / factor));
}

export function SafeRangeSlider({
  id,
  ariaLabel,
  min,
  max,
  step,
  buttonStep,
  value,
  onChange,
}: SafeRangeSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef<GestureState | null>(null);

  const btnStep = buttonStep ?? step;
  const span = Math.max(1e-6, max - min);
  const clampedVal = Math.min(max, Math.max(min, value));
  const percent = ((clampedVal - min) / span) * 100;

  const commitFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onChange(snapValue(min + ratio * span, min, max, step));
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      // Pada layar sentuh, tunda perubahan nilai sampai gerakan horizontal terkonfirmasi agar scroll vertikal aman.
      gestureRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        mode: 'pending',
      };
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      mode: 'dragging',
    };
    commitFromClientX(event.clientX);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) {
      return;
    }

    if (gesture.mode === 'cancelled') {
      return;
    }

    if (gesture.mode === 'pending') {
      const dx = Math.abs(event.clientX - gesture.startX);
      const dy = Math.abs(event.clientY - gesture.startY);
      if (dy > 8 && dy >= dx) {
        gesture.mode = 'cancelled';
        return;
      }
      if (dx > 12 && dx > dy * 1.35) {
        gesture.mode = 'dragging';
        event.currentTarget.setPointerCapture(event.pointerId);
        commitFromClientX(event.clientX);
      }
      return;
    }

    commitFromClientX(event.clientX);
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) {
      return;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    gestureRef.current = null;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      next = snapValue(clampedVal - btnStep, min, max, step);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      next = snapValue(clampedVal + btnStep, min, max, step);
    } else if (event.key === 'Home') {
      next = min;
    } else if (event.key === 'End') {
      next = max;
    }

    if (next !== null) {
      event.preventDefault();
      onChange(next);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label={`Kurangi ${ariaLabel}`}
        disabled={clampedVal <= min}
        onClick={() => onChange(snapValue(clampedVal - btnStep, min, max, step))}
        className="btn-secondary min-w-[40px] min-h-[40px] px-2.5 text-sm font-bold shrink-0"
      >
        -
      </button>

      <div
        ref={trackRef}
        id={id}
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={clampedVal}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
        className="relative flex-1 h-11 flex items-center select-none cursor-pointer"
        style={{ touchAction: 'pan-y' }}
      >
        <div
          className="w-full h-2.5 rounded-full overflow-hidden border"
          style={{
            backgroundColor: 'var(--bg-surface-strong)',
            borderColor: 'var(--border-panel)',
          }}
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${percent}%`,
              background: 'var(--accent-gradient)',
            }}
          />
        </div>

        <span
          aria-hidden="true"
          className="absolute w-[22px] h-[22px] rounded-full border-2 pointer-events-none"
          style={{
            left: `calc(${percent}% - 11px)`,
            background: 'var(--accent-bg)',
            borderColor: 'var(--bg-surface-strong)',
            boxShadow: '0 2px 6px rgba(15, 23, 42, 0.28)',
          }}
        />
      </div>

      <button
        type="button"
        aria-label={`Tambah ${ariaLabel}`}
        disabled={clampedVal >= max}
        onClick={() => onChange(snapValue(clampedVal + btnStep, min, max, step))}
        className="btn-secondary min-w-[40px] min-h-[40px] px-2.5 text-sm font-bold shrink-0"
      >
        +
      </button>
    </div>
  );
}
