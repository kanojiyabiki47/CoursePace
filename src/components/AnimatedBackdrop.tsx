import { useEffect, useRef } from 'react';
import type { AnimatedBgStyleId } from '../utils/theme';

interface AnimatedBackdropProps {
  enabled: boolean;
  styleVariant: AnimatedBgStyleId;
  variant?: 'page' | 'hero';
}

function readIntensityMultiplier(): number {
  if (typeof document === 'undefined') return 1.25;
  const level = document.documentElement.getAttribute('data-motion-intensity');
  if (level === 'calm') return 0.55;
  if (level === 'dynamic') return 1.0;
  return 1.45;
}

export function AnimatedBackdrop({
  enabled,
  styleVariant,
  variant = 'page',
}: AnimatedBackdropProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const el = containerRef.current;
    if (!el) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.getAttribute('data-reduce-motion') === 'true');
    if (reduceMotion) return;

    let targetX = 50;
    let targetY = 44;
    let currentX = 50;
    let currentY = 44;
    let trailX = 50;
    let trailY = 44;
    let velocityX = 0;
    let velocityY = 0;
    let boxW = el.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1200);
    let boxH = el.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720);
    let lastTs = 0;
    let rafId = 0;
    let animating = false;

    const updateVars = (speedGlow: number) => {
      const amp = readIntensityMultiplier();
      const baseDrift = variant === 'hero' ? 0.56 * amp : 0.44 * amp;
      const deepDrift = variant === 'hero' ? 0.96 * amp : 0.76 * amp;
      const haloPxX = (currentX / 100) * boxW;
      const haloPxY = (currentY / 100) * boxH;
      const trailPxX = (trailX / 100) * boxW;
      const trailPxY = (trailY / 100) * boxH;
      const haloScale = 1 + speedGlow * 0.14;

      el.style.setProperty('--px', `${currentX.toFixed(2)}%`);
      el.style.setProperty('--py', `${currentY.toFixed(2)}%`);
      el.style.setProperty('--halo-x', `${haloPxX.toFixed(1)}px`);
      el.style.setProperty('--halo-y', `${haloPxY.toFixed(1)}px`);
      el.style.setProperty('--trail-x', `${trailPxX.toFixed(1)}px`);
      el.style.setProperty('--trail-y', `${trailPxY.toFixed(1)}px`);
      el.style.setProperty('--halo-scale', haloScale.toFixed(3));
      el.style.setProperty('--drift-x', `${((currentX - 50) * baseDrift).toFixed(2)}px`);
      el.style.setProperty('--drift-y', `${((currentY - 50) * baseDrift * 0.82).toFixed(2)}px`);
      el.style.setProperty('--drift-deep-x', `${((50 - currentX) * deepDrift).toFixed(2)}px`);
      el.style.setProperty('--drift-deep-y', `${((50 - currentY) * deepDrift * 0.85).toFixed(2)}px`);
      el.style.setProperty('--cursor-energy', `${(0.84 + speedGlow * 0.36).toFixed(2)}`);
    };

    updateVars(0);

    const tick = (now: number) => {
      const dt = lastTs > 0 ? Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000)) : 1 / 60;
      lastTs = now;

      // Frame-rate independent exponential smoothing for 60Hz/120Hz fluidity
      const leadLerp = 1 - Math.exp(-11.5 * dt);
      const trailLerp = 1 - Math.exp(-5.8 * dt);
      const dx = targetX - currentX;
      const dy = targetY - currentY;

      currentX += dx * leadLerp;
      currentY += dy * leadLerp;
      trailX += (currentX - trailX) * trailLerp;
      trailY += (currentY - trailY) * trailLerp;

      const velLerp = 1 - Math.exp(-13 * dt);
      velocityX += (dx * 0.32 - velocityX) * velLerp;
      velocityY += (dy * 0.32 - velocityY) * velLerp;

      const speedGlow = Math.min(1, Math.hypot(velocityX, velocityY) * 0.16);
      updateVars(speedGlow);

      const trailLag = Math.hypot(currentX - trailX, currentY - trailY);
      if (Math.abs(dx) > 0.03 || Math.abs(dy) > 0.03 || trailLag > 0.04 || speedGlow > 0.015) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        el.style.setProperty('--cursor-energy', '0.86');
        el.style.setProperty('--halo-scale', '1');
        lastTs = 0;
        animating = false;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (variant === 'hero') {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        boxW = rect.width;
        boxH = rect.height;
        const relX = ((e.clientX - rect.left) / rect.width) * 100;
        const relY = ((e.clientY - rect.top) / rect.height) * 100;
        targetX = Math.max(-12, Math.min(112, relX));
        targetY = Math.max(-12, Math.min(112, relY));
      } else {
        const vw = Math.max(1, window.innerWidth);
        const vh = Math.max(1, window.innerHeight);
        boxW = vw;
        boxH = vh;
        targetX = Math.max(-5, Math.min(105, (e.clientX / vw) * 100));
        targetY = Math.max(-5, Math.min(105, (e.clientY / vh) * 100));
      }
      if (!animating) {
        animating = true;
        lastTs = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [enabled, variant]);

  if (!enabled) return null;

  if (variant === 'hero') {
    return (
      <div
        ref={containerRef}
        aria-hidden="true"
        data-testid="hero-animated-bg"
        data-bg-style={styleVariant}
        style={{ contain: 'layout paint' }}
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[32px]"
      >
        {/* High-energy interactive cursor liquid spotlight & GPU-composited dual halo */}
        <div
          className="absolute inset-0 transition-opacity duration-200"
          style={{
            opacity: 'var(--cursor-energy, 0.88)' as never,
            background:
              'radial-gradient(580px circle at var(--px, 50%) var(--py, 44%), rgba(var(--cp-accent-rgb-1), 0.34), rgba(var(--cp-accent-rgb-2), 0.18) 36%, rgba(var(--cp-accent-rgb-3), 0.08) 58%, transparent 75%)',
          }}
        />
        <div
          className="absolute left-0 top-0 w-72 h-72 rounded-full border border-white/25 dark:border-white/15 blur-[1px] will-change-transform"
          style={{
            transform:
              'translate3d(var(--halo-x, 380px), var(--halo-y, 240px), 0) translate3d(-50%, -50%, 0) scale(var(--halo-scale, 1))',
            background:
              'radial-gradient(circle, rgba(255,255,255,0.2) 0%, rgba(var(--cp-accent-rgb-2), 0.14) 48%, transparent 74%)',
          }}
        />
        <div
          className="absolute left-0 top-0 w-[440px] h-[440px] rounded-full opacity-75 will-change-transform"
          style={{
            transform:
              'translate3d(var(--trail-x, 380px), var(--trail-y, 240px), 0) translate3d(-50%, -50%, 0)',
            background:
              'radial-gradient(circle, rgba(var(--cp-accent-rgb-3), 0.16) 0%, rgba(var(--cp-accent-rgb-1), 0.08) 40%, transparent 72%)',
          }}
        />

        {/* Foreground Parallax Layer */}
        <div
          className="absolute inset-0"
          style={{
            transform: 'translate3d(var(--drift-x, 0px), var(--drift-y, 0px), 0)',
          }}
        >
          {styleVariant === 'aurora' && (
            <>
              <div
                className="cp-anim-drift absolute -top-28 -left-16 w-[620px] h-[500px] rounded-full opacity-95"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--cp-accent-rgb-1), 0.36) 0%, rgba(var(--cp-accent-rgb-2), 0.2) 42%, transparent 72%)',
                }}
              />
              <div
                className="cp-anim-drift-reverse absolute -bottom-28 -right-12 w-[640px] h-[500px] rounded-full opacity-95"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--cp-accent-rgb-2), 0.3) 0%, rgba(var(--cp-accent-rgb-3), 0.2) 42%, transparent 72%)',
                }}
              />
              <div
                className="cp-anim-mesh absolute top-1/4 left-1/2 -translate-x-1/2 w-[560px] h-[340px] rounded-full opacity-90"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--cp-accent-rgb-3), 0.24) 0%, rgba(var(--cp-accent-rgb-1), 0.08) 44%, transparent 72%)',
                }}
              />
            </>
          )}

          {styleVariant === 'mesh' && (
            <div className="absolute inset-0 cp-anim-mesh opacity-95">
              <div
                className="cp-anim-drift absolute -top-24 left-[8%] w-[540px] h-[440px] rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--cp-accent-rgb-1), 0.36) 0%, rgba(var(--cp-accent-rgb-1), 0.12) 40%, transparent 70%)',
                }}
              />
              <div
                className="cp-anim-drift-reverse absolute top-[14%] right-[6%] w-[520px] h-[420px] rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--cp-accent-rgb-2), 0.32) 0%, rgba(var(--cp-accent-rgb-2), 0.1) 42%, transparent 70%)',
                }}
              />
              <div
                className="absolute -bottom-24 left-[32%] w-[540px] h-[380px] rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--cp-accent-rgb-3), 0.26) 0%, rgba(var(--cp-accent-rgb-3), 0.08) 42%, transparent 70%)',
                }}
              />
            </div>
          )}

          {styleVariant === 'orbits' && (
            <div className="absolute inset-0 flex items-center justify-center opacity-95">
              <svg
                viewBox="0 0 640 380"
                className="w-full max-w-[740px] h-auto cp-anim-orbit"
                fill="none"
              >
                <defs>
                  <linearGradient id="cpOrbitGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="rgb(var(--cp-accent-rgb-1))" stopOpacity="0.62" />
                    <stop offset="50%" stopColor="rgb(var(--cp-accent-rgb-2))" stopOpacity="0.52" />
                    <stop offset="100%" stopColor="rgb(var(--cp-accent-rgb-3))" stopOpacity="0.5" />
                  </linearGradient>
                </defs>
                <circle
                  cx="320"
                  cy="190"
                  r="142"
                  stroke="url(#cpOrbitGrad)"
                  strokeWidth="2"
                  strokeDasharray="8 10"
                />
                <circle cx="462" cy="190" r="6" fill="rgb(var(--cp-accent-rgb-1))" fillOpacity="0.9" />
                <circle cx="178" cy="190" r="5" fill="rgb(var(--cp-accent-rgb-2))" fillOpacity="0.9" />
              </svg>
              <svg
                viewBox="0 0 640 380"
                className="absolute w-full max-w-[740px] h-auto cp-anim-orbit-reverse"
                fill="none"
              >
                <circle
                  cx="320"
                  cy="190"
                  r="192"
                  stroke="rgb(var(--cp-accent-rgb-3))"
                  strokeOpacity="0.4"
                  strokeWidth="1.6"
                  strokeDasharray="4 14"
                />
                <circle cx="320" cy="382" r="4.5" fill="rgb(var(--cp-accent-rgb-3))" fillOpacity="0.86" />
              </svg>
            </div>
          )}

          {styleVariant === 'waves' && (
            <div className="absolute inset-0 flex items-center justify-center opacity-95">
              <svg
                viewBox="0 0 900 360"
                className="w-full h-full cp-anim-drift"
                preserveAspectRatio="none"
                fill="none"
              >
                <defs>
                  <linearGradient id="cpWaveGrad1" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="rgb(var(--cp-accent-rgb-1))" stopOpacity="0.58" />
                    <stop offset="50%" stopColor="rgb(var(--cp-accent-rgb-2))" stopOpacity="0.52" />
                    <stop offset="100%" stopColor="rgb(var(--cp-accent-rgb-3))" stopOpacity="0.46" />
                  </linearGradient>
                </defs>
                <path
                  d="M-60 220 C 180 110, 380 300, 620 175 C 760 105, 860 160, 960 125"
                  stroke="url(#cpWaveGrad1)"
                  strokeWidth="3.6"
                />
                <path
                  d="M-40 265 C 210 165, 410 330, 660 215 C 790 155, 880 205, 960 175"
                  stroke="url(#cpWaveGrad1)"
                  strokeOpacity="0.8"
                  strokeWidth="2.6"
                />
                <path
                  d="M-50 170 C 170 80, 420 250, 660 130 C 790 70, 880 120, 960 95"
                  stroke="url(#cpWaveGrad1)"
                  strokeOpacity="0.62"
                  strokeWidth="2"
                />
              </svg>
            </div>
          )}

          {styleVariant === 'prism' && (
            <div className="absolute inset-0 overflow-hidden opacity-95">
              <div
                className="cp-anim-prism absolute -top-24 -left-16 w-[66%] h-[155%] blur-md"
                style={{
                  background:
                    'linear-gradient(115deg, transparent 15%, rgba(var(--cp-accent-rgb-1), 0.34) 42%, rgba(var(--cp-accent-rgb-2), 0.26) 58%, transparent 82%)',
                }}
              />
              <div
                className="cp-anim-drift-reverse absolute -top-16 right-[-10%] w-[56%] h-[145%] blur-md"
                style={{
                  background:
                    'linear-gradient(125deg, transparent 18%, rgba(var(--cp-accent-rgb-3), 0.28) 48%, rgba(var(--cp-accent-rgb-1), 0.2) 68%, transparent 88%)',
                }}
              />
            </div>
          )}

          {styleVariant === 'nebula' && (
            <div className="absolute inset-0 overflow-hidden">
              <div
                className="cp-anim-mesh absolute -top-20 left-[12%] w-[520px] h-[400px] rounded-full opacity-95"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--cp-accent-rgb-2), 0.36) 0%, rgba(var(--cp-accent-rgb-3), 0.26) 45%, transparent 74%)',
                }}
              />
              <div
                className="cp-anim-drift-reverse absolute -bottom-24 right-[8%] w-[520px] h-[400px] rounded-full opacity-90"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--cp-accent-rgb-1), 0.36) 0%, rgba(var(--cp-accent-rgb-2), 0.2) 50%, transparent 75%)',
                }}
              />
              {[
                { top: '18%', left: '16%', size: 5.5, delay: '0s' },
                { top: '26%', left: '78%', size: 4.5, delay: '1.1s' },
                { top: '64%', left: '22%', size: 4.5, delay: '2.2s' },
                { top: '72%', left: '84%', size: 6.5, delay: '0.6s' },
                { top: '42%', left: '90%', size: 3.5, delay: '1.7s' },
                { top: '14%', left: '54%', size: 4, delay: '2.9s' },
              ].map((star, idx) => (
                <span
                  key={idx}
                  className="cp-anim-twinkle absolute rounded-full"
                  style={{
                    top: star.top,
                    left: star.left,
                    width: `${star.size}px`,
                    height: `${star.size}px`,
                    animationDelay: star.delay,
                    backgroundColor: 'rgb(var(--cp-accent-rgb-1))',
                    boxShadow: '0 0 14px rgba(var(--cp-accent-rgb-1), 0.85)',
                  }}
                />
              ))}
            </div>
          )}

          {styleVariant === 'ribbons' && (
            <div className="absolute inset-0 overflow-hidden opacity-95">
              <svg
                viewBox="0 0 960 420"
                className="w-full h-full cp-anim-ribbon"
                preserveAspectRatio="none"
                fill="none"
              >
                <defs>
                  <linearGradient id="cpRibbonA" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="rgb(var(--cp-accent-rgb-1))" stopOpacity="0.34" />
                    <stop offset="50%" stopColor="rgb(var(--cp-accent-rgb-2))" stopOpacity="0.26" />
                    <stop offset="100%" stopColor="rgb(var(--cp-accent-rgb-3))" stopOpacity="0.08" />
                  </linearGradient>
                  <linearGradient id="cpRibbonB" x1="1" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgb(var(--cp-accent-rgb-3))" stopOpacity="0.3" />
                    <stop offset="55%" stopColor="rgb(var(--cp-accent-rgb-1))" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="rgb(var(--cp-accent-rgb-2))" stopOpacity="0.05" />
                  </linearGradient>
                </defs>
                <path
                  d="M-80 285 C 140 165, 360 355, 620 215 C 790 125, 920 190, 1040 135 L 1040 245 C 880 305, 720 245, 560 325 C 320 425, 110 275, -80 375 Z"
                  fill="url(#cpRibbonA)"
                />
                <path
                  d="M-60 140 C 190 45, 420 225, 690 105 C 830 45, 940 95, 1040 60 L 1040 145 C 910 195, 760 155, 610 210 C 370 295, 140 145, -60 220 Z"
                  fill="url(#cpRibbonB)"
                />
              </svg>
            </div>
          )}

          {styleVariant === 'caustics' && (
            <div className="absolute inset-0 overflow-hidden opacity-95">
              <div
                className="cp-anim-caustics absolute -top-24 -left-16 w-[62%] h-[130%] rounded-[48%] blur-md"
                style={{
                  background:
                    'radial-gradient(ellipse at 45% 40%, rgba(var(--cp-accent-rgb-1), 0.4), rgba(var(--cp-accent-rgb-2), 0.2) 45%, transparent 72%)',
                }}
              />
              <div
                className="cp-anim-drift-reverse absolute -bottom-24 -right-12 w-[62%] h-[125%] rounded-[46%] blur-md"
                style={{
                  background:
                    'radial-gradient(ellipse at 55% 60%, rgba(var(--cp-accent-rgb-2), 0.36), rgba(var(--cp-accent-rgb-3), 0.22) 48%, transparent 72%)',
                }}
              />
            </div>
          )}

          {styleVariant === 'pulse_rings' && (
            <div className="absolute inset-0 flex items-center justify-center opacity-95">
              <div
                className="cp-anim-pulse-ring absolute w-[320px] h-[320px] rounded-full border-2"
                style={{
                  borderColor: 'rgba(var(--cp-accent-rgb-1), 0.4)',
                  boxShadow: '0 0 48px rgba(var(--cp-accent-rgb-1), 0.2)',
                }}
              />
              <div
                className="cp-anim-pulse-ring absolute w-[460px] h-[460px] rounded-full border"
                style={{
                  animationDelay: '1.6s',
                  borderColor: 'rgba(var(--cp-accent-rgb-2), 0.32)',
                }}
              />
              <div
                className="cp-anim-pulse-ring absolute w-[600px] h-[600px] rounded-full border"
                style={{
                  animationDelay: '3.2s',
                  borderColor: 'rgba(var(--cp-accent-rgb-3), 0.24)',
                }}
              />
            </div>
          )}

          {styleVariant === 'starfield' && (
            <div className="absolute inset-0 overflow-hidden">
              <div
                className="cp-anim-mesh absolute -top-28 left-[18%] w-[540px] h-[340px] rounded-full opacity-85"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--cp-accent-rgb-1), 0.28) 0%, rgba(var(--cp-accent-rgb-3), 0.18) 55%, transparent 76%)',
                }}
              />
              {[
                { top: '12%', left: '10%', size: 4, delay: '0s' },
                { top: '24%', left: '28%', size: 3, delay: '0.8s' },
                { top: '18%', left: '68%', size: 4.5, delay: '1.4s' },
                { top: '34%', left: '84%', size: 3.5, delay: '2.1s' },
                { top: '58%', left: '15%', size: 3.5, delay: '1.1s' },
                { top: '68%', left: '42%', size: 5, delay: '2.6s' },
                { top: '76%', left: '78%', size: 4, delay: '0.4s' },
                { top: '48%', left: '62%', size: 3, delay: '1.9s' },
                { top: '82%', left: '24%', size: 3.5, delay: '2.9s' },
                { top: '14%', left: '46%', size: 3.5, delay: '0.5s' },
              ].map((star, idx) => (
                <span
                  key={idx}
                  className="cp-anim-twinkle absolute rounded-full"
                  style={{
                    top: star.top,
                    left: star.left,
                    width: `${star.size}px`,
                    height: `${star.size}px`,
                    animationDelay: star.delay,
                    backgroundColor: 'rgb(var(--cp-accent-rgb-1))',
                    boxShadow: '0 0 12px rgba(var(--cp-accent-rgb-2), 0.9)',
                  }}
                />
              ))}
            </div>
          )}

          {styleVariant === 'horizon' && (
            <div className="absolute inset-0 overflow-hidden opacity-95">
              <div
                className="cp-anim-drift absolute inset-x-[-10%] bottom-[-35%] h-[78%] rounded-[50%]"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(var(--cp-accent-rgb-2), 0.34) 0%, rgba(var(--cp-accent-rgb-1), 0.4) 48%, rgba(var(--cp-accent-rgb-3), 0.22) 100%)',
                }}
              />
              <div
                className="cp-anim-drift-reverse absolute inset-x-[12%] top-[16%] h-[2px] opacity-75 blur-[1px]"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgb(var(--cp-accent-rgb-1)) 50%, transparent 100%)',
                }}
              />
            </div>
          )}
        </div>

        {/* Counter-parallax deep reflection layer */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            transform: 'translate3d(var(--drift-deep-x, 0px), var(--drift-deep-y, 0px), 0)',
          }}
        >
          <div
            className="absolute -bottom-32 left-1/3 w-[440px] h-[240px] rounded-full opacity-45"
            style={{
              background:
                'radial-gradient(circle, rgba(var(--cp-accent-rgb-2), 0.26) 0%, transparent 72%)',
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-testid="page-animated-bg"
      data-bg-style={styleVariant}
      style={{ contain: 'layout paint' }}
      className="pointer-events-none fixed inset-0 -z-20 overflow-hidden"
    >
      {/* Global interactive pointer aura */}
      <div
        className="absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: 'var(--cursor-energy, 0.85)' as never,
          background:
            'radial-gradient(640px circle at var(--px, 50%) var(--py, 44%), rgba(var(--cp-accent-rgb-1), 0.14), rgba(var(--cp-accent-rgb-2), 0.08) 40%, transparent 72%)',
        }}
      />

      <div
        className="absolute inset-0"
        style={{
          transform: 'translate3d(var(--drift-x, 0px), var(--drift-y, 0px), 0)',
        }}
      >
        <div
          className="cp-anim-drift absolute -top-40 left-[6%] w-[620px] h-[620px] rounded-full opacity-75"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--cp-accent-rgb-1), 0.22) 0%, rgba(var(--cp-accent-rgb-2), 0.13) 48%, transparent 72%)',
          }}
        />
        <div
          className="cp-anim-drift-reverse absolute top-[30%] right-[4%] w-[580px] h-[580px] rounded-full opacity-70"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--cp-accent-rgb-2), 0.2) 0%, rgba(var(--cp-accent-rgb-3), 0.14) 48%, transparent 72%)',
          }}
        />
        {styleVariant === 'orbits' && (
          <div className="absolute inset-0 flex items-center justify-center opacity-35">
            <svg viewBox="0 0 800 800" className="w-[920px] h-[920px] cp-anim-orbit-reverse" fill="none">
              <circle
                cx="400"
                cy="400"
                r="320"
                stroke="rgb(var(--cp-accent-rgb-1))"
                strokeOpacity="0.28"
                strokeWidth="1.4"
                strokeDasharray="10 16"
              />
            </svg>
          </div>
        )}
        {styleVariant === 'prism' && (
          <div
            className="cp-anim-prism absolute -top-24 left-[20%] w-[55%] h-[140%] opacity-55"
            style={{
              background:
                'linear-gradient(120deg, transparent 22%, rgba(var(--cp-accent-rgb-1), 0.18) 50%, transparent 78%)',
            }}
          />
        )}
        {styleVariant === 'nebula' && (
          <div
            className="cp-anim-mesh absolute bottom-[-140px] left-[28%] w-[680px] h-[420px] rounded-full opacity-65"
            style={{
              background:
                'radial-gradient(circle, rgba(var(--cp-accent-rgb-3), 0.2) 0%, rgba(var(--cp-accent-rgb-1), 0.1) 55%, transparent 75%)',
            }}
          />
        )}
        {styleVariant === 'ribbons' && (
          <div
            className="cp-anim-ribbon absolute top-[22%] -left-[10%] w-[120%] h-[260px] opacity-55"
            style={{
              background:
                'linear-gradient(95deg, transparent 8%, rgba(var(--cp-accent-rgb-1), 0.18) 38%, rgba(var(--cp-accent-rgb-2), 0.15) 65%, transparent 92%)',
            }}
          />
        )}
        {styleVariant === 'caustics' && (
          <div
            className="cp-anim-caustics absolute top-[14%] left-[12%] w-[72%] h-[55%] rounded-[48%] opacity-55"
            style={{
              background:
                'radial-gradient(ellipse, rgba(var(--cp-accent-rgb-1), 0.22) 0%, rgba(var(--cp-accent-rgb-2), 0.14) 55%, transparent 76%)',
            }}
          />
        )}
        {styleVariant === 'pulse_rings' && (
          <div className="absolute inset-0 flex items-center justify-center opacity-30">
            <div
              className="cp-anim-pulse-ring w-[680px] h-[680px] rounded-full border"
              style={{ borderColor: 'rgba(var(--cp-accent-rgb-1), 0.3)' }}
            />
          </div>
        )}
        {styleVariant === 'starfield' && (
          <div
            className="cp-anim-mesh absolute top-[18%] right-[12%] w-[520px] h-[520px] rounded-full opacity-50"
            style={{
              background:
                'radial-gradient(circle, rgba(var(--cp-accent-rgb-2), 0.18) 0%, rgba(var(--cp-accent-rgb-3), 0.1) 55%, transparent 78%)',
            }}
          />
        )}
        {styleVariant === 'horizon' && (
          <div
            className="cp-anim-drift absolute inset-x-[-8%] bottom-[-24%] h-[56%] rounded-[50%] opacity-55"
            style={{
              background:
                'linear-gradient(180deg, rgba(var(--cp-accent-rgb-2), 0.2) 0%, rgba(var(--cp-accent-rgb-1), 0.24) 55%, transparent 90%)',
            }}
          />
        )}
      </div>

      {/* Counter-parallax accent sheen */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          transform: 'translate3d(var(--drift-deep-x, 0px), var(--drift-deep-y, 0px), 0)',
        }}
      >
        <div
          className="absolute bottom-[10%] left-[20%] w-[460px] h-[460px] rounded-full opacity-35"
          style={{
            background:
              'radial-gradient(circle, rgba(var(--cp-accent-rgb-3), 0.2) 0%, transparent 72%)',
          }}
        />
      </div>
    </div>
  );
}
