import { useMemo, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import type { DayTimeSlice } from '../utils/courseMath';
import { formatMinutesToDuration, formatSecondsToTimestamp } from '../utils/courseMath';

interface VideoSpreadPreviewProps {
  totalMinutes: number;
  dailyPaceMinutes: number;
  slices: DayTimeSlice[];
  maxSegments?: number;
  compact?: boolean;
  onSelectDay?: (dayNumber: number) => void;
}

export function VideoSpreadPreview({
  totalMinutes,
  dailyPaceMinutes,
  slices,
  maxSegments = 28,
  compact = false,
  onSelectDay,
}: VideoSpreadPreviewProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [cursorRatio, setCursorRatio] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const rawBeamX = useMotionValue(0);
  const beamOpacity = useMotionValue(0);
  const smoothBeamX = useSpring(rawBeamX, { stiffness: 360, damping: 28, mass: 0.4 });
  const smoothBeamOpacity = useSpring(beamOpacity, { stiffness: 260, damping: 26 });

  const visibleSlices = useMemo(() => {
    if (slices.length === 0) return [];
    if (slices.length <= maxSegments) return slices;
    const sampled: DayTimeSlice[] = [];
    for (let i = 0; i < maxSegments; i++) {
      const idx = Math.min(
        slices.length - 1,
        Math.round((i * (slices.length - 1)) / Math.max(1, maxSegments - 1))
      );
      sampled.push(slices[idx]);
    }
    return sampled;
  }, [slices, maxSegments]);

  const activeSlice =
    hoveredIdx !== null && visibleSlices[hoveredIdx]
      ? visibleSlices[hoveredIdx]
      : visibleSlices[0] ?? null;

  const midSeconds = Math.round((totalMinutes * 60) / 2);
  const endSeconds = Math.round(totalMinutes * 60);

  function handleTrackPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = trackRef.current;
    if (!el || visibleSlices.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const localX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const ratio = localX / rect.width;
    rawBeamX.set(localX - 48);
    beamOpacity.set(1);
    setCursorRatio(ratio);
    const nearestIdx = Math.min(
      visibleSlices.length - 1,
      Math.max(0, Math.floor(ratio * visibleSlices.length))
    );
    if (nearestIdx !== hoveredIdx) {
      setHoveredIdx(nearestIdx);
    }
  }

  function handleTrackPointerLeave() {
    beamOpacity.set(0);
    setHoveredIdx(null);
    setCursorRatio(null);
  }

  return (
    <div
      data-testid="video-spread-preview"
      data-total-days={slices.length}
      className="space-y-2 select-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
        <span className="text-[var(--cp-text-muted)] font-medium truncate">
          {hoveredIdx !== null && activeSlice ? (
            <span className="text-[var(--cp-accent-text)] font-semibold">
              Day {activeSlice.dayNumber} · {formatSecondsToTimestamp(activeSlice.startSeconds)}–
              {formatSecondsToTimestamp(activeSlice.endSeconds)} ({activeSlice.durationMinutes}m)
            </span>
          ) : (
            <span>
              Video spreads across{' '}
              <strong className="text-[var(--cp-text)] font-semibold">
                {slices.length} {slices.length === 1 ? 'day' : 'days'}
              </strong>
            </span>
          )}
        </span>
        <span className="text-[var(--cp-text-subtle)] font-mono shrink-0">
          {formatMinutesToDuration(totalMinutes)} · {dailyPaceMinutes}m/day
        </span>
      </div>

      {/* Continuous Dock-Wave Interactive Timeline */}
      <div
        ref={trackRef}
        role="group"
        aria-label={`Video spread across ${slices.length} daily study sessions`}
        onPointerMove={handleTrackPointerMove}
        onPointerLeave={handleTrackPointerLeave}
        className={`relative flex items-center gap-[3px] w-full ${
          compact ? 'h-6' : 'h-7'
        } px-1.5 rounded-xl bg-[var(--cp-surface-alt)]/75 border border-[var(--cp-border-subtle)] overflow-hidden`}
      >
        {/* Glowing specular beam following cursor smoothly via GPU translateX */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 inset-y-0 w-24 will-change-transform"
          style={{
            x: smoothBeamX,
            opacity: smoothBeamOpacity,
            background:
              'radial-gradient(closest-side, rgba(var(--cp-accent-rgb-1), 0.36), transparent 100%)',
          }}
        />

        {visibleSlices.map((slice, idx) => {
          const isHovered = hoveredIdx === idx;
          const isFirst = idx === 0;
          const flexWeight = Math.max(0.35, slice.durationMinutes / Math.max(15, dailyPaceMinutes));

          let waveBoost = 1;
          if (cursorRatio !== null && visibleSlices.length > 0) {
            const barCenter = (idx + 0.5) / visibleSlices.length;
            const dist = Math.abs(cursorRatio - barCenter);
            const sigma = 0.12;
            const gaussian = Math.exp(-(dist * dist) / (2 * sigma * sigma));
            waveBoost = 1 + gaussian * 0.78;
          } else if (isHovered) {
            waveBoost = 1.65;
          }

          return (
            <motion.button
              key={`seg-${idx}`}
              type="button"
              initial={false}
              animate={{
                opacity: isHovered ? 1 : cursorRatio !== null ? Math.min(0.96, 0.55 + (waveBoost - 1) * 0.65) : isFirst ? 0.96 : 0.72,
                scaleY: waveBoost,
              }}
              transition={{ type: 'spring', stiffness: 420, damping: 26, mass: 0.42 }}
              style={{
                flexGrow: flexWeight,
                flexBasis: 0,
                background:
                  isHovered || waveBoost > 1.22 || isFirst
                    ? 'var(--cp-accent-grad, var(--cp-accent))'
                    : 'rgba(var(--cp-accent-rgb-1), 0.32)',
                boxShadow: isHovered ? '0 0 12px rgba(var(--cp-accent-rgb-1), 0.65)' : undefined,
              }}
              aria-label={`Day ${slice.dayNumber}: ${formatSecondsToTimestamp(slice.startSeconds)} to ${formatSecondsToTimestamp(slice.endSeconds)}`}
              onPointerEnter={() => setHoveredIdx(idx)}
              onFocus={() => {
                setHoveredIdx(idx);
                const r = (idx + 0.5) / Math.max(1, visibleSlices.length);
                setCursorRatio(r);
                const width = trackRef.current?.clientWidth || 300;
                rawBeamX.set(r * width - 48);
                beamOpacity.set(1);
              }}
              onBlur={handleTrackPointerLeave}
              onClick={() => onSelectDay?.(slice.dayNumber)}
              className="relative z-10 h-2.5 min-w-[3px] rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--cp-accent)]"
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[10px] font-mono text-[var(--cp-text-subtle)] tabular-nums">
        <span>00:00</span>
        {!compact && <span>{formatSecondsToTimestamp(midSeconds)}</span>}
        <span>{formatSecondsToTimestamp(endSeconds)}</span>
      </div>
    </div>
  );
}
