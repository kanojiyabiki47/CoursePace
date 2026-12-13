import { useRef, type ReactNode } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from 'motion/react';

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'article';
  hoverLift?: boolean;
  delay?: number;
  revealOnScroll?: boolean;
  testId?: string;
}

function getMotionTiltScale(): number {
  if (typeof document === 'undefined') return 1;
  if (document.documentElement.getAttribute('data-reduce-motion') === 'true') return 0;
  const level = document.documentElement.getAttribute('data-motion-intensity');
  if (level === 'calm') return 0.55;
  if (level === 'dynamic') return 0.95;
  return 1.35;
}

export function SpotlightCard({
  children,
  className = '',
  as = 'div',
  hoverLift = true,
  delay = 0,
  revealOnScroll = false,
  testId,
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rawLiftY = useMotionValue(0);
  const rawScale = useMotionValue(1);
  const spotX = useMotionValue(50);
  const spotY = useMotionValue(50);
  const glowOpacity = useMotionValue(0);

  const springConfig = { stiffness: 250, damping: 26, mass: 0.55 };
  const rotateX = useSpring(rawRotateX, springConfig);
  const rotateY = useSpring(rawRotateY, springConfig);
  const liftY = useSpring(rawLiftY, springConfig);
  const scale = useSpring(rawScale, springConfig);
  const smoothSpotX = useSpring(spotX, { stiffness: 320, damping: 28, mass: 0.4 });
  const smoothSpotY = useSpring(spotY, { stiffness: 320, damping: 28, mass: 0.4 });
  const smoothGlowOpacity = useSpring(glowOpacity, { stiffness: 220, damping: 24 });

  const spotXPercent = useMotionTemplate`${smoothSpotX}%`;
  const spotYPercent = useMotionTemplate`${smoothSpotY}%`;
  const specularRim = useMotionTemplate`radial-gradient(480px circle at ${spotXPercent} ${spotYPercent}, rgba(var(--cp-accent-rgb-1), 0.26), rgba(var(--cp-accent-rgb-2), 0.13) 36%, rgba(var(--cp-accent-rgb-3), 0.05) 60%, transparent 76%)`;
  const specularBorderGlow = useMotionTemplate`radial-gradient(280px circle at ${spotXPercent} ${spotYPercent}, rgba(255, 255, 255, 0.78), rgba(var(--cp-accent-rgb-1), 0.65) 42%, transparent 76%)`;

  function handlePointerMove(e: React.PointerEvent<HTMLElement>) {
    const el = cardRef.current;
    if (!el || e.pointerType === 'touch') return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    spotX.set(px);
    spotY.set(py);
    glowOpacity.set(1);

    const intensity = getMotionTiltScale();
    if (hoverLift && intensity > 0) {
      const nx = (px / 100 - 0.5) * 2;
      const ny = (py / 100 - 0.5) * 2;
      rawRotateX.set(-ny * 3.1 * intensity);
      rawRotateY.set(nx * 3.5 * intensity);
      rawLiftY.set(-4 * Math.min(1.25, intensity));
      rawScale.set(1 + 0.01 * intensity);
    }
  }

  function handlePointerEnter() {
    const intensity = getMotionTiltScale();
    glowOpacity.set(1);
    if (hoverLift && intensity > 0) {
      rawLiftY.set(-4 * Math.min(1.25, intensity));
      rawScale.set(1 + 0.01 * intensity);
    }
  }

  function handlePointerLeave() {
    glowOpacity.set(0);
    rawRotateX.set(0);
    rawRotateY.set(0);
    rawLiftY.set(0);
    rawScale.set(1);
  }

  const Component = as === 'article' ? motion.article : motion.div;

  return (
    <Component
      ref={cardRef as never}
      data-testid={testId}
      initial={{ opacity: 0, y: revealOnScroll ? 24 : 12, scale: revealOnScroll ? 0.975 : 0.99 }}
      animate={revealOnScroll ? undefined : { opacity: 1, y: 0, scale: 1 }}
      whileInView={revealOnScroll ? { opacity: 1, y: 0, scale: 1 } : undefined}
      viewport={revealOnScroll ? { once: true, amount: 0.08 } : undefined}
      transition={{
        opacity: { duration: 0.34, delay, ease: [0.16, 1, 0.3, 1] },
        y: { type: 'spring', stiffness: 300, damping: 26, delay },
        scale: { duration: 0.34, delay, ease: [0.16, 1, 0.3, 1] },
      }}
      style={{
        transformPerspective: 1100,
        rotateX: hoverLift ? rotateX : 0,
        rotateY: hoverLift ? rotateY : 0,
        y: hoverLift ? liftY : 0,
        scale: hoverLift ? scale : 1,
      }}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className={`relative cp-card cp-spotlight-card overflow-hidden ${className}`}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: specularRim,
          opacity: smoothGlowOpacity,
        }}
      />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        style={{
          padding: '1px',
          background: specularBorderGlow,
          opacity: smoothGlowOpacity,
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
        }}
      />
      <div className="relative z-10 h-full flex flex-col justify-between">{children}</div>
    </Component>
  );
}
