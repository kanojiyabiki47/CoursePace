import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  CheckCircle2,
  Flame,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  createConfettiBurst,
  DEFAULT_CELEBRATION_COLORS,
  type BadgeTier,
  type CelebrationEvent,
} from '../utils/celebration';

interface CelebrationBurstProps {
  event: CelebrationEvent | null;
  reduceMotion: boolean;
  onDismiss: () => void;
}

function resolveThemeConfettiPalette(isStreakOrGrand: boolean): string[] {
  if (typeof window === 'undefined') return DEFAULT_CELEBRATION_COLORS;
  const styles = getComputedStyle(document.documentElement);
  const accent = styles.getPropertyValue('--cp-accent').trim();
  const success = styles.getPropertyValue('--cp-success').trim();
  const extra = isStreakOrGrand
    ? ['#F59E0B', '#FBBF24', '#10B981', '#0EA5E9', '#EC4899']
    : ['#0EA5E9', '#F59E0B', '#EC4899', '#8B5CF6'];
  const combined = [accent, success, ...extra].filter((c) => /^#[0-9a-f]{3,8}$/i.test(c));
  return combined.length >= 3 ? Array.from(new Set(combined)) : DEFAULT_CELEBRATION_COLORS;
}

function getTierCrestStyles(tier: BadgeTier): {
  crestBg: string;
  crestBorder: string;
  ringColor: string;
  label: string;
} {
  switch (tier) {
    case 'platinum':
      return {
        crestBg: 'linear-gradient(135deg, #6366F1 0%, #0EA5E9 52%, #EC4899 100%)',
        crestBorder: 'rgba(165, 180, 252, 0.75)',
        ringColor: '#818CF8',
        label: 'Platinum Crest',
      };
    case 'gold':
      return {
        crestBg: 'linear-gradient(135deg, #F59E0B 0%, #FBBF24 52%, #EA580C 100%)',
        crestBorder: 'rgba(253, 224, 71, 0.78)',
        ringColor: '#F59E0B',
        label: 'Gold Crest',
      };
    case 'silver':
      return {
        crestBg: 'linear-gradient(135deg, #0284C7 0%, #38BDF8 55%, #64748B 100%)',
        crestBorder: 'rgba(125, 211, 252, 0.72)',
        ringColor: '#38BDF8',
        label: 'Silver Crest',
      };
    case 'bronze':
      return {
        crestBg: 'linear-gradient(135deg, #D97706 0%, #F97316 58%, #B45309 100%)',
        crestBorder: 'rgba(253, 186, 116, 0.72)',
        ringColor: '#FB923C',
        label: 'Bronze Crest',
      };
    default:
      return {
        crestBg: 'linear-gradient(135deg, #059669 0%, #10B981 55%, #0EA5E9 100%)',
        crestBorder: 'rgba(110, 231, 183, 0.72)',
        ringColor: '#10B981',
        label: 'Spark Crest',
      };
  }
}

const ORBITAL_SPARKS = [
  { x: -34, y: -26, delay: 0.08, size: 11 },
  { x: 34, y: -28, delay: 0.14, size: 13 },
  { x: -36, y: 24, delay: 0.2, size: 10 },
  { x: 36, y: 26, delay: 0.24, size: 12 },
];

export function CelebrationBurst({
  event,
  reduceMotion,
  onDismiss,
}: CelebrationBurstProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);

  const systemReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const skipParticles = reduceMotion || systemReduced;

  // Escape key closes active celebration cleanly
  useEffect(() => {
    if (!event) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onDismiss();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [event, onDismiss]);

  // Auto-dismiss banner after 6.4s unless user hovers over it
  useEffect(() => {
    if (!event || hovered) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 6400);
    return () => window.clearTimeout(timer);
  }, [event, hovered, replayNonce, onDismiss]);

  // High-FPS HTML5 Canvas Confetti Physics Engine
  useEffect(() => {
    if (!event || skipParticles) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isStreakOrGrand = event.kind === 'streak_milestone' || event.intensity === 'grand';
    const palette = resolveThemeConfettiPalette(isStreakOrGrand);
    const particles = createConfettiBurst(width, height, event.intensity, palette);

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const handleResize = () => {
      if (!canvasRef.current) return;
      width = window.innerWidth;
      height = window.innerHeight;
      canvasRef.current.width = Math.round(width * dpr);
      canvasRef.current.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    window.addEventListener('resize', handleResize);

    const tick = (now: number) => {
      const dtScale = Math.min((now - lastTime) / 16.667, 2.4);
      lastTime = now;
      const elapsed = now - startTime;

      ctx.clearRect(0, 0, width, height);

      let aliveCount = 0;
      for (const p of particles) {
        p.vx *= Math.pow(p.drag, dtScale);
        p.vy = p.vy * Math.pow(p.drag, dtScale) + p.gravity * dtScale;
        p.tiltAngle += p.tiltSpeed * dtScale;
        p.x += (p.vx + Math.sin(p.tiltAngle) * 0.65) * dtScale;
        p.y += p.vy * dtScale;
        p.rotation += p.rotationSpeed * dtScale;

        if (elapsed > 2200) {
          p.opacity = Math.max(0, p.opacity - 0.022 * dtScale);
        }

        if (p.opacity <= 0.01 || p.y > height + 40) continue;
        aliveCount += 1;

        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'spark') {
          const r = p.size * 0.58;
          ctx.beginPath();
          for (let s = 0; s < 4; s++) {
            const angle = (s * Math.PI) / 2;
            ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
            ctx.lineTo(
              Math.cos(angle + Math.PI / 4) * (r * 0.34),
              Math.sin(angle + Math.PI / 4) * (r * 0.34)
            );
          }
          ctx.closePath();
          ctx.fill();
        } else {
          const w = p.size;
          const h = p.size * (0.45 + 0.45 * Math.abs(Math.cos(p.tiltAngle)));
          ctx.fillRect(-w / 2, -h / 2, w, h);
        }
        ctx.restore();
      }

      if (aliveCount > 0 && elapsed < 4200) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, width, height);
    };
  }, [event, skipParticles, replayNonce]);

  const leadBadge = event?.badges?.[0];
  const tierStyles = getTierCrestStyles(
    leadBadge?.tier || (event?.kind === 'streak_milestone' ? 'gold' : 'spark')
  );
  const isBadgeUnlock =
    Boolean(event) &&
    (event?.kind === 'streak_milestone' ||
      event?.kind === 'study_milestone' ||
      (event?.badges?.length || 0) > 0);

  const Icon =
    event?.kind === 'streak_milestone'
      ? Flame
      : event?.kind === 'daily_goal'
      ? CheckCircle2
      : leadBadge?.tier === 'gold' || leadBadge?.tier === 'platinum'
      ? Trophy
      : Award;

  return (
    <>
      {!skipParticles && event && (
        <canvas
          key={`confetti-${event.id}-${replayNonce}`}
          ref={canvasRef}
          data-testid="celebration-confetti-canvas"
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-50"
        />
      )}

      <div className="fixed top-20 inset-x-0 z-50 flex justify-center px-4 pointer-events-none">
        <AnimatePresence>
          {event && (
            <motion.div
              key={`${event.id}-${replayNonce}`}
              role="status"
              aria-live="polite"
              data-testid="celebration-banner"
              initial={{ opacity: 0, y: -20, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 26 }}
              onMouseEnter={() => setHovered(true)}
              onMouseLeave={() => setHovered(false)}
              className="pointer-events-auto relative w-full max-w-xl bg-[var(--cp-surface)] rounded-[24px] overflow-hidden shadow-2xl border border-[var(--cp-border)]"
              style={{
                backgroundImage:
                  'linear-gradient(155deg, rgba(255,255,255,0.12) 0%, transparent 48%, rgba(var(--cp-accent-rgb-1), 0.06) 100%)',
                boxShadow:
                  '0 28px 64px -16px rgba(15, 23, 42, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.65)',
              }}
            >
              {/* Top Tier Specular Accent Strip */}
              <div
                aria-hidden="true"
                className="h-1.5 w-full"
                style={{ background: tierStyles.crestBg }}
              />

              <div className="p-5 sm:p-6 flex items-start gap-4 sm:gap-5">
                {/* 3D Animated Badge Unlock Crest Medallion */}
                <div
                  className="relative shrink-0 mt-0.5 flex items-center justify-center"
                  style={{ perspective: 700 }}
                >
                  {!skipParticles && (
                    <>
                      {/* Expanding Shockwave Halo */}
                      <motion.span
                        aria-hidden="true"
                        initial={{ scale: 0.72, opacity: 0.85 }}
                        animate={{ scale: 1.95, opacity: 0 }}
                        transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute inset-0 rounded-full border-2 pointer-events-none"
                        style={{ borderColor: tierStyles.ringColor }}
                      />
                      {/* Rotating Conic Halo Ring */}
                      <span
                        aria-hidden="true"
                        className="cp-badge-orbit-ring absolute -inset-1.5 rounded-full pointer-events-none opacity-75"
                        style={{
                          background: `conic-gradient(from 0deg, transparent 0deg, ${tierStyles.ringColor} 90deg, transparent 200deg)`,
                          WebkitMask:
                            'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1px))',
                          mask: 'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1px))',
                        }}
                      />
                      {/* Bursting Orbital Micro-Sparks */}
                      {ORBITAL_SPARKS.map((sp, idx) => (
                        <motion.span
                          key={idx}
                          aria-hidden="true"
                          initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
                          animate={{
                            x: [0, sp.x * 0.9, sp.x],
                            y: [0, sp.y * 0.9, sp.y],
                            scale: [0, 1.15, 0],
                            opacity: [0, 1, 0],
                          }}
                          transition={{
                            duration: 0.95,
                            delay: sp.delay,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          className="absolute pointer-events-none"
                          style={{ color: tierStyles.ringColor }}
                        >
                          <Sparkles style={{ width: sp.size, height: sp.size }} />
                        </motion.span>
                      ))}
                    </>
                  )}

                  {/* 3D Spring Flip Medallion */}
                  <motion.div
                    data-testid="celebration-badge-crest"
                    initial={skipParticles ? false : { scale: 0.45, rotateY: -120 }}
                    animate={{ scale: 1, rotateY: 0 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 20 }}
                    className="cp-badge-foil relative w-16 h-16 rounded-2xl flex flex-col items-center justify-center text-white shadow-lg border"
                    style={{
                      background: tierStyles.crestBg,
                      borderColor: tierStyles.crestBorder,
                      boxShadow: `0 12px 28px -8px ${tierStyles.ringColor}66, inset 0 1px 0 rgba(255,255,255,0.55)`,
                    }}
                  >
                    <Icon className="w-6 h-6 drop-shadow-xs" aria-hidden="true" />
                    {event.streakDays > 0 && event.kind === 'streak_milestone' && (
                      <span className="text-[10px] font-mono font-bold leading-none mt-1 tracking-tight tabular-nums">
                        {event.streakDays}D
                      </span>
                    )}
                  </motion.div>
                </div>

                {/* Title, Narrative & Unlocked Badges Row */}
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      {isBadgeUnlock && (
                        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--cp-accent-text)]">
                          {event.kind === 'streak_milestone'
                            ? `${tierStyles.label} · Streak Milestone Unlocked`
                            : 'Achievement Unlocked'}
                        </p>
                      )}
                      <p className="text-base sm:text-lg font-bold text-[var(--cp-text)] font-display leading-snug">
                        {event.title}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-1">
                      {!skipParticles && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.9, rotate: -30 }}
                          onClick={() => setReplayNonce((n) => n + 1)}
                          aria-label="Replay celebration animation"
                          title="Replay burst"
                          className="p-1.5 text-[var(--cp-text-subtle)] hover:text-[var(--cp-accent-text)] rounded-lg transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        </motion.button>
                      )}
                      <button
                        type="button"
                        onClick={onDismiss}
                        aria-label="Dismiss celebration"
                        className="p-1.5 text-[var(--cp-text-subtle)] hover:text-[var(--cp-text)] rounded-lg transition-colors"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-[var(--cp-text-muted)] leading-relaxed">
                    {event.subtitle}
                  </p>

                  {event.badges && event.badges.length > 0 && (
                    <div
                      data-testid="celebration-unlocked-badges"
                      className="flex flex-wrap items-center gap-2 pt-0.5"
                    >
                      {event.badges.slice(0, 3).map((b, idx) => {
                        const badgeStyle = getTierCrestStyles(b.tier);
                        return (
                          <motion.span
                            key={b.id}
                            initial={skipParticles ? false : { opacity: 0, scale: 0.8, y: 6 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            transition={{
                              type: 'spring',
                              stiffness: 420,
                              damping: 22,
                              delay: 0.12 + idx * 0.07,
                            }}
                            className="cp-badge-foil inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-alt)]/75 text-[11px] font-semibold text-[var(--cp-text)]"
                          >
                            <span
                              aria-hidden="true"
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ background: badgeStyle.crestBg }}
                            />
                            <span>{b.title}</span>
                          </motion.span>
                        );
                      })}
                    </div>
                  )}

                  <div className="pt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold text-[var(--cp-accent-text)] tabular-nums">
                    <span>{event.metricLabel}</span>
                    {event.unlockedMilestones.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          +{event.unlockedMilestones.length} badge
                          {event.unlockedMilestones.length === 1 ? '' : 's'} unlocked
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Smooth Auto-Dismiss Timer Bar (pauses on hover) */}
              {!skipParticles && (
                <div className="h-0.5 w-full bg-[var(--cp-surface-alt)] overflow-hidden">
                  <motion.div
                    key={`progress-${event.id}-${replayNonce}-${hovered ? 'paused' : 'run'}`}
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: hovered ? 1 : 0 }}
                    transition={{ duration: hovered ? 0.2 : 6.4, ease: 'linear' }}
                    className="h-full origin-left opacity-65"
                    style={{ background: tierStyles.crestBg }}
                  />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
