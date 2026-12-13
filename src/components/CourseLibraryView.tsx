import { useRef, useState } from 'react';
import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  Layers,
  Lock,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import type { Course, CourseModule, StudyLog } from '../types/course';
import type { AnimatedBgStyleId } from '../utils/theme';
import {
  PLAYBACK_SPEED_OPTIONS,
  buildDayTimeSlices,
  computeEffectiveVideoPaceMinutes,
  computeStudyStreak,
  computeWeeklyGoalAndMilestones,
  estimateCompletionDate,
  formatMinutesToDuration,
  formatSecondsToTimestamp,
  getLocalDateIso,
  parseYouTubeUrl,
} from '../utils/courseMath';
import { getNextStreakMilestone } from '../utils/celebration';
import { AnimatedBackdrop } from './AnimatedBackdrop';
import { CourseThumbnail } from './CourseThumbnail';
import { SmoothSlider } from './SmoothSlider';
import { SpotlightCard } from './SpotlightCard';
import { ConcentricStudyRings } from './StudyGoalRings';
import { VideoSpreadPreview } from './VideoSpreadPreview';

interface CourseLibraryViewProps {
  courses: Course[];
  modulesByCourse: Record<string, CourseModule[]>;
  studyLogs: StudyLog[];
  shieldedDates?: string[];
  dailyGoalMinutes: number;
  isSignedIn: boolean;
  isLoadingCloud: boolean;
  animatedBackground: boolean;
  animatedBgStyle: AnimatedBgStyleId;
  onQuickCreateUrl: (url: string, paceMinutes?: number, playbackSpeed?: number) => void;
  onOpenCourse: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
  onImportSamplesToCloud: () => void;
  onNavigateNew: () => void;
  onOpenStudyRoom?: (courseId: string) => void;
  onOpenCustomize?: () => void;
  onOpenSecurity?: () => void;
}

type LibraryFilter = 'all' | 'active' | 'completed';

export function CourseLibraryView({
  courses,
  modulesByCourse,
  studyLogs,
  shieldedDates = [],
  dailyGoalMinutes,
  isSignedIn,
  isLoadingCloud,
  animatedBackground,
  animatedBgStyle,
  onQuickCreateUrl,
  onOpenCourse,
  onDeleteCourse,
  onImportSamplesToCloud,
  onNavigateNew,
  onOpenStudyRoom,
  onOpenCustomize,
  onOpenSecurity,
}: CourseLibraryViewProps) {
  const [quickUrl, setQuickUrl] = useState('');
  const [urlError, setUrlError] = useState('');
  const [quickPace, setQuickPace] = useState<number>(60);
  const [previewHours, setPreviewHours] = useState<number>(100);
  const [previewSpeed, setPreviewSpeed] = useState<number>(1);
  const [pulseCourseIndex, setPulseCourseIndex] = useState<number>(0);
  const [courseFilter, setCourseFilter] = useState<LibraryFilter>('all');
  const heroStageRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroStageRef,
    offset: ['start start', 'end start'],
  });
  const heroParallaxY = useTransform(heroScrollProgress, [0, 1], [0, -10]);

  const todayIso = getLocalDateIso();
  const streakInfo = computeStudyStreak(studyLogs, todayIso, shieldedDates);
  const nextStreakMilestone = getNextStreakMilestone(streakInfo.streakDays);
  const weeklyStats = computeWeeklyGoalAndMilestones(
    courses,
    modulesByCourse,
    studyLogs,
    dailyGoalMinutes,
    todayIso
  ).weekly;

  const todayGoalPercent = Math.min(
    100,
    Math.round((streakInfo.todayMinutes / Math.max(15, dailyGoalMinutes)) * 100)
  );

  const previewTotalMinutes = previewHours * 60;
  const effectivePreviewPace = computeEffectiveVideoPaceMinutes(quickPace, previewSpeed);
  const samplePreviewSlices = buildDayTimeSlices(previewTotalMinutes, effectivePreviewPace, 400);
  const paceProfileLabel =
    quickPace <= 30
      ? 'Quick Sprint · Light daily habit'
      : quickPace <= 85
      ? 'Balanced Pace · Steady mastery'
      : 'Deep Focus · Accelerated finish';

  let totalDaysAcrossCourses = 0;
  let completedDaysAcrossCourses = 0;
  const totalCompletedMinutes = courses.reduce((sum, c) => {
    const mods = modulesByCourse[c.id];
    if (mods && mods.length > 0) {
      totalDaysAcrossCourses += mods.length;
      completedDaysAcrossCourses += mods.filter((m) => m.completed).length;
      return sum + mods.filter((m) => m.completed).reduce((s, m) => s + m.durationMinutes, 0);
    }
    totalDaysAcrossCourses += c.totalDays;
    completedDaysAcrossCourses += c.completedDays;
    const avgSlice = c.totalDays > 0 ? c.totalDurationMinutes / c.totalDays : 0;
    return sum + Math.round(c.completedDays * avgSlice);
  }, 0);

  const overallCompletionPct =
    totalDaysAcrossCourses > 0
      ? Math.round((completedDaysAcrossCourses / totalDaysAcrossCourses) * 100)
      : 0;

  const scoredCourses = courses.filter((c) => c.quizzesTaken > 0);
  const overallQuizAvg =
    scoredCourses.length > 0
      ? Math.round(
          scoredCourses.reduce((sum, c) => sum + c.quizAverage, 0) / scoredCourses.length
        )
      : 0;

  const last7Series = streakInfo.dailySeries.slice(-7);
  const maxWeekDayMins = Math.max(dailyGoalMinutes, ...last7Series.map((d) => d.minutes), 30);

  // Interactive Pulse Card data
  const pulseCourse = courses[Math.min(pulseCourseIndex, Math.max(0, courses.length - 1))];
  const pulseModules = pulseCourse ? modulesByCourse[pulseCourse.id] || [] : [];
  const nextPulseModule =
    pulseModules.find((m) => !m.completed) || pulseModules[pulseModules.length - 1];
  const pulseTasksDone = nextPulseModule
    ? nextPulseModule.tasks.filter((t) => t.done).length
    : 0;
  const pulseTasksTotal = nextPulseModule ? nextPulseModule.tasks.length : 0;
  const pulseTaskPct =
    pulseTasksTotal > 0 ? Math.round((pulseTasksDone / pulseTasksTotal) * 100) : 0;

  const filteredCourses = courses.filter((course) => {
    const mods = modulesByCourse[course.id];
    const completedDays = mods ? mods.filter((m) => m.completed).length : course.completedDays;
    const totalDays = mods && mods.length > 0 ? mods.length : course.totalDays;
    const isFinished = totalDays > 0 && completedDays >= totalDays;
    if (courseFilter === 'completed') return isFinished;
    if (courseFilter === 'active') return !isFinished;
    return true;
  });

  function handleQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseYouTubeUrl(quickUrl);
    if (!parsed.valid) {
      setUrlError(parsed.error || 'Please paste a valid YouTube video URL.');
      return;
    }
    setUrlError('');
    onQuickCreateUrl(quickUrl.trim(), quickPace, previewSpeed);
  }

  return (
    <div className="max-w-[1200px] mx-auto px-3.5 sm:px-6 py-4 sm:py-10 space-y-10 sm:space-y-16">
      {/* Liquid Glass Spatial Studio Hero: Centered URL Paster + 15-120m Timer (Strictly 3 Quick Options) */}
      <section
        ref={heroStageRef}
        className="relative min-h-0 sm:min-h-[500px] overflow-hidden rounded-[26px] sm:rounded-[36px] cp-spatial-stage px-4 py-6 sm:px-10 sm:py-12 flex items-center justify-center"
      >
        <AnimatedBackdrop
          enabled={animatedBackground}
          styleVariant={animatedBgStyle}
          variant="hero"
        />

        {/* Subtle Refractive Spatial Halo & Specular Horizon */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[560px] h-[560px] rounded-full border border-white/25 dark:border-white/10"
            style={{
              background:
                'radial-gradient(circle, rgba(var(--cp-accent-rgb-1), 0.08) 0%, transparent 66%)',
            }}
          />
          <div
            className="absolute inset-x-12 top-0 h-px opacity-80"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.85) 50%, transparent 100%)',
            }}
          />
        </div>

        <motion.div
          style={{ y: heroParallaxY }}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-full max-w-[760px] mx-auto text-center space-y-4 sm:space-y-6"
        >
          {/* Editorial Unboxed Headline */}
          <div className="space-y-2.5 sm:space-y-4">
            <p className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[var(--cp-accent-text)]">
              Structured Daily Learning · Up to 700h Lectures
            </p>
            <h1
              className="text-[28px] sm:text-5xl lg:text-[56px] font-bold tracking-[-0.03em] text-[var(--cp-text)] leading-[1.08] sm:leading-[1.06] font-display"
              style={{ textWrap: 'balance' }}
            >
              Calm, structured daily courses from any YouTube video.
            </h1>
            <p className="text-sm sm:text-base text-[var(--cp-text-muted)] leading-relaxed max-w-xl mx-auto">
              Paste any lecture or playlist URL in the studio dock below, set your 15 to 120 minute
              daily timer, and master long videos chapter by chapter.
            </p>
          </div>

          {/* Centered Liquid Glass Command Dock */}
          <form onSubmit={handleQuickSubmit} className="space-y-2.5" noValidate>
            <label htmlFor="quick-youtube-url" className="sr-only">
              YouTube video or playlist link
            </label>
            <div className="flex flex-col sm:flex-row gap-2 cp-spatial-dock rounded-[20px] sm:rounded-[22px] p-2 focus-within:ring-2 focus-within:ring-[var(--cp-accent)] transition-all duration-200">
              <input
                id="quick-youtube-url"
                type="url"
                value={quickUrl}
                onChange={(e) => {
                  setQuickUrl(e.target.value);
                  if (urlError) setUrlError('');
                }}
                placeholder="Paste YouTube video or playlist URL..."
                className="flex-1 min-w-0 px-3.5 sm:px-4 py-3 sm:py-3.5 text-sm sm:text-base bg-transparent text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none"
              />
              <motion.button
                type="submit"
                whileTap={{ scale: 0.96 }}
                whileHover={{ y: -1 }}
                className="px-6 min-h-[44px] py-3 sm:py-3.5 text-sm font-semibold rounded-[15px] cp-accent-btn flex items-center justify-center gap-2 whitespace-nowrap shrink-0 shadow-sm"
              >
                <span>Build Course</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </motion.button>
            </div>
            {urlError && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400 font-medium">
                {urlError}
              </p>
            )}
          </form>

          {/* Interactive 15m - 120m Daily Study Timer Pod Directly Below URL (Strictly 3 Quick Options) */}
          <div className="max-w-[680px] mx-auto cp-spatial-pod border border-[var(--cp-border-subtle)] rounded-[24px] p-4 sm:p-5 space-y-4 text-left">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
                <label
                  htmlFor="hero-pace-range"
                  className="text-xs sm:text-sm font-semibold text-[var(--cp-text)]"
                >
                  Daily Study Timer (15–120 min)
                </label>
              </div>
              <motion.span
                key={quickPace}
                initial={{ opacity: 0.65, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                data-testid="hero-pace-value"
                className="text-sm font-bold font-mono tabular-nums text-[var(--cp-accent-text)]"
              >
                {quickPace} min/day
              </motion.span>
            </div>

            {/* Smooth Spring-Animated Range Slider from 15m to 120m */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-mono text-[var(--cp-text-subtle)] tabular-nums shrink-0">
                15m
              </span>
              <SmoothSlider
                id="hero-pace-range"
                min={15}
                max={120}
                step={1}
                value={quickPace}
                onChange={setQuickPace}
                ariaLabel="Daily Study Timer (15–120 min)"
                unit="m"
                ticks={[15, 60, 120]}
                className="flex-1"
              />
              <span className="text-xs font-mono text-[var(--cp-text-subtle)] tabular-nums shrink-0">
                120m
              </span>
            </div>

            {/* Strictly 3 Preset Options + Length & Speed Scaling Row */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div
                  role="group"
                  aria-label="Three daily timer options"
                  className="grid grid-cols-3 gap-1 p-1 bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)] rounded-xl"
                >
                  {[15, 60, 120].map((mins) => {
                    const selected = quickPace === mins;
                    return (
                      <motion.button
                        key={mins}
                        type="button"
                        data-testid={`hero-pace-${mins}`}
                        whileTap={{ scale: 0.94 }}
                        onClick={() => setQuickPace(mins)}
                        aria-pressed={selected}
                        className={`relative isolate px-3 min-h-[38px] sm:min-h-0 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                          selected
                            ? 'text-[var(--cp-text)] font-semibold'
                            : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                        }`}
                      >
                        {selected && (
                          <motion.span
                            layoutId="heroQuickPaceBg"
                            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                            className="absolute inset-0 -z-10 pointer-events-none rounded-lg bg-[var(--cp-surface)] shadow-2xs"
                          />
                        )}
                        <span className="relative z-20">{mins}m/day</span>
                      </motion.button>
                    );
                  })}
                </div>

                <div className="inline-flex flex-wrap items-center gap-1.5 text-xs text-[var(--cp-text-muted)] tabular-nums">
                  <span className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)]">
                    {[35, 70, 100].map((hrs) => (
                      <button
                        key={hrs}
                        type="button"
                        data-testid={`hero-length-${hrs}h`}
                        onClick={() => setPreviewHours(hrs)}
                        aria-pressed={previewHours === hrs}
                        className={`px-2 sm:px-1.5 py-1 sm:py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          previewHours === hrs
                            ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] font-semibold shadow-2xs'
                            : 'text-[var(--cp-text-subtle)] hover:text-[var(--cp-text)]'
                        }`}
                      >
                        {hrs}h
                      </button>
                    ))}
                  </span>
                  <span className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)]">
                    {PLAYBACK_SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        data-testid={`hero-speed-${spd}x`}
                        onClick={() => setPreviewSpeed(spd)}
                        aria-pressed={previewSpeed === spd}
                        className={`px-2 sm:px-1.5 py-1 sm:py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          previewSpeed === spd
                            ? 'bg-[var(--cp-surface)] text-[var(--cp-accent-text)] font-semibold shadow-2xs'
                            : 'text-[var(--cp-text-subtle)] hover:text-[var(--cp-text)]'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                <p className="text-[var(--cp-text-subtle)]">
                  {paceProfileLabel} ({formatMinutesToDuration(quickPace * 7)}/wk
                  {previewSpeed > 1 ? ` · ${effectivePreviewPace}m video/day @ ${previewSpeed}x` : ''})
                </p>
                <span
                  data-testid="hero-calm-days"
                  className="font-semibold text-[var(--cp-text)] whitespace-nowrap"
                >
                  {previewHours}h @ {previewSpeed}x = {samplePreviewSlices.length} calm days
                </span>
              </div>
            </div>

            {/* Interactive Video Spreading Timeline */}
            <div className="pt-3 border-t border-[var(--cp-border-subtle)]">
              <VideoSpreadPreview
                totalMinutes={previewTotalMinutes}
                dailyPaceMinutes={effectivePreviewPace}
                slices={samplePreviewSlices}
                maxSegments={28}
                compact
              />
            </div>
          </div>

          {/* Unboxed Capabilities Line (Zero Pills) */}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-[var(--cp-text-subtle)]">
            <span className="inline-flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
              <span>Timestamp Bookmarks</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
              <span>3D Flashcards</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>Recall Quizzes</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
              <span>Encrypted Notes</span>
            </span>
          </div>
        </motion.div>
      </section>

      {/* Scroll-Down Section: Upgraded Spatial Progress & Study Streak */}
      <motion.section
        aria-label="Progress and study streak"
        data-testid="progress-streak-section"
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.08 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="space-y-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--cp-text)] font-display">
              Your Progress &amp; Study Streak
            </h2>
            <p className="text-sm text-[var(--cp-text-muted)] mt-0.5">
              Track your active streak, 7-day momentum, and pick up your next lesson right where you paused.
            </p>
          </div>
          <motion.span
            key={`${streakInfo.streakDays}-${todayGoalPercent >= 100}`}
            initial={todayGoalPercent >= 100 ? { scale: 0.92 } : false}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className={`text-xs font-semibold tabular-nums inline-flex items-center gap-1.5 ${
              todayGoalPercent >= 100
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-[var(--cp-accent-text)]'
            }`}
          >
            <span className={streakInfo.streakDays > 0 ? 'cp-streak-flame' : 'inline-flex'}>
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span>
              {streakInfo.streakDays}-day active streak · {streakInfo.todayMinutes}/{dailyGoalMinutes}m today
              {nextStreakMilestone
                ? ` · ${nextStreakMilestone.daysRemaining}d to ${nextStreakMilestone.target.title}`
                : ''}
            </span>
            {todayGoalPercent >= 100 && (
              <motion.span
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 480, damping: 18 }}
                className="inline-flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Goal hit</span>
              </motion.span>
            )}
          </motion.span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left 7 Cols: Refractive Progress + 7-Day Momentum + Hairline KPIs */}
          <div className="lg:col-span-7 cp-spatial-stage rounded-[28px] p-6 sm:p-7 flex flex-col justify-between gap-6">
            {/* Overall Progress Bar */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                <span className="font-semibold text-[var(--cp-text)]">
                  Overall Curriculum Progress
                </span>
                <span className="text-[var(--cp-text-muted)]">
                  {completedDaysAcrossCourses} of {totalDaysAcrossCourses} days completed ({overallCompletionPct}%)
                </span>
              </div>
              <div className="w-full h-2.5 bg-[var(--cp-surface-alt)] rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${overallCompletionPct}%` }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full rounded-full"
                  style={{ background: 'var(--cp-accent-grad, var(--cp-accent))' }}
                />
              </div>
            </div>

            {/* 7-Day Glass Momentum Bars */}
            <div className="cp-spatial-pod border border-[var(--cp-border-subtle)] rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-semibold text-[var(--cp-text)]">Last 7 Days Momentum</span>
                <span className="text-[var(--cp-text-subtle)]">
                  {formatMinutesToDuration(weeklyStats.weeklyMinutes)} this week · Goal {dailyGoalMinutes}m/day
                </span>
              </div>
              <div className="grid grid-cols-7 gap-2.5 items-end h-24 pt-1">
                {last7Series.map((day, idx) => {
                  const pct = Math.round((day.minutes / maxWeekDayMins) * 100);
                  const hit = day.minutes >= dailyGoalMinutes;
                  return (
                    <div
                      key={day.date}
                      className="flex flex-col items-center gap-1.5 h-full justify-end group"
                    >
                      <div className="w-full flex-1 bg-[var(--cp-surface-alt)] rounded-lg flex items-end overflow-hidden border border-[var(--cp-border-subtle)]/70">
                        <motion.div
                          initial={{ scaleY: 0 }}
                          animate={{ scaleY: 1 }}
                          transition={{
                            duration: 0.42,
                            delay: idx * 0.04,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className={`w-full rounded-md origin-bottom transition-opacity group-hover:opacity-90 ${
                            hit ? 'cp-goal-shimmer' : ''
                          }`}
                          style={{
                            height: `${day.minutes > 0 ? Math.max(16, pct) : 0}%`,
                            backgroundColor: hit ? 'var(--cp-success)' : 'var(--cp-accent)',
                          }}
                          title={`${day.date}: ${day.minutes} min${hit ? ' (Goal met)' : ''}`}
                        />
                      </div>
                      <span className="text-[10px] font-mono text-[var(--cp-text-subtle)] tabular-nums inline-flex items-center gap-0.5">
                        <span>{day.date.slice(8)}</span>
                        {hit && (
                          <motion.span
                            initial={{ scale: 0.5 }}
                            animate={{ scale: 1 }}
                            transition={{ type: 'spring', stiffness: 480, damping: 20 }}
                          >
                            <CheckCircle2
                              className="w-2.5 h-2.5 text-[var(--cp-success)]"
                              aria-label="Goal met"
                            />
                          </motion.span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4 Clean Hairline Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[var(--cp-border-subtle)] border border-[var(--cp-border-subtle)] rounded-2xl overflow-hidden">
              <div className="bg-[var(--cp-surface)]/85 p-3.5 space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--cp-text-subtle)]">Active Courses</p>
                <p className="text-lg font-bold text-[var(--cp-text)] tabular-nums">{courses.length}</p>
              </div>
              <div className="bg-[var(--cp-surface)]/85 p-3.5 space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--cp-text-subtle)]">Completed</p>
                <p className="text-lg font-bold text-[var(--cp-text)] tabular-nums">
                  {formatMinutesToDuration(totalCompletedMinutes)}
                </p>
              </div>
              <div className="bg-[var(--cp-surface)]/85 p-3.5 space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--cp-text-subtle)]">Streak</p>
                <p className="text-lg font-bold text-[var(--cp-text)] tabular-nums">
                  {streakInfo.streakDays} {streakInfo.streakDays === 1 ? 'day' : 'days'}
                </p>
              </div>
              <div className="bg-[var(--cp-surface)]/85 p-3.5 space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--cp-text-subtle)]">Quiz Avg</p>
                <p className="text-lg font-bold text-[var(--cp-text)] tabular-nums">
                  {scoredCourses.length > 0 ? `${overallQuizAvg}%` : '—'}
                </p>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Concentric Study Ring + Frosted Quick Resume Pod */}
          <div className="lg:col-span-5">
            <SpotlightCard
              hoverLift={false}
              delay={0.05}
              className="h-full rounded-[28px] p-6 sm:p-7 cp-spatial-stage"
            >
              <div className="flex flex-col justify-between h-full gap-5">
                <div className="flex items-center gap-5">
                  <ConcentricStudyRings
                    outerPercent={weeklyStats.weeklyPercent}
                    innerPercent={todayGoalPercent}
                    size={96}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--cp-text-subtle)]">
                      Weekly Goal Ring
                    </p>
                    <p className="text-lg font-bold text-[var(--cp-text)] tabular-nums">
                      {streakInfo.todayMinutes} / {dailyGoalMinutes} min today
                    </p>
                    <p className="text-xs text-[var(--cp-text-muted)] tabular-nums">
                      {weeklyStats.activeDaysThisWeek}/5 active days ·{' '}
                      {formatMinutesToDuration(weeklyStats.weeklyMinutes)} logged
                    </p>
                  </div>
                </div>

                {pulseCourse ? (
                  <div className="cp-spatial-pod border border-[var(--cp-border-subtle)] rounded-2xl p-4 space-y-3.5">
                    {courses.length > 1 && (
                      <div
                        role="tablist"
                        aria-label="Preview active courses"
                        className="flex items-center gap-1 p-0.5 bg-[var(--cp-surface-alt)]/80 border border-[var(--cp-border-subtle)] rounded-xl overflow-x-auto"
                      >
                        {courses.slice(0, 3).map((c, idx) => {
                          const active = idx === pulseCourseIndex;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => setPulseCourseIndex(idx)}
                              className={`relative isolate flex-1 min-w-0 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors truncate ${
                                active
                                  ? 'text-[var(--cp-text)] font-semibold'
                                  : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="heroPulseTabBg"
                                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                                  className="absolute inset-0 -z-10 pointer-events-none rounded-lg bg-[var(--cp-surface)] shadow-2xs border border-[var(--cp-border-subtle)]"
                                />
                              )}
                              <span className="relative z-20 truncate block">{c.category}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <AnimatePresence mode="wait">
                      <motion.div
                        key={pulseCourse.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="space-y-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs text-[var(--cp-text-subtle)] tabular-nums">
                            <span className="font-medium text-[var(--cp-accent-text)]">
                              {nextPulseModule
                                ? `Up Next · Day ${nextPulseModule.dayNumber}`
                                : pulseCourse.category}
                            </span>
                            {nextPulseModule && (
                              <span className="font-mono">
                                {formatSecondsToTimestamp(nextPulseModule.startSeconds)}–
                                {formatSecondsToTimestamp(nextPulseModule.endSeconds)}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-[var(--cp-text)] line-clamp-1">
                            {nextPulseModule ? nextPulseModule.title : pulseCourse.title}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] text-[var(--cp-text-muted)] tabular-nums">
                            <span>
                              {pulseTasksDone} of {pulseTasksTotal} daily tasks
                            </span>
                            <span>{pulseTaskPct}%</span>
                          </div>
                          <div className="w-full h-1.5 bg-[var(--cp-surface-alt)] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${pulseTaskPct}%`,
                                backgroundColor: 'var(--cp-accent)',
                              }}
                            />
                          </div>
                        </div>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => onOpenCourse(pulseCourse.id)}
                          className="w-full py-2.5 px-3.5 text-xs font-semibold text-[var(--cp-text)] cp-spatial-dock rounded-xl hover:text-[var(--cp-accent-text)] transition-colors flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            {nextPulseModule
                              ? `Resume Day ${nextPulseModule.dayNumber}`
                              : 'Open Course'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        </motion.button>
                      </motion.div>
                    </AnimatePresence>
                  </div>
                ) : (
                  <div className="cp-spatial-pod border border-[var(--cp-border-subtle)] rounded-2xl p-4 space-y-3 text-center">
                    <p className="text-sm font-semibold text-[var(--cp-text)]">
                      Ready for your first course
                    </p>
                    <p className="text-xs text-[var(--cp-text-muted)]">
                      Paste any long YouTube video above or open the detailed studio builder.
                    </p>
                    <button
                      type="button"
                      onClick={onNavigateNew}
                      className="w-full py-2.5 px-4 text-xs font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] transition-colors"
                    >
                      Create Daily Course
                    </button>
                  </div>
                )}
              </div>
            </SpotlightCard>
          </div>
        </div>
      </motion.section>

      {/* Scroll-Down Section: Structured Studio Architecture (3-Column Editorial Bento) */}
      <motion.section
        aria-label="Studio learning architecture"
        data-testid="studio-architecture-section"
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.1 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="space-y-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--cp-accent-text)]">
              Studio Architecture
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--cp-text)] font-display mt-0.5">
              Built for deep lectures, calm pacing &amp; total privacy
            </h2>
          </div>
          {onOpenCustomize && (
            <button
              type="button"
              onClick={onOpenCustomize}
              className="text-xs font-semibold text-[var(--cp-accent-text)] hover:underline inline-flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Customize Studio Surface</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              index: '01',
              icon: Clock,
              title: 'Up to 700h Video Pacing',
              body: 'Slice marathon playlists and 700-hour lectures into exact 15–120 minute daily study chapters with live completion dates.',
              actionLabel: 'Build Custom Course',
              onAction: onNavigateNew,
            },
            {
              index: '02',
              icon: FileText,
              title: 'Master Notes & Takeaways',
              body: 'Auto-structured daily briefs, executive video summaries, flashcards, and downloadable study notes per lecture.',
              actionLabel: courses[0] ? `Open ${courses[0].category}` : 'Explore Workspace',
              onAction: () => (courses[0] ? onOpenCourse(courses[0].id) : onNavigateNew()),
            },
            {
              index: '03',
              icon: Lock,
              title: 'E2EE Vault & Security Code',
              body: 'Personal study notes are AES-256-GCM encrypted in your browser and guarded by an optional Studio Security Code lock.',
              actionLabel: 'Configure Security',
              onAction: () => (onOpenSecurity ? onOpenSecurity() : onOpenCustomize?.()),
            },
          ].map((pillar, idx) => {
            const Icon = pillar.icon;
            return (
              <SpotlightCard
                key={pillar.index}
                revealOnScroll
                delay={idx * 0.06}
                className="cp-spatial-stage rounded-[26px] p-6"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 rounded-xl bg-[var(--cp-accent-soft)] border border-[var(--cp-border)] flex items-center justify-center text-[var(--cp-accent-text)]">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-mono font-bold tabular-nums text-[var(--cp-text-subtle)]">
                      {pillar.index}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-[var(--cp-text)] font-display">
                      {pillar.title}
                    </h3>
                    <p className="text-xs text-[var(--cp-text-muted)] leading-relaxed">
                      {pillar.body}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={pillar.onAction}
                  className="mt-5 pt-3 border-t border-[var(--cp-border-subtle)] w-full text-left text-xs font-semibold text-[var(--cp-accent-text)] flex items-center justify-between hover:opacity-85 transition-opacity"
                >
                  <span>{pillar.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </SpotlightCard>
            );
          })}
        </div>
      </motion.section>

      {/* Scroll-Down Section: Courses Showcase Grid */}
      <motion.section
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.06 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--cp-text)] font-display">
              Your Learning Courses
            </h2>
            <p className="text-sm text-[var(--cp-text-muted)] mt-0.5">
              {isSignedIn
                ? 'Synced to your personal cloud workspace.'
                : 'Previewing interactive sample courses locally. Sign in anytime to sync across devices.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {courses.length > 0 && (
              <div
                role="tablist"
                aria-label="Filter courses"
                className="flex items-center gap-1 p-1 bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)] rounded-xl"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'active', label: 'In Progress' },
                    { id: 'completed', label: 'Completed' },
                  ] as const
                ).map((tab) => {
                  const active = courseFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCourseFilter(tab.id)}
                      className={`relative isolate px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'text-[var(--cp-text)] font-semibold'
                          : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="libraryCourseFilterBg"
                          transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                          className="absolute inset-0 -z-10 pointer-events-none rounded-lg bg-[var(--cp-surface)] shadow-2xs"
                        />
                      )}
                      <span className="relative z-20">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={onNavigateNew}
              className="cp-spatial-dock px-3.5 py-2 text-sm font-medium text-[var(--cp-text)] rounded-xl hover:text-[var(--cp-accent-text)] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>New Course</span>
            </motion.button>
          </div>
        </div>

        {isLoadingCloud ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="cp-spatial-stage rounded-[26px] overflow-hidden animate-pulse p-3 space-y-4"
              >
                <div className="aspect-video bg-[var(--cp-surface-alt)] rounded-[16px]" />
                <div className="p-3 space-y-3">
                  <div className="h-4 bg-[var(--cp-surface-alt)] rounded w-1/3" />
                  <div className="h-6 bg-[var(--cp-surface-alt)] rounded w-3/4" />
                  <div className="h-2 bg-[var(--cp-surface-alt)] rounded w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : courses.length === 0 ? (
          <div className="cp-spatial-stage rounded-[26px] p-10 text-center space-y-4">
            <h3 className="text-lg font-semibold text-[var(--cp-text)]">
              No courses in your library yet
            </h3>
            <p className="text-sm text-[var(--cp-text-muted)] max-w-md mx-auto">
              Create a new daily course from any YouTube video link, or load our 35-hour Full-Stack
              and Algorithms sample courses to explore right away.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onNavigateNew}
                className="px-5 py-2.5 text-sm font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] transition-colors whitespace-nowrap"
              >
                Create from YouTube Link
              </button>
              <button
                type="button"
                onClick={onImportSamplesToCloud}
                className="px-5 py-2.5 text-sm font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-xl hover:opacity-90 transition-colors whitespace-nowrap"
              >
                Load Sample Courses
              </button>
            </div>
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="cp-spatial-stage rounded-[26px] p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-[var(--cp-text)]">
              No {courseFilter === 'completed' ? 'completed' : 'active'} courses match this filter
            </p>
            <button
              type="button"
              onClick={() => setCourseFilter('all')}
              className="px-4 py-2 text-xs font-semibold text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-xl hover:opacity-90 transition-colors"
            >
              Show All Courses
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredCourses.map((course, idx) => {
              const mods = modulesByCourse[course.id];
              const completedDays = mods
                ? mods.filter((m) => m.completed).length
                : course.completedDays;
              const totalDays = mods && mods.length > 0 ? mods.length : course.totalDays;
              const completedTasks = mods
                ? mods.reduce((s, m) => s + m.tasks.filter((t) => t.done).length, 0)
                : course.completedTasks;
              const totalTasks = mods
                ? mods.reduce((s, m) => s + m.tasks.length, 0)
                : course.totalTasks;

              const dayPct = totalDays > 0 ? completedDays / totalDays : 0;
              const taskPct = totalTasks > 0 ? completedTasks / totalTasks : 0;
              const percent = Math.min(100, Math.round((dayPct * 0.6 + taskPct * 0.4) * 100));
              const isFinished = totalDays > 0 && completedDays >= totalDays;
              const nextDayNum = Math.min(totalDays, completedDays + 1);
              const remainingMinutes = Math.max(
                0,
                course.totalDurationMinutes -
                  Math.round(
                    (completedDays / Math.max(1, totalDays)) * course.totalDurationMinutes
                  )
              );
              const eta = estimateCompletionDate(
                remainingMinutes,
                course.dailyPaceMinutes,
                todayIso
              );

              return (
                <SpotlightCard
                  key={course.id}
                  as="article"
                  testId={`course-card-${course.id}`}
                  delay={Math.min(idx * 0.05, 0.15)}
                  className="group rounded-[28px] cp-spatial-stage"
                >
                  <button
                    type="button"
                    data-testid={`course-open-card-${course.id}`}
                    onClick={() => onOpenCourse(course.id)}
                    aria-label={`Start ${course.title} (${isFinished ? 'Review Course' : `Day ${nextDayNum}`})`}
                    className="w-full text-left block focus-visible:outline-2 focus-visible:outline-[var(--cp-accent)] rounded-t-[28px]"
                  >
                    <div className="p-3 pb-0">
                      <div className="aspect-video bg-[var(--cp-surface-alt)] rounded-[18px] overflow-hidden relative border border-[var(--cp-border-subtle)]">
                        <div className="w-full h-full transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.025]">
                          <CourseThumbnail
                            src={course.thumbnailUrl}
                            alt={course.title}
                            category={course.category}
                            youtubeVideoId={course.youtubeVideoId}
                          />
                        </div>
                        <span className="pointer-events-none absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-950/75 text-white border border-white/15 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 inline-flex items-center gap-1.5 tabular-nums">
                          <span>{isFinished ? 'Play from start' : `Start Day ${nextDayNum}`}</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </span>
                      </div>
                    </div>

                    <div className="p-6 pt-5 space-y-4">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--cp-text-subtle)] tabular-nums">
                        <span className="font-semibold text-[var(--cp-accent-text)]">
                          {course.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatMinutesToDuration(course.totalDurationMinutes)} total</span>
                        <span aria-hidden="true">·</span>
                        <span>{course.dailyPaceMinutes}m/day</span>
                        <span aria-hidden="true">·</span>
                        <span>{course.channelName}</span>
                      </div>

                      <h3 className="text-lg font-semibold text-[var(--cp-text)] leading-snug group-hover:text-[var(--cp-accent-text)] transition-colors">
                        {course.title}
                      </h3>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="font-semibold text-[var(--cp-text)]">
                            {percent}% complete
                          </span>
                          <span className="text-[var(--cp-text-muted)]">
                            {completedDays} / {totalDays} days · {completedTasks} / {totalTasks} tasks
                          </span>
                        </div>
                        <div
                          className="w-full h-1.5 bg-[var(--cp-surface-alt)] rounded-full overflow-hidden"
                          role="progressbar"
                          aria-valuenow={percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${course.title} progress`}
                        >
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${percent}%` }}
                            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                            className="h-full rounded-full"
                            style={{
                              backgroundColor: isFinished ? 'var(--cp-success)' : 'var(--cp-accent)',
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-[var(--cp-text-muted)] pt-0.5 tabular-nums">
                        {isFinished ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Course Completed</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock
                              className="w-3.5 h-3.5 text-[var(--cp-text-subtle)]"
                              aria-hidden="true"
                            />
                            <span>Est. finish {eta}</span>
                          </span>
                        )}
                        {course.quizzesTaken > 0 && <span>Quiz avg: {course.quizAverage}%</span>}
                      </div>
                    </div>
                  </button>

                  <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-[var(--cp-border-subtle)] flex items-center justify-between gap-2.5 sm:gap-3">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => onOpenCourse(course.id)}
                      className="px-4 min-h-[44px] sm:min-h-0 py-2 text-sm font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] transition-colors flex items-center gap-2 whitespace-nowrap shadow-xs"
                    >
                      <span>{isFinished ? 'Review Course' : `Continue Day ${nextDayNum}`}</span>
                      <ArrowRight
                        className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </motion.button>

                    <div className="flex items-center gap-1.5">
                      {onOpenStudyRoom && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          onClick={() => onOpenStudyRoom(course.id)}
                          data-testid={`course-study-together-${course.id}`}
                          title="Study Together (up to 5 friends)"
                          aria-label={`Study Together for ${course.title}`}
                          className="px-3 sm:px-2.5 min-h-[44px] sm:min-h-0 py-2 text-xs font-semibold text-[var(--cp-text)] bg-[var(--cp-surface-alt)]/75 hover:bg-[var(--cp-accent-soft)] hover:text-[var(--cp-accent-text)] border border-[var(--cp-border-subtle)] rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Users className="w-3.5 h-3.5" aria-hidden="true" />
                          <span className="sm:hidden">Room</span>
                          <span className="hidden sm:inline">Study Together</span>
                        </motion.button>
                      )}

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.92 }}
                        onClick={() => onDeleteCourse(course.id)}
                        aria-label={`Remove ${course.title}`}
                        className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-2 text-[var(--cp-text-subtle)] hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors inline-flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </motion.button>
                    </div>
                  </div>
                </SpotlightCard>
              );
            })}
          </div>
        )}
      </motion.section>
    </div>
  );
}
