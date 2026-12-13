import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useSpring, useTransform } from 'motion/react';

interface SmoothSliderProps {
  id?: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  ariaLabel?: string;
  unit?: string;
  ticks?: number[];
  className?: string;
}

export function SmoothSlider({
  id,
  min,
  max,
  step = 1,
  value,
  onChange,
  ariaLabel,
  unit = '',
  ticks,
  className = '',
}: SmoothSliderProps) {
  const [active, setActive] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const clamped = Math.max(min, Math.min(max, value));
  const rawPct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;

  const springPct = useSpring(rawPct, {
    stiffness: 340,
    damping: 26,
    mass: 0.45,
  });

  useEffect(() => {
    springPct.set(rawPct);
  }, [rawPct, springPct]);

  // Keep drag state responsive across the whole window even if pointer drifts off the bar
  useEffect(() => {
    if (!active) return;
    const stopDrag = () => setActive(false);
    window.addEventListener('pointerup', stopDrag, { passive: true });
    window.addEventListener('pointercancel', stopDrag, { passive: true });
    window.addEventListener('blur', stopDrag);
    return () => {
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
      window.removeEventListener('blur', stopDrag);
    };
  }, [active]);

  const widthStyle = useTransform(springPct, (v) => `${Math.max(0, Math.min(100, v))}%`);
  const leftStyle = useTransform(springPct, (v) => `${Math.max(0, Math.min(100, v))}%`);

  const showBubble = active || focused || hovered;

  return (
    <div
      data-slider-active={active ? 'true' : 'false'}
      className={`relative h-9 flex items-center select-none group rounded-full ${
        focused ? 'ring-2 ring-[var(--cp-accent)]/40 ring-offset-2 ring-offset-transparent' : ''
      } ${className}`}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onPointerDown={() => setActive(true)}
    >
      {/* Track background */}
      <div
        className={`relative w-full rounded-full bg-[var(--cp-surface-alt)] overflow-hidden shadow-inner transition-[height] duration-150 ${
          active ? 'h-3' : 'h-2.5'
        }`}
      >
        <motion.div
          className="relative h-full rounded-full overflow-hidden"
          style={{
            width: widthStyle,
            background: 'var(--cp-accent-grad, var(--cp-accent))',
          }}
        >
          {/* Flowing liquid specular wave while dragging or hovering */}
          {(active || hovered) && (
            <span
              aria-hidden="true"
              className="cp-anim-track-shimmer absolute inset-y-0 w-1/2 rounded-full pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.48) 50%, transparent 100%)',
              }}
            />
          )}
        </motion.div>
      </div>

      {/* Optional calibration ticks */}
      {ticks && ticks.length > 0 && max > min && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2"
        >
          {ticks.map((tickVal) => {
            const pct = Math.max(2, Math.min(98, ((tickVal - min) / (max - min)) * 100));
            return (
              <span
                key={tickVal}
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[var(--cp-text-subtle)]/40"
                style={{ left: `${pct}%` }}
              />
            );
          })}
        </div>
      )}

      {/* Spring-animated luminous drag halo */}
      <motion.div
        aria-hidden="true"
        animate={{
          scale: active ? 1.85 : hovered ? 1.35 : 0.85,
          opacity: active ? 0.55 : hovered ? 0.28 : 0,
        }}
        transition={{ type: 'spring', stiffness: 360, damping: 24 }}
        style={{
          left: leftStyle,
          background:
            'radial-gradient(circle, rgba(var(--cp-accent-rgb-1), 0.45) 0%, rgba(var(--cp-accent-rgb-2), 0.16) 55%, transparent 75%)',
        }}
        className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full"
      />

      {/* Spring-animated visual thumb + floating value readout */}
      <motion.div
        aria-hidden="true"
        animate={{
          scale: active ? 1.3 : hovered ? 1.15 : focused ? 1.12 : 1,
        }}
        transition={{ type: 'spring', stiffness: 480, damping: 25 }}
        style={{ left: leftStyle }}
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-[var(--cp-surface)] border-[2.5px] border-[var(--cp-accent)] flex items-center justify-center ${
          active ? 'shadow-lg' : 'shadow-md'
        }`}
      >
        <span
          className="w-2 h-2 rounded-full"
          style={{ background: 'var(--cp-accent-grad, var(--cp-accent))' }}
        />

        <AnimatePresence>
          {showBubble && (
            <motion.span
              initial={{ opacity: 0, y: 6, scale: 0.88 }}
              animate={{ opacity: 1, y: active ? -2 : 0, scale: active ? 1.05 : 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.88 }}
              transition={{ type: 'spring', stiffness: 460, damping: 28 }}
              className="absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[var(--cp-text)] text-[var(--cp-surface)] text-[10px] font-mono font-semibold tabular-nums whitespace-nowrap shadow-md"
            >
              {clamped}
              {unit}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Accessible native range input overlaid seamlessly */}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setActive(false);
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-grab active:cursor-grabbing m-0 focus-visible:outline-none"
      />
    </div>
  );
}
