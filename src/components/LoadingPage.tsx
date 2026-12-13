import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, BookOpenCheck, Layers, Sparkles } from 'lucide-react';
import type { AnimatedBgStyleId } from '../utils/theme';
import { AnimatedBackdrop } from './AnimatedBackdrop';

export type LoadingPageMode = 'launch' | 'sync' | 'building';

interface LoadingPageProps {
  mode?: LoadingPageMode;
  courseTitle?: string;
  dailyPaceMinutes?: number;
  animatedBackground?: boolean;
  animatedBgStyle?: AnimatedBgStyleId;
  onSkip?: () => void;
}

export function LoadingPage({
  mode = 'launch',
  courseTitle,
  dailyPaceMinutes = 60,
  animatedBackground = true,
  animatedBgStyle = 'aurora',
  onSkip,
}: LoadingPageProps) {
  const [progress, setProgress] = useState(mode === 'launch' ? 40 : 24);

  useEffect(() => {
    setProgress(mode === 'launch' ? 42 : 22);
    const intervalMs = mode === 'building' ? 240 : 45;
    const step = mode === 'building' ? 5 : 9;
    const max = mode === 'building' ? 94 : 100;

    const timer = window.setInterval(() => {
      setProgress((prev) => (prev < max ? Math.min(max, prev + step) : prev));
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [mode]);

  const title =
    mode === 'building'
      ? 'Building your course'
      : mode === 'sync'
      ? 'Syncing workspace'
      : 'CoursePace';

  const subtitle =
    mode === 'building'
      ? courseTitle
        ? `Organizing "${courseTitle}" into ${dailyPaceMinutes}-minute daily lessons.`
        : `Slicing your video into ${dailyPaceMinutes}-minute daily lessons.`
      : mode === 'sync'
      ? 'Loading your saved courses and study streak.'
      : 'Preparing your study studio.';

  return (
    <motion.div
      data-testid="loading-page"
      data-loading-mode={mode}
      role="status"
      aria-live="polite"
      aria-label={title}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.99 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className={
        mode === 'building'
          ? 'relative w-full min-h-[420px] flex items-center justify-center px-4 py-10'
          : 'fixed inset-0 z-50 flex items-center justify-center px-4 py-8 bg-[var(--cp-bg)] text-[var(--cp-text)] overflow-hidden'
      }
    >
      {mode !== 'building' && (
        <AnimatedBackdrop
          enabled={animatedBackground}
          styleVariant={animatedBgStyle}
          variant="page"
        />
      )}

      <motion.div
        initial={{ opacity: 0, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-[360px] cp-spatial-stage rounded-[28px] p-7 text-center space-y-5 overflow-hidden"
      >
        {mode === 'building' && (
          <AnimatedBackdrop
            enabled={animatedBackground}
            styleVariant={animatedBgStyle}
            variant="hero"
          />
        )}

        <div className="relative z-10 space-y-5">
          <div className="relative mx-auto w-14 h-14 flex items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full border-2 border-[var(--cp-border-subtle)] border-t-[var(--cp-accent)] animate-spin"
            />
            <div className="w-10 h-10 rounded-xl cp-accent-btn flex items-center justify-center shadow-xs">
              {mode === 'building' ? (
                <Layers className="w-4 h-4" aria-hidden="true" />
              ) : mode === 'sync' ? (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              ) : (
                <BookOpenCheck className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
          </div>

          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-[var(--cp-text)] font-display">
              {title}
            </h1>
            <p className="text-xs text-[var(--cp-text-muted)] leading-relaxed">{subtitle}</p>
          </div>

          <div className="space-y-2">
            <div className="w-full h-1.5 rounded-full bg-[var(--cp-surface-alt)] overflow-hidden">
              <motion.div
                className="h-full rounded-full"
                style={{ background: 'var(--cp-accent-grad)' }}
                initial={{ width: '18%' }}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
            <p
              data-testid="loading-page-percent"
              className="text-[11px] font-mono font-semibold tabular-nums text-[var(--cp-text-subtle)]"
            >
              {progress}%
            </p>
          </div>

          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              className="px-4 py-2 text-xs font-semibold text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] cp-spatial-dock rounded-xl transition-colors inline-flex items-center gap-1.5"
            >
              <span>Enter Workspace</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
