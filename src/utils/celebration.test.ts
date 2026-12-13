import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAchievementSnapshot,
  createConfettiBurst,
  createPreviewCelebrationEvent,
  detectAchievementEvents,
  getNextStreakMilestone,
  getStreakMilestoneBadge,
  getStreakMilestoneCatalog,
  isStreakMilestoneDay,
} from './celebration';
import type { StudyMilestone } from './courseMath';

function makeMilestones(unlockedIds: string[]): StudyMilestone[] {
  const defs = [
    { id: 'first_day', title: 'First Slice Complete' },
    { id: 'streak_3', title: '3-Day Rhythm' },
    { id: 'focus_5h', title: '5 Hours Focused' },
    { id: 'quiz_master', title: 'Quiz Mastery' },
    { id: 'weekly_ring', title: 'Weekly Goal Ring' },
    { id: 'course_finisher', title: 'Course Finisher' },
  ];
  return defs.map((d) => ({
    ...d,
    description: d.title,
    unlocked: unlockedIds.includes(d.id),
    progressLabel: unlockedIds.includes(d.id) ? 'Unlocked' : 'In Progress',
  }));
}

test('detectAchievementEvents returns null when no goal or milestone threshold is crossed', () => {
  const prev = buildAchievementSnapshot(20, 60, 2, makeMilestones(['first_day']));
  const next = buildAchievementSnapshot(45, 60, 2, makeMilestones(['first_day']));
  assert.equal(detectAchievementEvents(prev, next, 'ev1'), null);

  const alreadyMetPrev = buildAchievementSnapshot(70, 60, 3, makeMilestones(['first_day', 'streak_3']));
  const alreadyMetNext = buildAchievementSnapshot(95, 60, 3, makeMilestones(['first_day', 'streak_3']));
  assert.equal(detectAchievementEvents(alreadyMetPrev, alreadyMetNext, 'ev2'), null);
});

test('detectAchievementEvents celebrates crossing daily study goal threshold', () => {
  const prev = buildAchievementSnapshot(35, 60, 4, makeMilestones(['first_day', 'streak_3']));
  const next = buildAchievementSnapshot(65, 60, 4, makeMilestones(['first_day', 'streak_3']));

  const event = detectAchievementEvents(prev, next, 'ev_daily');
  assert.ok(event);
  assert.equal(event.kind, 'daily_goal');
  assert.equal(event.intensity, 'standard');
  assert.match(event.title, /Daily Study Goal Complete/);
  assert.match(event.subtitle, /65 minutes/);
  assert.equal(event.badges.some((b) => b.kind === 'goal'), true);
});

test('detectAchievementEvents elevates to grand celebration on streak milestones and newly unlocked badges', () => {
  const prev = buildAchievementSnapshot(35, 60, 4, makeMilestones(['first_day', 'streak_3']));
  const next = buildAchievementSnapshot(
    65,
    60,
    5,
    makeMilestones(['first_day', 'streak_3', 'focus_5h', 'weekly_ring'])
  );

  assert.equal(isStreakMilestoneDay(5), true);
  assert.equal(isStreakMilestoneDay(4), false);

  const event = detectAchievementEvents(prev, next, 'ev_streak');
  assert.ok(event);
  assert.equal(event.kind, 'streak_milestone');
  assert.equal(event.intensity, 'grand');
  assert.equal(event.streakDays, 5);
  assert.match(event.title, /5-Day Streak & Daily Goal Hit/);
  assert.deepEqual(event.unlockedMilestones, ['5 Hours Focused', 'Weekly Goal Ring']);
  assert.equal(event.badges.some((b) => b.kind === 'streak' && b.streakDays === 5), true);
  assert.equal(event.badges.some((b) => b.id === 'focus_5h'), true);
});

test('detectAchievementEvents celebrates study milestone unlock even without goal crossing', () => {
  const prev = buildAchievementSnapshot(70, 60, 4, makeMilestones(['first_day', 'streak_3']));
  const next = buildAchievementSnapshot(
    70,
    60,
    4,
    makeMilestones(['first_day', 'streak_3', 'quiz_master'])
  );

  const event = detectAchievementEvents(prev, next, 'ev_quiz');
  assert.ok(event);
  assert.equal(event.kind, 'study_milestone');
  assert.match(event.title, /Quiz Mastery/);
  assert.equal(event.badges[0]?.tier, 'gold');
});

test('streak badge catalog and next milestone calculations resolve accurately', () => {
  const badge7 = getStreakMilestoneBadge(7);
  assert.ok(badge7);
  assert.equal(badge7.title, '7-Day Week Streak');
  assert.equal(badge7.tier, 'silver');

  const nextAfter4 = getNextStreakMilestone(4);
  assert.ok(nextAfter4);
  assert.equal(nextAfter4.target.days, 5);
  assert.equal(nextAfter4.daysRemaining, 1);

  assert.equal(getNextStreakMilestone(100), null);

  const catalog = getStreakMilestoneCatalog(4);
  assert.equal(catalog.filter((c) => c.unlocked).map((c) => c.days).join(','), '1,3');
  assert.equal(catalog.find((c) => c.isNext)?.days, 5);

  const preview = createPreviewCelebrationEvent({
    id: 'streak_badge_3',
    title: '3-Day Rhythm',
    subtitle: 'Three consecutive days of study',
    tier: 'bronze',
    streakDaysBadge: 3,
    currentStreakDays: 4,
    todayMinutes: 35,
    dailyGoalMinutes: 60,
  });
  assert.equal(preview.kind, 'streak_milestone');
  assert.equal(preview.intensity, 'grand');
  assert.equal(preview.badges[0]?.streakDays, 3);
});

test('createConfettiBurst generates bounded finite particles for standard and grand bursts', () => {
  const standard = createConfettiBurst(1440, 900, 'standard');
  const grand = createConfettiBurst(1440, 900, 'grand');

  assert.equal(standard.length, 54);
  assert.equal(grand.length, 92);
  for (const p of grand) {
    assert.ok(Number.isFinite(p.x) && p.x >= 0 && p.x <= 1440);
    assert.ok(Number.isFinite(p.y) && p.y >= 0 && p.y <= 900);
    assert.ok(Number.isFinite(p.vx) && Number.isFinite(p.vy));
    assert.ok(p.size >= 6 && p.size <= 11);
    assert.ok(p.color.startsWith('#'));
  }
});
