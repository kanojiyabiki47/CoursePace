import { Award, CheckCircle2, Flame, Lock, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import {
  getNextStreakMilestone,
  getStreakMilestoneCatalog,
  type BadgeTier,
} from '../utils/celebration';
import type { StudyMilestone, WeeklyGoalStats } from '../utils/courseMath';
import { formatMinutesToDuration } from '../utils/courseMath';

interface SingleRingProps {
  percent: number;
  color: string;
  label: string;
  valueText: string;
  subText: string;
  size?: number;
}

export function SingleStudyRing({
  percent,
  color,
  label,
  valueText,
  subText,
  size = 86,
}: SingleRingProps) {
  const safePct = Math.max(0, Math.min(100, percent));
  const isComplete = safePct >= 100;
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (safePct / 100) * circumference;

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        {isComplete && (
          <motion.span
            key="ring-complete-halo"
            aria-hidden="true"
            initial={{ scale: 0.9, opacity: 0.55 }}
            animate={{ scale: 1.18, opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 rounded-full border-2 border-[var(--cp-success)] pointer-events-none"
          />
        )}
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--cp-surface-alt)"
            strokeWidth={strokeWidth}
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={isComplete ? 'var(--cp-success)' : color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <motion.span
            key={safePct}
            initial={isComplete ? { scale: 0.85 } : false}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            className={`text-sm font-bold tabular-nums ${
              isComplete ? 'text-emerald-700 dark:text-emerald-400' : 'text-[var(--cp-text)]'
            }`}
          >
            {safePct}%
          </motion.span>
        </div>
      </div>

      <div className="min-w-0 space-y-0.5">
        <p className="text-xs font-medium text-[var(--cp-text-subtle)]">{label}</p>
        <p className="text-base font-bold text-[var(--cp-text)] tabular-nums">{valueText}</p>
        <p className="text-xs text-[var(--cp-text-muted)] tabular-nums">{subText}</p>
      </div>
    </div>
  );
}

interface StudyGoalRingsProps {
  weekly: WeeklyGoalStats;
}

export function StudyGoalRings({ weekly }: StudyGoalRingsProps) {
  return (
    <section
      aria-label="Weekly study goal rings"
      className="cp-card rounded-2xl p-6 grid grid-cols-1 md:grid-cols-3 gap-6"
    >
      <SingleStudyRing
        percent={weekly.weeklyPercent}
        color="var(--cp-accent)"
        label="Weekly Focus Ring"
        valueText={formatMinutesToDuration(weekly.weeklyMinutes)}
        subText={`Target ${formatMinutesToDuration(weekly.weeklyTargetMinutes)} / 7 days`}
      />
      <SingleStudyRing
        percent={weekly.activeDaysPercent}
        color="var(--cp-success)"
        label="Active Days Ring"
        valueText={`${weekly.activeDaysThisWeek} / ${weekly.activeDaysTarget} days`}
        subText="5 active days weekly target"
      />
      <SingleStudyRing
        percent={weekly.avgTaskCompletionPct}
        color="#0EA5E9"
        label="Task Completion Ring"
        valueText={`${weekly.avgTaskCompletionPct}% tasks`}
        subText="Across enrolled daily lessons"
      />
    </section>
  );
}

interface ConcentricRingsProps {
  outerPercent: number;
  innerPercent: number;
  size?: number;
}

export function ConcentricStudyRings({
  outerPercent,
  innerPercent,
  size = 96,
}: ConcentricRingsProps) {
  const safeOuter = Math.max(0, Math.min(100, outerPercent));
  const safeInner = Math.max(0, Math.min(100, innerPercent));
  const ringComplete = safeOuter >= 100 || safeInner >= 100;

  const outerStroke = 9;
  const innerStroke = 9;
  const outerRadius = (size - outerStroke) / 2;
  const innerRadius = outerRadius - outerStroke - 4;
  const outerCirc = 2 * Math.PI * outerRadius;
  const innerCirc = 2 * Math.PI * innerRadius;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {ringComplete && (
        <motion.span
          key={`concentric-halo-${safeOuter}-${safeInner}`}
          aria-hidden="true"
          initial={{ scale: 0.9, opacity: 0.55 }}
          animate={{ scale: 1.18, opacity: 0 }}
          transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0 rounded-full border-2 border-[var(--cp-success)] pointer-events-none"
        />
      )}
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={outerRadius}
          fill="none"
          stroke="var(--cp-surface-alt)"
          strokeWidth={outerStroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={outerRadius}
          fill="none"
          stroke={safeOuter >= 100 ? 'var(--cp-success)' : 'var(--cp-accent)'}
          strokeWidth={outerStroke}
          strokeLinecap="round"
          strokeDasharray={outerCirc}
          initial={{ strokeDashoffset: outerCirc }}
          animate={{ strokeDashoffset: outerCirc - (safeOuter / 100) * outerCirc }}
          transition={{ type: 'spring', stiffness: 110, damping: 20 }}
        />

        <circle
          cx={size / 2}
          cy={size / 2}
          r={innerRadius}
          fill="none"
          stroke="var(--cp-surface-alt)"
          strokeWidth={innerStroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={innerRadius}
          fill="none"
          stroke="var(--cp-success)"
          strokeWidth={innerStroke}
          strokeLinecap="round"
          strokeDasharray={innerCirc}
          initial={{ strokeDashoffset: innerCirc }}
          animate={{ strokeDashoffset: innerCirc - (safeInner / 100) * innerCirc }}
          transition={{ type: 'spring', stiffness: 110, damping: 20, delay: 0.08 }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <motion.span
          key={`${safeOuter}-${safeInner}`}
          initial={ringComplete ? { scale: 0.86 } : false}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          className={`text-xs font-bold tabular-nums ${
            safeOuter >= 100 && safeInner >= 100
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-[var(--cp-text)]'
          }`}
        >
          {safeOuter}%
        </motion.span>
      </div>
    </div>
  );
}

interface BadgeCelebrationPayload {
  id: string;
  title: string;
  subtitle: string;
  tier?: BadgeTier;
  streakDaysBadge?: number;
}

interface StudyMilestonesGridProps {
  milestones: StudyMilestone[];
  streakDays?: number;
  onCelebrateBadge?: (badge: BadgeCelebrationPayload) => void;
}

function getStreakTierGradient(tier: BadgeTier): string {
  switch (tier) {
    case 'platinum':
      return 'linear-gradient(135deg, #6366F1 0%, #0EA5E9 55%, #EC4899 100%)';
    case 'gold':
      return 'linear-gradient(135deg, #F59E0B 0%, #FBBF24 55%, #EA580C 100%)';
    case 'silver':
      return 'linear-gradient(135deg, #0284C7 0%, #38BDF8 55%, #64748B 100%)';
    case 'bronze':
      return 'linear-gradient(135deg, #D97706 0%, #F97316 58%, #B45309 100%)';
    default:
      return 'linear-gradient(135deg, #059669 0%, #10B981 55%, #0EA5E9 100%)';
  }
}

function parseMilestoneProgressPct(progressLabel: string, unlocked: boolean): number {
  if (unlocked) return 100;
  const ratioMatch = progressLabel.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (ratioMatch) {
    const cur = Number(ratioMatch[1]);
    const total = Number(ratioMatch[2]);
    if (Number.isFinite(cur) && Number.isFinite(total) && total > 0) {
      return Math.max(0, Math.min(98, Math.round((cur / total) * 100)));
    }
  }
  const pctMatch = progressLabel.match(/(\d+)%/);
  if (pctMatch) {
    return Math.max(0, Math.min(98, Number(pctMatch[1])));
  }
  return 0;
}

function resolveMilestoneTierFromId(id: string): BadgeTier {
  if (id === 'course_finisher') return 'platinum';
  if (id === 'weekly_ring' || id === 'quiz_master') return 'gold';
  if (id === 'focus_5h') return 'silver';
  return 'bronze';
}

export function StudyMilestonesGrid({
  milestones,
  streakDays = 0,
  onCelebrateBadge,
}: StudyMilestonesGridProps) {
  const unlockedCount = milestones.filter((m) => m.unlocked).length;
  const streakCatalog = getStreakMilestoneCatalog(streakDays);
  const unlockedStreakCount = streakCatalog.filter((b) => b.unlocked).length;
  const nextStreak = getNextStreakMilestone(streakDays);

  return (
    <section className="cp-card rounded-2xl p-4 sm:p-6 space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[var(--cp-text)]">
            Streak Badges &amp; Study Milestones
          </h2>
        </div>
        <span className="text-xs font-medium text-[var(--cp-text-subtle)] tabular-nums">
          {unlockedStreakCount + unlockedCount} of {streakCatalog.length + milestones.length} badges unlocked
        </span>
      </div>

      {/* Interactive Streak Milestone Journey Strip */}
      <div
        data-testid="streak-milestone-track"
        className="p-4 rounded-2xl bg-[var(--cp-surface-alt)]/50 border border-[var(--cp-border-subtle)] space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--cp-text)] inline-flex items-center gap-1.5">
            <span className={streakDays > 0 ? 'cp-streak-flame text-amber-500' : 'text-[var(--cp-text-subtle)]'}>
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span>Streak Milestone Track</span>
          </span>
          <span className="text-[11px] text-[var(--cp-text-muted)] tabular-nums">
            {nextStreak
              ? `Next unlock: ${nextStreak.target.title} (${nextStreak.daysRemaining}d left)`
              : 'All century streak badges unlocked'}
          </span>
        </div>

        <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5 sm:gap-2">
          {streakCatalog.map((badge, idx) => {
            const clickable = badge.unlocked && Boolean(onCelebrateBadge);
            const crestGradient = getStreakTierGradient(badge.tier);
            return (
              <motion.button
                key={badge.id}
                type="button"
                disabled={!clickable}
                data-testid={`streak-badge-${badge.days}`}
                data-unlocked={badge.unlocked ? 'true' : 'false'}
                whileHover={clickable ? { y: -3, scale: 1.06 } : undefined}
                whileTap={clickable ? { scale: 0.94 } : undefined}
                initial={badge.unlocked ? { scale: 0.85, opacity: 0 } : { opacity: 0.72 }}
                animate={{ scale: 1, opacity: badge.unlocked ? 1 : 0.68 }}
                transition={{
                  type: 'spring',
                  stiffness: 440,
                  damping: 22,
                  delay: Math.min(idx * 0.03, 0.2),
                }}
                onClick={() => {
                  if (clickable) {
                    onCelebrateBadge?.({
                      id: badge.id,
                      title: badge.title,
                      subtitle: badge.subtitle,
                      tier: badge.tier,
                      streakDaysBadge: badge.days,
                    });
                  }
                }}
                title={
                  badge.unlocked
                    ? `${badge.title} (${badge.days}d) — click to celebrate`
                    : `${badge.title} — reach a ${badge.days}-day streak`
                }
                aria-label={
                  badge.unlocked
                    ? `${badge.title} unlocked badge, click to celebrate`
                    : `${badge.title} locked, requires ${badge.days} day streak`
                }
                className={`group relative rounded-xl px-1.5 py-2 min-h-[48px] flex flex-col items-center justify-center gap-1 border text-center transition-colors ${
                  badge.unlocked
                    ? 'cp-badge-foil border-transparent text-white shadow-sm cursor-pointer'
                    : badge.isNext
                    ? 'border-dashed border-[var(--cp-accent)]/60 bg-[var(--cp-surface)] text-[var(--cp-text)] cursor-default'
                    : 'border-[var(--cp-border-subtle)] bg-[var(--cp-surface)]/60 text-[var(--cp-text-subtle)] cursor-default'
                }`}
                style={badge.unlocked ? { background: crestGradient } : undefined}
              >
                <span className="text-xs font-mono font-bold leading-none tabular-nums">
                  {badge.days}d
                </span>
                <span className="text-[10px] sm:text-[9px] font-medium leading-none w-full opacity-90 whitespace-nowrap">
                  {badge.unlocked ? (
                    'Earned'
                  ) : badge.isNext ? (
                    'Next'
                  ) : (
                    <>
                      <span className="sm:hidden">Lock</span>
                      <span className="hidden sm:inline">Locked</span>
                    </>
                  )}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* 6 Core Study Milestone Badges */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {milestones.map((m, idx) => {
          const pct = parseMilestoneProgressPct(m.progressLabel, m.unlocked);
          const tier = resolveMilestoneTierFromId(m.id);
          const clickable = m.unlocked && Boolean(onCelebrateBadge);

          return (
            <motion.button
              key={`${m.id}-${m.unlocked ? 'open' : 'locked'}`}
              type="button"
              disabled={!clickable}
              data-testid={`milestone-card-${m.id}`}
              initial={m.unlocked ? { scale: 0.94, opacity: 0.75 } : false}
              animate={{ scale: 1, opacity: 1 }}
              whileHover={m.unlocked ? { y: -3, scale: 1.015 } : { y: -1 }}
              whileTap={clickable ? { scale: 0.98 } : undefined}
              transition={{
                type: 'spring',
                stiffness: 420,
                damping: 25,
                delay: m.unlocked ? Math.min(idx * 0.03, 0.15) : 0,
              }}
              onClick={() => {
                if (clickable) {
                  onCelebrateBadge?.({
                    id: m.id,
                    title: m.title,
                    subtitle: m.description,
                    tier,
                  });
                }
              }}
              className={`group text-left relative overflow-hidden p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                m.unlocked
                  ? 'cp-badge-foil bg-[var(--cp-accent-soft)] border-[var(--cp-accent)]/35 shadow-xs cursor-pointer'
                  : 'bg-[var(--cp-surface-alt)]/55 border-[var(--cp-border-subtle)] cursor-default'
              }`}
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--cp-text)]">{m.title}</p>
                  <p className="text-xs text-[var(--cp-text-muted)] leading-relaxed">
                    {m.description}
                  </p>
                </div>
                {m.unlocked ? (
                  <motion.span
                    initial={{ scale: 0.45, rotate: -25 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                    className="shrink-0 mt-0.5 inline-flex items-center gap-1"
                  >
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  </motion.span>
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[var(--cp-text-subtle)] shrink-0 mt-0.5" aria-hidden="true" />
                )}
              </div>

              <div className="space-y-2 w-full">
                {!m.unlocked && (
                  <div className="h-1 w-full rounded-full bg-[var(--cp-surface)] overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: pct / 100 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full w-full origin-left rounded-full bg-[var(--cp-accent)]"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] font-medium tabular-nums pt-1 border-t border-[var(--cp-border-subtle)]">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      m.unlocked
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-[var(--cp-text-subtle)]'
                    }`}
                  >
                    {m.unlocked ? (
                      <>
                        <span>Unlocked</span>
                        {clickable && (
                          <Sparkles
                            className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity"
                            aria-hidden="true"
                          />
                        )}
                      </>
                    ) : (
                      'In Progress'
                    )}
                  </span>
                  <span className="font-mono text-[var(--cp-text-muted)]">{m.progressLabel}</span>
                </div>
              </div>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}

