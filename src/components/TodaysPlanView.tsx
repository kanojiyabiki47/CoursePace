import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Headphones,
  Pause,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import type { Course, CourseModule, StudyLog } from '../types/course';
import {
  buildDailyWarmupQueue,
  computeWeeklyGoalAndMilestones,
  formatMinutesToDuration,
  formatSecondsToTimestamp,
  getLocalDateIso,
} from '../utils/courseMath';
import {
  FocusSoundscapeEngine,
  SOUNDSCAPE_PRESETS,
  type SoundscapePresetId,
} from '../utils/soundscape';
import { SmoothSlider } from './SmoothSlider';
import { SingleStudyRing } from './StudyGoalRings';

const WARMUP_STORAGE_KEY = 'coursepace_daily_warmup_v1';

interface StoredWarmupProgress {
  date: string;
  masteredIds: string[];
  reviewIds: string[];
}

function loadWarmupProgress(todayIso: string): StoredWarmupProgress {
  try {
    const raw = localStorage.getItem(WARMUP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredWarmupProgress;
      if (parsed.date === todayIso) {
        return {
          date: todayIso,
          masteredIds: Array.isArray(parsed.masteredIds) ? parsed.masteredIds : [],
          reviewIds: Array.isArray(parsed.reviewIds) ? parsed.reviewIds : [],
        };
      }
    }
  } catch {
    // ignore storage read error
  }
  return { date: todayIso, masteredIds: [], reviewIds: [] };
}

interface TodaysPlanViewProps {
  courses: Course[];
  modulesByCourse: Record<string, CourseModule[]>;
  studyLogs: StudyLog[];
  dailyGoalMinutes: number;
  todayMinutes: number;
  streakDays: number;
  onOpenCourse: (courseId: string) => void;
  onLogStudySession: (
    courseId: string,
    courseTitle: string,
    minutes: number,
    tasksCompleted: number
  ) => Promise<void>;
}

export function TodaysPlanView({
  courses,
  modulesByCourse,
  studyLogs,
  dailyGoalMinutes,
  todayMinutes,
  streakDays,
  onOpenCourse,
  onLogStudySession,
}: TodaysPlanViewProps) {
  const [presetMinutes, setPresetMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id || '');
  const [loggedFeedback, setLoggedFeedback] = useState('');
  const [soundPreset, setSoundPreset] = useState<SoundscapePresetId>('off');
  const soundEngineRef = useRef<FocusSoundscapeEngine | null>(null);

  const todayIso = getLocalDateIso();
  const [warmupProgress, setWarmupProgress] = useState<StoredWarmupProgress>(() =>
    loadWarmupProgress(todayIso)
  );
  const [warmupIndex, setWarmupIndex] = useState(0);
  const [warmupRevealed, setWarmupRevealed] = useState(false);

  useEffect(() => {
    const engine = new FocusSoundscapeEngine();
    soundEngineRef.current = engine;
    return () => {
      engine.dispose();
      soundEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(WARMUP_STORAGE_KEY, JSON.stringify(warmupProgress));
    } catch {
      // ignore storage quota errors
    }
  }, [warmupProgress]);

  const effectiveSelectedCourseId = courses.some((c) => c.id === selectedCourseId)
    ? selectedCourseId
    : courses[0]?.id || '';

  useEffect(() => {
    if (!isRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          soundEngineRef.current?.playSprintChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [isRunning]);

  const goalPct = Math.min(100, Math.round((todayMinutes / Math.max(15, dailyGoalMinutes)) * 100));
  const warmupQueue = buildDailyWarmupQueue(courses, modulesByCourse, 5);
  const remainingWarmup = warmupQueue.filter(
    (item) => !warmupProgress.masteredIds.includes(item.id)
  );
  const activeWarmupItem =
    remainingWarmup.length > 0
      ? remainingWarmup[warmupIndex % remainingWarmup.length]
      : null;

  function handleRateWarmup(itemId: string, mastered: boolean) {
    setWarmupRevealed(false);
    setWarmupProgress((prev) => {
      const nextMastered = mastered
        ? Array.from(new Set([...prev.masteredIds, itemId]))
        : prev.masteredIds;
      const nextReview = !mastered
        ? Array.from(new Set([...prev.reviewIds, itemId]))
        : prev.reviewIds.filter((id) => id !== itemId);
      return {
        date: todayIso,
        masteredIds: nextMastered,
        reviewIds: nextReview,
      };
    });
    if (!mastered && remainingWarmup.length > 1) {
      setWarmupIndex((i) => i + 1);
    } else {
      setWarmupIndex(0);
    }
  }

  function handleResetWarmup() {
    setWarmupRevealed(false);
    setWarmupIndex(0);
    setWarmupProgress({ date: todayIso, masteredIds: [], reviewIds: [] });
  }

  const { weekly } = computeWeeklyGoalAndMilestones(
    courses,
    modulesByCourse,
    studyLogs,
    dailyGoalMinutes,
    todayIso
  );

  const upcomingLessons = courses
    .map((course) => {
      const mods = modulesByCourse[course.id] || [];
      const nextMod = mods.find((m) => !m.completed) || mods[0];
      return { course, nextMod };
    })
    .filter((entry) => entry.nextMod !== undefined);

  function selectTimerPreset(mins: number) {
    setIsRunning(false);
    const clamped = Math.max(15, Math.min(120, Math.round(mins)));
    setPresetMinutes(clamped);
    setSecondsLeft(clamped * 60);
  }

  async function handleLogTimerSession() {
    const targetCourse = courses.find((c) => c.id === effectiveSelectedCourseId) || courses[0];
    if (!targetCourse) return;
    const elapsedSeconds = presetMinutes * 60 - secondsLeft;
    const minsToLog = elapsedSeconds >= 60 ? Math.round(elapsedSeconds / 60) : presetMinutes;
    await onLogStudySession(targetCourse.id, targetCourse.title, minsToLog, 0);
    setLoggedFeedback(`Logged ${minsToLog} minutes for ${targetCourse.title}.`);
    setIsRunning(false);
    setSecondsLeft(presetMinutes * 60);
    setTimeout(() => setLoggedFeedback(''), 3500);
  }

  const totalTimerSeconds = Math.max(1, presetMinutes * 60);
  const timerProgressPct = Math.round(((totalTimerSeconds - secondsLeft) / totalTimerSeconds) * 100);
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const ringSize = 168;
  const ringStroke = 8;
  const ringRadius = (ringSize - ringStroke) / 2;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (timerProgressPct / 100) * ringCircumference;

  return (
    <div className="max-w-[1200px] mx-auto px-3.5 sm:px-6 py-5 sm:py-10 space-y-6 sm:space-y-8">
      {/* Redesigned Unified Top Command Strip */}
      <section className="cp-card rounded-[24px] p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-center">
        <div className="lg:col-span-5 space-y-1.5">
          <div className="flex items-center gap-2.5 text-xs font-medium text-[var(--cp-accent-text)] tabular-nums">
            <span>{todayIso}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{streakDays}d streak</span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--cp-text)]">
            Today&apos;s Study Planner
          </h1>
          <p className="text-sm text-[var(--cp-text-muted)]">
            Warm up yesterday&apos;s concepts, clear today&apos;s slices, and log focused sprints.
          </p>
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div className="p-4 rounded-2xl bg-[var(--cp-surface-alt)]/65 border border-[var(--cp-border-subtle)] space-y-2">
            <div className="flex items-center justify-between text-xs tabular-nums gap-2">
              <span className="font-semibold text-[var(--cp-text)] inline-flex items-center gap-1.5">
                <span>Daily Study Target</span>
                {goalPct >= 100 && (
                  <motion.span
                    initial={{ scale: 0.65, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 20 }}
                    className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Goal hit</span>
                  </motion.span>
                )}
              </span>
              <span className="font-mono text-[var(--cp-text-muted)]">
                {todayMinutes}/{dailyGoalMinutes}m ({goalPct}%)
              </span>
            </div>
            <div className="w-full h-2 bg-[var(--cp-surface)] rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  goalPct >= 100 ? 'cp-goal-shimmer' : ''
                }`}
                style={{
                  width: `${goalPct}%`,
                  backgroundColor: goalPct >= 100 ? 'var(--cp-success)' : 'var(--cp-accent)',
                }}
              />
            </div>
            <p className="text-[11px] text-[var(--cp-text-subtle)] tabular-nums">
              {upcomingLessons.length} lesson{upcomingLessons.length === 1 ? '' : 's'} queued ·{' '}
              {remainingWarmup.length} recall prompt{remainingWarmup.length === 1 ? '' : 's'} left
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[var(--cp-surface-alt)]/65 border border-[var(--cp-border-subtle)]">
            <SingleStudyRing
              percent={weekly.weeklyPercent}
              color="var(--cp-accent)"
              label="This Week's Ring"
              valueText={`${formatMinutesToDuration(weekly.weeklyMinutes)} logged`}
              subText={`${weekly.activeDaysThisWeek}/${weekly.activeDaysTarget} active days`}
              size={64}
            />
          </div>
        </div>
      </section>

      {/* Mobile Quick Jump Strip (Queue <-> Focus Timer) */}
      <div className="lg:hidden grid grid-cols-2 gap-2" aria-label="Planner quick jump">
        <a
          href="#todays-lesson-queue"
          className="min-h-[44px] px-3 py-2 rounded-xl bg-[var(--cp-surface)] border border-[var(--cp-border)] text-xs font-semibold text-[var(--cp-text)] flex items-center justify-between gap-2 shadow-2xs"
        >
          <span className="truncate">Queue ({upcomingLessons.length})</span>
          <ArrowRight className="w-3.5 h-3.5 text-[var(--cp-accent-text)] shrink-0" aria-hidden="true" />
        </a>
        <a
          href="#focus-timer-panel"
          className="min-h-[44px] px-3 py-2 rounded-xl bg-[var(--cp-accent-soft)] border border-[var(--cp-accent)]/30 text-xs font-semibold text-[var(--cp-accent-text)] flex items-center justify-between gap-2 shadow-2xs"
        >
          <span className="truncate font-mono tabular-nums">
            Timer · {mm}:{ss}
          </span>
          <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </a>
      </div>

      {/* Main 2-Zone Planner Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Step 1 Warmup + Step 2 Today's Study Queue */}
        <section id="todays-lesson-queue" className="lg:col-span-7 space-y-6 scroll-mt-4">
          {warmupQueue.length > 0 && (
            <div className="cp-card rounded-[24px] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Repeat className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-[var(--cp-text)]">
                      01. Daily Warmup · Spaced Recall
                    </h2>
                  </div>
                  <p className="text-xs text-[var(--cp-text-muted)]">
                    Refresh earlier ideas in 60 seconds before watching today&apos;s slice.
                  </p>
                </div>

                <span className="text-xs font-semibold text-[var(--cp-text-muted)] tabular-nums">
                  {warmupQueue.length - remainingWarmup.length}/{warmupQueue.length} mastered
                </span>
              </div>

              {activeWarmupItem ? (
                <div className="bg-[var(--cp-surface-alt)]/70 border border-[var(--cp-border-subtle)] rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--cp-text-subtle)]">
                    <span className="font-medium text-[var(--cp-accent-text)]">
                      {activeWarmupItem.reason}
                    </span>
                    <span className="truncate max-w-[240px]">{activeWarmupItem.courseTitle}</span>
                  </div>

                  <p className="text-sm sm:text-base font-semibold text-[var(--cp-text)] leading-snug">
                    {activeWarmupItem.prompt}
                  </p>

                  {warmupRevealed ? (
                    <motion.div
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="space-y-3 pt-2 border-t border-[var(--cp-border-subtle)]"
                    >
                      <p className="text-sm text-[var(--cp-text-muted)] leading-relaxed">
                        {activeWarmupItem.answer}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            onClick={() => handleRateWarmup(activeWarmupItem.id, true)}
                            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Got It</span>
                          </motion.button>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            onClick={() => handleRateWarmup(activeWarmupItem.id, false)}
                            className="px-3.5 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] hover:bg-[var(--cp-surface-hover)] rounded-xl transition-colors whitespace-nowrap"
                          >
                            Review Later
                          </motion.button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenCourse(activeWarmupItem.courseId)}
                          className="text-xs font-medium text-[var(--cp-accent-text)] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>Open Day {activeWarmupItem.dayNumber}</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </motion.div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => setWarmupRevealed(true)}
                        className="px-4 min-h-[42px] sm:min-h-0 py-2 text-xs font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] hover:bg-[var(--cp-accent-hover)] rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reveal Answer</span>
                      </motion.button>

                      <span className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
                        Card {(warmupIndex % remainingWarmup.length) + 1} of {remainingWarmup.length}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                  className="bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-800 dark:text-emerald-200">
                    <motion.span
                      initial={{ scale: 0.5, rotate: -20 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </motion.span>
                    <span>Daily warmup complete — all recall prompts mastered.</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetWarmup}
                    className="px-3 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl hover:bg-[var(--cp-surface-hover)] transition-colors whitespace-nowrap"
                  >
                    Review Again
                  </button>
                </motion.div>
              )}
            </div>
          )}

          {/* Step 2: Lesson Agenda */}
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-[var(--cp-text)]">
              02. Next Lessons Up Today
            </h2>

            {upcomingLessons.length === 0 ? (
              <div className="cp-card rounded-[24px] p-8 text-center text-sm text-[var(--cp-text-muted)]">
                Add a YouTube course to populate your daily study queue.
              </div>
            ) : (
              <div className="space-y-4">
                {upcomingLessons.map(({ course, nextMod }, idx) => {
                  if (!nextMod) return null;
                  const doneTasks = nextMod.tasks.filter((t) => t.done).length;
                  const taskPct =
                    nextMod.tasks.length > 0
                      ? Math.round((doneTasks / nextMod.tasks.length) * 100)
                      : 0;
                  return (
                    <motion.article
                      key={course.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.2,
                        delay: Math.min(idx * 0.04, 0.16),
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="cp-card rounded-[24px] p-5 space-y-4 transition-colors hover:border-[var(--cp-text-subtle)]/30"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <p className="text-xs font-medium text-[var(--cp-accent-text)] tabular-nums">
                            {course.category} · Day {nextMod.dayNumber} of {course.totalDays}
                          </p>
                          <h3 className="text-base font-semibold text-[var(--cp-text)]">
                            {nextMod.title}
                          </h3>
                          <p className="text-xs text-[var(--cp-text-muted)] truncate">
                            {course.title}
                          </p>
                        </div>

                        <span className="text-xs font-mono text-[var(--cp-text)] bg-[var(--cp-surface-alt)] px-2.5 py-1 rounded-lg tabular-nums whitespace-nowrap shrink-0">
                          {formatSecondsToTimestamp(nextMod.startSeconds)}–
                          {formatSecondsToTimestamp(nextMod.endSeconds)}
                        </span>
                      </div>

                      <p className="text-sm text-[var(--cp-text-muted)] leading-relaxed">
                        {nextMod.summary}
                      </p>

                      <div className="w-full h-1.5 bg-[var(--cp-surface-alt)] rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${taskPct}%`, backgroundColor: 'var(--cp-accent)' }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-3 text-xs text-[var(--cp-text-muted)] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{nextMod.durationMinutes} min</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {doneTasks}/{nextMod.tasks.length} tasks done
                            </span>
                          </span>
                        </div>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => onOpenCourse(course.id)}
                          className="px-4 min-h-[44px] sm:min-h-0 py-2 text-sm font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <span>Start Lesson</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </motion.button>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right 5 Cols: Circular Focus Session Timer (15m - 120m with 3 quick options) */}
        <aside id="focus-timer-panel" className="lg:col-span-5 lg:sticky lg:top-24 scroll-mt-4">
          <div className="cp-card rounded-[24px] p-5 sm:p-6 space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-[var(--cp-text)]">Focus Session Timer</h2>
                <p className="text-xs text-[var(--cp-text-muted)]">
                  Dial any study block from 15 to 120 minutes, then credit it to your streak.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[var(--cp-accent-text)] whitespace-nowrap shrink-0">
                {presetMinutes <= 25
                  ? 'Quick Sprint'
                  : presetMinutes <= 60
                  ? 'Study Block'
                  : 'Deep Immersion'}
              </span>
            </div>

            {/* Circular Countdown Clock */}
            <div className="flex justify-center py-2">
              <div className="relative" style={{ width: ringSize, height: ringSize }}>
                <svg width={ringSize} height={ringSize} className="-rotate-90" aria-hidden="true">
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={ringRadius}
                    fill="none"
                    stroke="var(--cp-surface-alt)"
                    strokeWidth={ringStroke}
                  />
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={ringRadius}
                    fill="none"
                    stroke="var(--cp-accent)"
                    strokeWidth={ringStroke}
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <p
                    data-testid="focus-timer-display"
                    className={`text-4xl font-bold font-mono tabular-nums tracking-tight transition-colors ${
                      isRunning ? 'text-[var(--cp-accent-text)]' : 'text-[var(--cp-text)]'
                    }`}
                  >
                    {mm}:{ss}
                  </p>
                  <span className="text-[11px] font-medium text-[var(--cp-text-subtle)] tabular-nums mt-0.5">
                    {presetMinutes} min sprint
                  </span>
                </div>
              </div>
            </div>

            {/* Smooth Spring-Animated 15m - 120m Slider + Strictly 3 Presets */}
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono text-[var(--cp-text-subtle)] tabular-nums">
                  15m
                </span>
                <SmoothSlider
                  min={15}
                  max={120}
                  step={1}
                  value={presetMinutes}
                  onChange={selectTimerPreset}
                  ariaLabel="Session timer duration in minutes"
                  unit="m"
                  ticks={[15, 45, 90, 120]}
                  className="flex-1"
                />
                <span className="text-xs font-mono text-[var(--cp-text-subtle)] tabular-nums">
                  120m
                </span>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[var(--cp-surface-alt)] rounded-xl">
                {[15, 45, 90].map((mins) => {
                  const selected = presetMinutes === mins;
                  return (
                    <motion.button
                      key={mins}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => selectTimerPreset(mins)}
                      aria-pressed={selected}
                      className={`relative isolate flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors tabular-nums ${
                        selected
                          ? 'text-[var(--cp-text)] font-semibold'
                          : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="todayTimerPresetBg"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 -z-10 rounded-lg bg-[var(--cp-surface)] shadow-2xs"
                        />
                      )}
                      <span className="relative z-20">{mins} min</span>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {courses.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="timer-course-select"
                  className="block text-xs font-medium text-[var(--cp-text)]"
                >
                  Course to credit
                </label>
                <select
                  id="timer-course-select"
                  value={effectiveSelectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)]"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Ambient Focus Soundscape Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--cp-text)] inline-flex items-center gap-1.5">
                  <Headphones className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                  <span>Focus Soundscape</span>
                </span>
                <span className="text-[11px] text-[var(--cp-text-subtle)]">
                  {SOUNDSCAPE_PRESETS.find((s) => s.id === soundPreset)?.detail || 'Silent'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 bg-[var(--cp-surface-alt)] rounded-xl">
                {SOUNDSCAPE_PRESETS.map((preset) => {
                  const active = soundPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setSoundPreset(preset.id);
                        soundEngineRef.current?.setPreset(preset.id);
                      }}
                      aria-pressed={active}
                      className={`py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] font-semibold shadow-2xs'
                          : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setIsRunning((r) => !r)}
                className="flex-1 min-h-[44px] py-2.5 px-4 text-sm font-semibold rounded-xl cp-accent-btn inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isRunning ? (
                  <>
                    <Pause className="w-4 h-4" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" aria-hidden="true" />
                    <span>Start Timer</span>
                  </>
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => selectTimerPreset(presetMinutes)}
                aria-label="Reset timer"
                className="min-w-[44px] min-h-[44px] p-2.5 text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-xl hover:opacity-90 transition-opacity inline-flex items-center justify-center"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </motion.button>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              disabled={courses.length === 0}
              onClick={() => void handleLogTimerSession()}
              className="cp-btn-tactile w-full min-h-[44px] py-2.5 px-4 text-sm font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl hover:bg-[var(--cp-surface-hover)] disabled:opacity-50"
            >
              Complete &amp; Log Session
            </motion.button>

            {loggedFeedback && (
              <motion.p
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                role="status"
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 text-center"
              >
                {loggedFeedback}
              </motion.p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
