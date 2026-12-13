import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Flame, ShieldCheck, Trash2 } from 'lucide-react';
import type { Course, CourseModule, StudyLog } from '../types/course';
import {
  createPreviewCelebrationEvent,
  getNextStreakMilestone,
  type CelebrationEvent,
} from '../utils/celebration';
import {
  computeCourseProgress,
  computeStudyStreak,
  computeWeeklyGoalAndMilestones,
  estimateCompletionDate,
  formatMinutesToDuration,
  getLocalDateIso,
  getWeeklyShieldStatus,
} from '../utils/courseMath';
import { StudyGoalRings, StudyMilestonesGrid } from './StudyGoalRings';

interface TrackerViewProps {
  courses: Course[];
  modulesByCourse: Record<string, CourseModule[]>;
  studyLogs: StudyLog[];
  shieldedDates?: string[];
  dailyGoalMinutes: number;
  onChangeDailyGoal: (minutes: number) => Promise<void>;
  onLogStudySession: (
    courseId: string,
    courseTitle: string,
    minutes: number,
    tasksCompleted: number
  ) => Promise<void>;
  onDeleteLog: (logId: string) => Promise<void>;
  onToggleStreakShield?: (isoDate: string) => void;
  onOpenCourse: (courseId: string) => void;
  onTriggerBadgeCelebration?: (event: CelebrationEvent) => void;
}

export function TrackerView({
  courses,
  modulesByCourse,
  studyLogs,
  shieldedDates = [],
  dailyGoalMinutes,
  onChangeDailyGoal,
  onLogStudySession,
  onDeleteLog,
  onToggleStreakShield,
  onOpenCourse,
  onTriggerBadgeCelebration,
}: TrackerViewProps) {
  const todayIso = getLocalDateIso();
  const streak = computeStudyStreak(studyLogs, todayIso, shieldedDates);
  const shieldStatus = getWeeklyShieldStatus(shieldedDates, todayIso, 2);
  const nextStreakTarget = getNextStreakMilestone(streak.streakDays);
  const { weekly, milestones } = computeWeeklyGoalAndMilestones(
    courses,
    modulesByCourse,
    studyLogs,
    dailyGoalMinutes,
    todayIso
  );

  const chartScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = chartScrollRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, []);

  const [manualCourseId, setManualCourseId] = useState(courses[0]?.id || '');
  const [manualMinutes, setManualMinutes] = useState(45);
  const [logMessage, setLogMessage] = useState('');

  const effectiveManualCourseId = courses.some((c) => c.id === manualCourseId)
    ? manualCourseId
    : courses[0]?.id || '';

  const maxChartMinutes = Math.max(
    dailyGoalMinutes,
    ...streak.dailySeries.map((d) => d.minutes),
    60
  );

  async function handleManualLog(e: React.FormEvent) {
    e.preventDefault();
    const target = courses.find((c) => c.id === effectiveManualCourseId) || courses[0];
    if (!target) return;
    await onLogStudySession(target.id, target.title, manualMinutes, 0);
    setLogMessage(`Logged ${manualMinutes} minutes for ${target.title}.`);
    setTimeout(() => setLogMessage(''), 3000);
  }

  return (
    <div className="max-w-[1200px] mx-auto px-3.5 sm:px-6 py-5 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[var(--cp-border-subtle)]">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--cp-text)]">Study Tracker</h1>
          <p className="text-sm text-[var(--cp-text-muted)]">
            Track weekly study rings, milestones, active streaks, and course completion pace.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="daily-goal-select" className="text-xs font-medium text-[var(--cp-text-muted)]">
            Daily Goal:
          </label>
          <select
            id="daily-goal-select"
            value={dailyGoalMinutes}
            onChange={(e) => void onChangeDailyGoal(Number(e.target.value))}
            className="px-3 py-1.5 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] tabular-nums"
          >
            {[30, 45, 60, 90, 120].map((m) => (
              <option key={m} value={m}>
                {m} min/day
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Weekly Study Goal Rings */}
      <StudyGoalRings weekly={weekly} />

      {/* Unified Minimal Hairline KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--cp-border-subtle)] border border-[var(--cp-border)] rounded-2xl overflow-hidden shadow-xs">
        <div className="bg-[var(--cp-surface)] p-5 sm:px-6 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[var(--cp-text-subtle)]">Current Streak</p>
            {streak.streakDays > 0 && (
              <span className="cp-streak-flame text-amber-500" aria-hidden="true">
                <Flame className="w-3.5 h-3.5" />
              </span>
            )}
          </div>
          <motion.p
            key={streak.streakDays}
            initial={{ scale: 0.94 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 400, damping: 24 }}
            className="text-2xl font-bold text-[var(--cp-text)] tabular-nums"
          >
            {streak.streakDays} {streak.streakDays === 1 ? 'day' : 'days'}
          </motion.p>
          {nextStreakTarget && (
            <p className="text-[11px] text-[var(--cp-text-subtle)] tabular-nums">
              {nextStreakTarget.daysRemaining}d to {nextStreakTarget.target.title}
            </p>
          )}
          {onToggleStreakShield && (
            <div className="pt-1">
              {streak.todayMinutes > 0 ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                  <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Today active · {shieldStatus.remainingThisWeek}/2 rest shields</span>
                </span>
              ) : (
                <button
                  type="button"
                  data-testid="toggle-streak-shield"
                  onClick={() => onToggleStreakShield(todayIso)}
                  disabled={!shieldStatus.isTodayShielded && shieldStatus.remainingThisWeek <= 0}
                  aria-pressed={shieldStatus.isTodayShielded}
                  className={`inline-flex items-center gap-1.5 px-2.5 min-h-[38px] sm:min-h-0 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap tabular-nums ${
                    shieldStatus.isTodayShielded
                      ? 'bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] border-[var(--cp-accent)]'
                      : 'bg-[var(--cp-surface-alt)] text-[var(--cp-text-muted)] border-[var(--cp-border)] hover:text-[var(--cp-text)] disabled:opacity-50'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>
                    {shieldStatus.isTodayShielded
                      ? `Rest Shield Active (${shieldStatus.remainingThisWeek}/2 left)`
                      : `Use Rest Shield (${shieldStatus.remainingThisWeek}/2 left)`}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
        <div className="bg-[var(--cp-surface)] p-5 sm:px-6 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[var(--cp-text-subtle)]">Studied Today</p>
            {streak.todayMinutes >= dailyGoalMinutes && (
              <motion.span
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 460, damping: 20 }}
                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
              >
                Goal hit
              </motion.span>
            )}
          </div>
          <motion.p
            key={streak.todayMinutes}
            initial={{ scale: 0.94 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 400, damping: 24 }}
            className={`text-2xl font-bold tabular-nums ${
              streak.todayMinutes >= dailyGoalMinutes
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-[var(--cp-text)]'
            }`}
          >
            {streak.todayMinutes} min
          </motion.p>
        </div>
        <div className="bg-[var(--cp-surface)] p-5 sm:px-6 space-y-1">
          <p className="text-xs font-medium text-[var(--cp-text-subtle)]">14-Day Total</p>
          <p className="text-2xl font-bold text-[var(--cp-text)] tabular-nums">
            {formatMinutesToDuration(streak.totalMinutesLast14Days)}
          </p>
        </div>
        <div className="bg-[var(--cp-surface)] p-5 sm:px-6 space-y-1">
          <p className="text-xs font-medium text-[var(--cp-text-subtle)]">Sessions Logged</p>
          <p className="text-2xl font-bold text-[var(--cp-text)] tabular-nums">{studyLogs.length}</p>
        </div>
      </section>

      {/* Milestones & Streak Badge Track */}
      <StudyMilestonesGrid
        milestones={milestones}
        streakDays={streak.streakDays}
        onCelebrateBadge={
          onTriggerBadgeCelebration
            ? (badge) =>
                onTriggerBadgeCelebration(
                  createPreviewCelebrationEvent({
                    ...badge,
                    currentStreakDays: streak.streakDays,
                    todayMinutes: streak.todayMinutes,
                    dailyGoalMinutes,
                  })
                )
            : undefined
        }
      />

      <section className="cp-card rounded-2xl p-4 sm:p-6 space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--cp-text)]">14-Day Study Consistency</h2>
            <p className="text-xs text-[var(--cp-text-muted)]">
              Daily goal line set at {dailyGoalMinutes} minutes.
            </p>
          </div>
          <span className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
            Today: {todayIso}
          </span>
        </div>

        <div ref={chartScrollRef} className="overflow-x-auto pb-1 -mx-1 px-1">
          <div className="relative pt-6 min-w-[630px]">
            <div className="grid grid-cols-14 gap-2 items-end h-44 border-b border-[var(--cp-border-subtle)] pb-2">
              {streak.dailySeries.map((entry, idx) => {
                const heightPct = Math.round((entry.minutes / maxChartMinutes) * 100);
                const metGoal = entry.minutes >= dailyGoalMinutes;
                const isShielded = Boolean(entry.shielded);
                return (
                  <div
                    key={entry.date}
                    className="flex flex-col items-center justify-end h-full gap-1.5"
                  >
                    <span className="text-[11px] font-mono text-[var(--cp-text-muted)] tabular-nums">
                      {entry.minutes > 0 ? entry.minutes : isShielded ? 'Rest' : ''}
                    </span>
                    <div className="w-full max-w-[30px] bg-[var(--cp-surface-alt)] rounded-t-md flex-1 flex items-end overflow-hidden">
                      <motion.div
                        title={
                          isShielded
                            ? `${entry.date}: Protected rest day`
                            : `${entry.date}: ${entry.minutes} min`
                        }
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        transition={{
                          duration: 0.25,
                          delay: idx * 0.015,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className={`w-full rounded-t-md origin-bottom ${
                          metGoal ? 'cp-goal-shimmer' : ''
                        }`}
                        style={{
                          height: `${
                            entry.minutes > 0 ? Math.max(6, heightPct) : isShielded ? 22 : 0
                          }%`,
                          backgroundColor: metGoal
                            ? 'var(--cp-success)'
                            : entry.minutes > 0
                            ? 'var(--cp-accent)'
                            : isShielded
                            ? 'rgba(var(--cp-accent-rgb-1), 0.32)'
                            : 'transparent',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-14 gap-2 pt-2">
              {streak.dailySeries.map((entry) => (
                <span
                  key={entry.date}
                  className="text-[11px] text-center text-[var(--cp-text-subtle)] font-mono tabular-nums whitespace-nowrap"
                >
                  {entry.date.slice(5)}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 cp-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--cp-border-subtle)]">
            <h2 className="text-base font-semibold text-[var(--cp-text)]">
              Course Progress Breakdown
            </h2>
          </div>

          {courses.length === 0 ? (
            <p className="p-6 text-sm text-[var(--cp-text-muted)]">No active courses yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--cp-border-subtle)] text-xs font-medium text-[var(--cp-text-subtle)]">
                    <th className="py-3 px-4 sm:px-6 min-w-[190px]">Course</th>
                    <th className="py-3 px-4 text-right">Days</th>
                    <th className="py-3 px-4 text-right">Progress</th>
                    <th className="py-3 px-4 text-right">Quiz Avg</th>
                    <th className="py-3 px-6 text-right">Est. Finish</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--cp-border-subtle)] text-sm">
                  {courses.map((course) => {
                    const mods = modulesByCourse[course.id];
                    const stats = mods
                      ? computeCourseProgress(mods)
                      : {
                          completedDays: course.completedDays,
                          totalDays: course.totalDays,
                          percentComplete: Math.round(
                            (course.completedDays / Math.max(1, course.totalDays)) * 100
                          ),
                          quizAverage: course.quizAverage,
                          quizzesTaken: course.quizzesTaken,
                          completedMinutes: 0,
                          totalMinutes: course.totalDurationMinutes,
                        };
                    const rem = Math.max(0, stats.totalMinutes - stats.completedMinutes);
                    const eta = estimateCompletionDate(rem, course.dailyPaceMinutes, todayIso);

                    return (
                      <tr
                        key={course.id}
                        className="hover:bg-[var(--cp-surface-hover)] transition-colors"
                      >
                        <td className="py-3.5 px-6">
                          <button
                            type="button"
                            onClick={() => onOpenCourse(course.id)}
                            className="font-medium text-[var(--cp-text)] hover:text-[var(--cp-accent-text)] text-left line-clamp-1"
                          >
                            {course.title}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-[var(--cp-text-muted)] whitespace-nowrap">
                          {stats.completedDays}/{stats.totalDays}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-[var(--cp-text)] whitespace-nowrap">
                          {stats.percentComplete}%
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-[var(--cp-text-muted)] whitespace-nowrap">
                          {stats.quizzesTaken > 0 ? `${stats.quizAverage}%` : '—'}
                        </td>
                        <td className="py-3.5 px-6 text-right tabular-nums text-[var(--cp-text-muted)] whitespace-nowrap">
                          {stats.completedDays >= stats.totalDays ? 'Done' : eta}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="lg:col-span-4 space-y-6">
          <form
            onSubmit={(e) => void handleManualLog(e)}
            className="cp-card rounded-2xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-[var(--cp-text)]">Log Study Session</h2>

            <div className="space-y-1.5">
              <label
                htmlFor="log-course-select"
                className="block text-xs font-medium text-[var(--cp-text)]"
              >
                Course
              </label>
              <select
                id="log-course-select"
                value={effectiveManualCourseId}
                onChange={(e) => setManualCourseId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)]"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="log-minutes-input"
                className="block text-xs font-medium text-[var(--cp-text)]"
              >
                Minutes Studied
              </label>
              <input
                id="log-minutes-input"
                type="number"
                min={5}
                max={360}
                value={manualMinutes}
                onChange={(e) =>
                  setManualMinutes(Math.max(5, Math.min(360, Number(e.target.value) || 5)))
                }
                className="w-full px-3 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] tabular-nums"
              />
            </div>

            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              disabled={courses.length === 0}
              className="w-full min-h-[44px] py-2.5 px-4 text-sm font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] disabled:opacity-50 transition-colors"
            >
              Add to Tracker
            </motion.button>

            {logMessage && (
              <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {logMessage}
              </p>
            )}
          </form>

          <div className="cp-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--cp-border-subtle)]">
              <h3 className="text-sm font-semibold text-[var(--cp-text)]">Recent Sessions</h3>
            </div>
            <div className="divide-y divide-[var(--cp-border-subtle)] max-h-64 overflow-y-auto">
              {studyLogs.length === 0 ? (
                <p className="p-5 text-xs text-[var(--cp-text-muted)]">No sessions logged yet.</p>
              ) : (
                studyLogs.slice(0, 8).map((log) => (
                  <div
                    key={log.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--cp-text)] truncate">{log.courseTitle}</p>
                      <p className="text-[var(--cp-text-muted)] tabular-nums">
                        {log.date} · {log.minutesStudied} min
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteLog(log.id)}
                      aria-label={`Delete study log from ${log.date}`}
                      className="p-1.5 text-[var(--cp-text-subtle)] hover:text-red-600 dark:hover:text-red-400 rounded transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
