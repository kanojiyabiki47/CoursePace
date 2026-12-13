import type { StudyMilestone } from './courseMath.ts';

export const STREAK_MILESTONE_DAYS = [1, 3, 5, 7, 14, 21, 30, 50, 75, 100] as const;

export type BadgeTier = 'spark' | 'bronze' | 'silver' | 'gold' | 'platinum';

export interface StreakBadgeMeta {
  id: string;
  days: number;
  title: string;
  subtitle: string;
  tier: BadgeTier;
}

export const STREAK_BADGE_CATALOG: readonly StreakBadgeMeta[] = [
  {
    id: 'streak_badge_1',
    days: 1,
    title: 'First Spark',
    subtitle: 'Day 1 momentum ignited',
    tier: 'spark',
  },
  {
    id: 'streak_badge_3',
    days: 3,
    title: '3-Day Rhythm',
    subtitle: 'Three consecutive days of study',
    tier: 'bronze',
  },
  {
    id: 'streak_badge_5',
    days: 5,
    title: '5-Day Momentum',
    subtitle: 'Full five-day focus cadence',
    tier: 'bronze',
  },
  {
    id: 'streak_badge_7',
    days: 7,
    title: '7-Day Week Streak',
    subtitle: 'An entire unbroken week of learning',
    tier: 'silver',
  },
  {
    id: 'streak_badge_14',
    days: 14,
    title: 'Fortnight Focus',
    subtitle: 'Two consecutive weeks locked in',
    tier: 'silver',
  },
  {
    id: 'streak_badge_21',
    days: 21,
    title: 'Habit Forged',
    subtitle: 'Three weeks of consistent mastery',
    tier: 'gold',
  },
  {
    id: 'streak_badge_30',
    days: 30,
    title: '30-Day Mastery',
    subtitle: 'A full month without breaking chain',
    tier: 'gold',
  },
  {
    id: 'streak_badge_50',
    days: 50,
    title: '50-Day Scholar',
    subtitle: 'Half-century study dedication',
    tier: 'platinum',
  },
  {
    id: 'streak_badge_75',
    days: 75,
    title: '75-Day Vanguard',
    subtitle: 'Elite long-horizon discipline',
    tier: 'platinum',
  },
  {
    id: 'streak_badge_100',
    days: 100,
    title: '100-Day Legend',
    subtitle: 'Century milestone unlocked',
    tier: 'platinum',
  },
];

export interface StreakCatalogItem extends StreakBadgeMeta {
  unlocked: boolean;
  isNext: boolean;
}

export function getStreakMilestoneBadge(streakDays: number): StreakBadgeMeta | null {
  return STREAK_BADGE_CATALOG.find((b) => b.days === streakDays) || null;
}

export function getNextStreakMilestone(streakDays: number): {
  target: StreakBadgeMeta;
  daysRemaining: number;
} | null {
  const next = STREAK_BADGE_CATALOG.find((b) => b.days > Math.max(0, streakDays));
  if (!next) return null;
  return {
    target: next,
    daysRemaining: Math.max(1, next.days - Math.max(0, streakDays)),
  };
}

export function getStreakMilestoneCatalog(streakDays: number): StreakCatalogItem[] {
  const safeDays = Math.max(0, Math.round(streakDays));
  const nextTarget = STREAK_BADGE_CATALOG.find((b) => b.days > safeDays)?.days ?? -1;
  return STREAK_BADGE_CATALOG.map((item) => ({
    ...item,
    unlocked: safeDays >= item.days,
    isNext: item.days === nextTarget,
  }));
}

export type CelebrationKind = 'streak_milestone' | 'daily_goal' | 'study_milestone';

export interface CelebrationBadge {
  id: string;
  title: string;
  tier: BadgeTier;
  streakDays?: number;
  kind: 'streak' | 'milestone' | 'goal';
}

export interface AchievementSnapshot {
  todayMinutes: number;
  dailyGoalMinutes: number;
  streakDays: number;
  unlockedMilestoneIds: string[];
  milestoneTitlesById: Record<string, string>;
}

export interface CelebrationEvent {
  id: string;
  kind: CelebrationKind;
  title: string;
  subtitle: string;
  metricLabel: string;
  unlockedMilestones: string[];
  badges: CelebrationBadge[];
  streakDays: number;
  intensity: 'standard' | 'grand';
}

export function buildAchievementSnapshot(
  todayMinutes: number,
  dailyGoalMinutes: number,
  streakDays: number,
  milestones: StudyMilestone[]
): AchievementSnapshot {
  const unlockedMilestoneIds: string[] = [];
  const milestoneTitlesById: Record<string, string> = {};
  for (const m of milestones) {
    milestoneTitlesById[m.id] = m.title;
    if (m.unlocked) {
      unlockedMilestoneIds.push(m.id);
    }
  }
  return {
    todayMinutes: Math.max(0, Math.round(todayMinutes)),
    dailyGoalMinutes: Math.max(15, Math.round(dailyGoalMinutes)),
    streakDays: Math.max(0, Math.round(streakDays)),
    unlockedMilestoneIds,
    milestoneTitlesById,
  };
}

export function isStreakMilestoneDay(streakDays: number): boolean {
  return (STREAK_MILESTONE_DAYS as readonly number[]).includes(streakDays);
}

function resolveMilestoneTier(milestoneId: string): BadgeTier {
  if (milestoneId === 'course_finisher') return 'platinum';
  if (milestoneId === 'weekly_ring' || milestoneId === 'quiz_master') return 'gold';
  if (milestoneId === 'focus_5h') return 'silver';
  return 'bronze';
}

export function detectAchievementEvents(
  prev: AchievementSnapshot,
  next: AchievementSnapshot,
  eventId = `cel_${Date.now()}`
): CelebrationEvent | null {
  const prevUnlockedSet = new Set(prev.unlockedMilestoneIds);
  const newlyUnlockedIds = next.unlockedMilestoneIds.filter((id) => !prevUnlockedSet.has(id));
  const newlyUnlockedTitles = newlyUnlockedIds.map((id) => next.milestoneTitlesById[id] || id);

  const hitDailyGoal =
    prev.todayMinutes < prev.dailyGoalMinutes &&
    next.todayMinutes >= next.dailyGoalMinutes &&
    next.todayMinutes > 0;

  const hitStreakMilestone =
    next.streakDays > prev.streakDays && isStreakMilestoneDay(next.streakDays);

  if (!hitStreakMilestone && !hitDailyGoal && newlyUnlockedTitles.length === 0) {
    return null;
  }

  const metricLabel = `${next.todayMinutes}/${next.dailyGoalMinutes}m today · ${next.streakDays}d streak`;
  const badges: CelebrationBadge[] = [];

  if (hitStreakMilestone) {
    const streakMeta = getStreakMilestoneBadge(next.streakDays);
    badges.push({
      id: streakMeta?.id || `streak_${next.streakDays}`,
      title: streakMeta?.title || `${next.streakDays}-Day Streak`,
      tier: streakMeta?.tier || 'gold',
      streakDays: next.streakDays,
      kind: 'streak',
    });
  }

  for (const id of newlyUnlockedIds) {
    badges.push({
      id,
      title: next.milestoneTitlesById[id] || id,
      tier: resolveMilestoneTier(id),
      kind: 'milestone',
    });
  }

  if (hitDailyGoal) {
    badges.push({
      id: 'daily_goal_complete',
      title: 'Daily Goal Met',
      tier: 'spark',
      kind: 'goal',
    });
  }

  if (hitStreakMilestone) {
    const streakMeta = getStreakMilestoneBadge(next.streakDays);
    const milestoneSuffix =
      newlyUnlockedTitles.length > 0 ? ` Unlocked: ${newlyUnlockedTitles.join(', ')}.` : '';
    return {
      id: eventId,
      kind: 'streak_milestone',
      title: hitDailyGoal
        ? `${next.streakDays}-Day Streak & Daily Goal Hit!`
        : `${next.streakDays}-Day Streak Milestone!`,
      subtitle: streakMeta
        ? `${streakMeta.title} badge unlocked — ${streakMeta.subtitle.toLowerCase()}.${milestoneSuffix}`
        : `Consistency builds real mastery — ${next.streakDays} straight days active.${milestoneSuffix}`,
      metricLabel,
      unlockedMilestones: newlyUnlockedTitles,
      badges,
      streakDays: next.streakDays,
      intensity: 'grand',
    };
  }

  if (hitDailyGoal) {
    const milestoneSuffix =
      newlyUnlockedTitles.length > 0
        ? ` Also unlocked: ${newlyUnlockedTitles.join(', ')}.`
        : '';
    return {
      id: eventId,
      kind: 'daily_goal',
      title: 'Daily Study Goal Complete!',
      subtitle: `You logged ${next.todayMinutes} minutes today and cleared your ${next.dailyGoalMinutes}m target.${milestoneSuffix}`,
      metricLabel,
      unlockedMilestones: newlyUnlockedTitles,
      badges,
      streakDays: next.streakDays,
      intensity: newlyUnlockedTitles.length > 0 ? 'grand' : 'standard',
    };
  }

  return {
    id: eventId,
    kind: 'study_milestone',
    title:
      newlyUnlockedTitles.length === 1
        ? `Milestone Unlocked: ${newlyUnlockedTitles[0]}`
        : `${newlyUnlockedTitles.length} Study Milestones Unlocked!`,
    subtitle: `New achievement${newlyUnlockedTitles.length === 1 ? '' : 's'} earned: ${newlyUnlockedTitles.join(', ')}.`,
    metricLabel,
    unlockedMilestones: newlyUnlockedTitles,
    badges,
    streakDays: next.streakDays,
    intensity: newlyUnlockedTitles.length > 1 ? 'grand' : 'standard',
  };
}

export function createPreviewCelebrationEvent(params: {
  id: string;
  title: string;
  subtitle: string;
  tier?: BadgeTier;
  streakDaysBadge?: number;
  currentStreakDays: number;
  todayMinutes: number;
  dailyGoalMinutes: number;
}): CelebrationEvent {
  const isStreak = typeof params.streakDaysBadge === 'number' && params.streakDaysBadge > 0;
  const tier = params.tier || (isStreak ? 'gold' : 'silver');
  return {
    id: `preview_${params.id}_${Date.now()}`,
    kind: isStreak ? 'streak_milestone' : 'study_milestone',
    title: isStreak
      ? `${params.title} Badge Unlocked!`
      : `Badge Spotlight: ${params.title}`,
    subtitle: params.subtitle,
    metricLabel: `${params.todayMinutes}/${params.dailyGoalMinutes}m today · ${params.currentStreakDays}d streak`,
    unlockedMilestones: [params.title],
    badges: [
      {
        id: params.id,
        title: params.title,
        tier,
        streakDays: params.streakDaysBadge,
        kind: isStreak ? 'streak' : 'milestone',
      },
    ],
    streakDays: params.streakDaysBadge || params.currentStreakDays,
    intensity: 'grand',
  };
}

export interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  shape: 'ribbon' | 'circle' | 'spark';
  rotation: number;
  rotationSpeed: number;
  tiltAngle: number;
  tiltSpeed: number;
  opacity: number;
  drag: number;
  gravity: number;
}

export const DEFAULT_CELEBRATION_COLORS = [
  '#2563EB',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
];

export function createConfettiBurst(
  viewportWidth: number,
  viewportHeight: number,
  intensity: 'standard' | 'grand',
  palette: string[] = DEFAULT_CELEBRATION_COLORS
): ConfettiParticle[] {
  const safeW = Math.max(320, viewportWidth);
  const safeH = Math.max(400, viewportHeight);
  const colors = palette.length > 0 ? palette : DEFAULT_CELEBRATION_COLORS;
  const count = intensity === 'grand' ? 92 : 54;
  const shapes: ConfettiParticle['shape'][] = ['ribbon', 'circle', 'spark'];
  const particles: ConfettiParticle[] = [];

  for (let i = 0; i < count; i++) {
    // Dual side-cannon origins + subtle top-center cascade for natural celebratory spread
    const lane = i % 3;
    const originX =
      lane === 0
        ? safeW * (0.28 + Math.random() * 0.14)
        : lane === 1
        ? safeW * (0.58 + Math.random() * 0.14)
        : safeW * (0.4 + Math.random() * 0.2);
    const originY = lane === 2 ? safeH * 0.14 : safeH * 0.28;

    const spreadAngle =
      lane === 0
        ? -Math.PI * (0.25 + Math.random() * 0.35)
        : lane === 1
        ? -Math.PI * (0.4 + Math.random() * 0.35)
        : -Math.PI * (0.18 + Math.random() * 0.64);
    const speed = (intensity === 'grand' ? 6.5 : 5.2) + Math.random() * 6.5;

    particles.push({
      x: originX,
      y: originY,
      vx: Math.cos(spreadAngle) * speed,
      vy: Math.sin(spreadAngle) * speed - 1.5,
      size: 6 + Math.random() * 5,
      color: colors[i % colors.length],
      shape: shapes[i % shapes.length],
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.18,
      tiltAngle: Math.random() * Math.PI,
      tiltSpeed: 0.06 + Math.random() * 0.08,
      opacity: 1,
      drag: 0.982,
      gravity: 0.22 + Math.random() * 0.09,
    });
  }

  return particles;
}
