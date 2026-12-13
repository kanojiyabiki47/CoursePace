import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Flame,
  Lock,
  Plus,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { Course, CourseModule, StudyLog } from '../types/course';
import type { RoomPublicState } from '../types/studyRoom';
import type { VaultMode } from '../utils/e2ee';
import { getLocalDateIso } from '../utils/courseMath';
import {
  getTodaysPlanPreview,
  getTopCoursesPreview,
  getTrackerPreviewSummary,
} from '../utils/headerPreviews';
import { STUDIO_PRESETS, type StylePreferences } from '../utils/theme';

export type ActiveRoute = 'courses' | 'today' | 'tracker' | 'rooms' | 'new' | 'workspace';
type PreviewId = 'courses' | 'today' | 'tracker' | 'rooms' | 'new' | 'customize' | null;

interface HeaderProps {
  activeRoute: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
  onOpenCourse: (courseId: string) => void;
  onQuickStartNewPace: (paceMinutes: number) => void;
  courses: Course[];
  modulesByCourse: Record<string, CourseModule[]>;
  studyLogs: StudyLog[];
  dailyGoalMinutes: number;
  activeRoom: RoomPublicState | null;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => void;
  onOpenSettings: () => void;
  onOpenSecurity: () => void;
  onQuickUpdatePrefs: (patch: Partial<StylePreferences>) => void;
  currentPrefs: StylePreferences;
  vaultMode: VaultMode;
  vaultLocked: boolean;
  hasSecurityCode: boolean;
  onLockStudioNow: () => void;
}

function StudioSlidersGlyph() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className="w-4 h-4 text-[var(--cp-accent-text)] transition-transform duration-300 group-hover:rotate-12"
      aria-hidden="true"
    >
      <path
        d="M3.5 6H16.5M3.5 14H16.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeOpacity="0.45"
      />
      <circle cx="7.5" cy="6" r="2.2" fill="var(--cp-surface)" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="13" cy="14" r="2.2" fill="var(--cp-surface)" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function Header({
  activeRoute,
  onNavigate,
  onOpenCourse,
  onQuickStartNewPace,
  courses,
  modulesByCourse,
  studyLogs,
  dailyGoalMinutes,
  activeRoom,
  user,
  authLoading,
  onSignIn,
  onOpenSettings,
  onOpenSecurity,
  onQuickUpdatePrefs,
  currentPrefs,
  vaultMode,
  vaultLocked,
  hasSecurityCode,
  onLockStudioNow,
}: HeaderProps) {
  const [openPreview, setOpenPreview] = useState<PreviewId>(null);
  const closeTimerRef = useRef<number | null>(null);
  const wheelOpenCooldownRef = useRef<number>(0);

  const cancelCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handleOpenPreview = (id: Exclude<PreviewId, null>) => {
    cancelCloseTimer();
    setOpenPreview(id);
  };

  const handleScheduleClose = () => {
    cancelCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenPreview(null);
    }, 150);
  };

  const handleDismissNow = () => {
    cancelCloseTimer();
    setOpenPreview(null);
  };

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        handleDismissNow();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      cancelCloseTimer();
    };
  }, []);

  function handleCustomizeWheel(e: React.WheelEvent<HTMLElement>) {
    if (Math.abs(e.deltaY) < 2 && Math.abs(e.deltaX) < 2) return;
    const now = Date.now();
    if (now - wheelOpenCooldownRef.current < 450) return;
    wheelOpenCooldownRef.current = now;
    handleDismissNow();
    onOpenSettings();
  }

  const navItems: { id: Exclude<ActiveRoute, 'workspace'>; label: string }[] = [
    { id: 'courses', label: 'Courses' },
    { id: 'today', label: "Today's Plan" },
    { id: 'tracker', label: 'Tracker' },
    { id: 'rooms', label: 'Study Room' },
    { id: 'new', label: 'New Course' },
  ];

  const todayIso = getLocalDateIso();
  const topCourses = getTopCoursesPreview(courses, modulesByCourse, 3);
  const todaysPlanItems = getTodaysPlanPreview(courses, modulesByCourse, 3);
  const trackerSummary = getTrackerPreviewSummary(
    courses,
    modulesByCourse,
    studyLogs,
    dailyGoalMinutes,
    todayIso
  );

  const userInitial =
    (user?.displayName || user?.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <header className="relative md:sticky md:top-3 z-30 px-0 sm:px-6 pointer-events-none">
      <div className="max-w-[1200px] mx-auto pointer-events-auto cp-glass sm:rounded-2xl border-x-0 sm:border-x transition-all duration-300 relative">
        <div className="px-3.5 sm:px-5 h-14 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              handleDismissNow();
              onNavigate('courses');
            }}
            className="text-lg sm:text-xl font-bold tracking-tight text-[var(--cp-text)] whitespace-nowrap shrink-0 font-display focus-visible:outline-2 focus-visible:outline-[var(--cp-accent)] rounded"
          >
            CoursePace
          </motion.button>

          {/* Zone 2: 5 Single-Line Apple-Style Liquid Glass Hover Navigation Controls */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 lg:gap-1.5 text-sm font-medium"
          >
            {navItems.map((item) => {
              const isCurrent =
                activeRoute === item.id ||
                (activeRoute === 'workspace' && item.id === 'courses');
              const isPreviewOpen = openPreview === item.id;

              return (
                <div
                  key={item.id}
                  className="relative"
                  onMouseEnter={() => handleOpenPreview(item.id)}
                  onMouseLeave={handleScheduleClose}
                >
                  <motion.button
                    type="button"
                    data-testid={`nav-${item.id}`}
                    whileTap={{ scale: 0.96 }}
                    onFocus={() => handleOpenPreview(item.id)}
                    onClick={() => {
                      handleDismissNow();
                      onNavigate(item.id);
                    }}
                    aria-current={isCurrent ? 'page' : undefined}
                    aria-expanded={isPreviewOpen}
                    className={`relative isolate px-3 lg:px-3.5 py-1.5 rounded-xl transition-colors duration-200 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--cp-accent)] ${
                      isCurrent
                        ? 'text-[var(--cp-text)] font-semibold'
                        : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                    }`}
                  >
                    {isCurrent && (
                      <motion.span
                        layoutId="headerFloatingActiveBg"
                        transition={{ type: 'spring', stiffness: 390, damping: 32, mass: 0.85 }}
                        className="absolute inset-0 -z-10 pointer-events-none rounded-xl bg-[var(--cp-surface)] border border-[var(--cp-border)] shadow-2xs"
                      />
                    )}
                    <span className="relative z-20 inline-flex items-center gap-1.5">
                      <span>{item.label}</span>
                      {item.id === 'rooms' && activeRoom && (
                        <span
                          aria-label="Live room active"
                          className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"
                        />
                      )}
                    </span>
                  </motion.button>

                  {/* Apple Liquid Glass Hover Dropdown Card */}
                  {isPreviewOpen && (
                    <motion.div
                      data-testid={`header-preview-${item.id}`}
                      initial={{ opacity: 1, y: 4, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.08, ease: [0.22, 1, 0.36, 1] }}
                        onMouseEnter={cancelCloseTimer}
                        onMouseLeave={handleScheduleClose}
                        className="absolute left-1/2 -translate-x-1/2 top-full pt-2.5 z-40"
                      >
                        <div
                          className="rounded-2xl p-3.5 shadow-2xl border border-[var(--cp-border)] w-[320px]"
                          style={{
                            backgroundColor: 'var(--cp-surface)',
                            boxShadow: 'var(--cp-glass-shadow), 0 24px 54px -12px rgba(15, 23, 42, 0.24)',
                          }}
                        >
                          {item.id === 'courses' && (
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between px-1">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--cp-text-subtle)]">
                                  Top {topCourses.length || 3} Courses
                                </span>
                                <span className="text-[11px] font-mono tabular-nums text-[var(--cp-accent-text)]">
                                  {courses.length} total
                                </span>
                              </div>

                              {topCourses.length === 0 ? (
                                <p className="text-xs text-[var(--cp-text-muted)] px-1 py-2">
                                  No courses yet. Create your first structured curriculum.
                                </p>
                              ) : (
                                <div className="space-y-1.5">
                                  {topCourses.map((c) => (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onClick={() => {
                                        handleDismissNow();
                                        onOpenCourse(c.id);
                                      }}
                                      className="w-full text-left p-2.5 rounded-xl bg-[var(--cp-surface-alt)]/55 hover:bg-[var(--cp-surface-alt)]/85 border border-[var(--cp-border-subtle)] hover:border-[var(--cp-accent)]/40 transition-all group/item"
                                    >
                                      <div className="flex items-center justify-between gap-2 text-xs">
                                        <span className="font-semibold text-[var(--cp-text)] truncate">
                                          {c.title}
                                        </span>
                                        <span className="font-mono font-bold tabular-nums text-[var(--cp-accent-text)] shrink-0">
                                          {c.percentComplete}%
                                        </span>
                                      </div>
                                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--cp-surface-alt)] overflow-hidden">
                                        <div
                                          className="h-full rounded-full"
                                          style={{
                                            width: `${c.percentComplete}%`,
                                            background: c.isFinished
                                              ? 'var(--cp-success)'
                                              : 'var(--cp-accent-grad, var(--cp-accent))',
                                          }}
                                        />
                                      </div>
                                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--cp-text-subtle)] tabular-nums">
                                        <span>{c.category}</span>
                                        <span>
                                          {c.isFinished
                                            ? 'Completed'
                                            : `Day ${c.nextDayNumber} of ${c.totalDays} · ${c.dailyPaceMinutes}m`}
                                        </span>
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  handleDismissNow();
                                  onNavigate('courses');
                                }}
                                className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-[var(--cp-accent-text)] hover:bg-[var(--cp-accent-soft)] transition-colors flex items-center justify-between"
                              >
                                <span>Open Full Course Library</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}

                          {item.id === 'today' && (
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between px-1">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--cp-text-subtle)] inline-flex items-center gap-1">
                                  <CalendarCheck className="w-3 h-3 text-[var(--cp-accent-text)]" aria-hidden="true" />
                                  <span>Today&apos;s Queue</span>
                                </span>
                                <span className="text-[11px] font-mono tabular-nums text-[var(--cp-text-muted)]">
                                  {trackerSummary.todayMinutes}/{trackerSummary.dailyGoalMinutes}m
                                </span>
                              </div>

                              {todaysPlanItems.length === 0 ? (
                                <div className="p-3 rounded-xl bg-[var(--cp-surface-alt)]/55 border border-[var(--cp-border-subtle)] text-xs text-[var(--cp-text-muted)] flex items-center gap-2">
                                  <CheckCircle2 className="w-4 h-4 text-[var(--cp-success)] shrink-0" aria-hidden="true" />
                                  <span>All scheduled lessons completed!</span>
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  {todaysPlanItems.map((lesson) => (
                                    <button
                                      key={`${lesson.courseId}-${lesson.moduleId}`}
                                      type="button"
                                      onClick={() => {
                                        handleDismissNow();
                                        onOpenCourse(lesson.courseId);
                                      }}
                                      className="w-full text-left p-2.5 rounded-xl bg-[var(--cp-surface-alt)]/55 hover:bg-[var(--cp-surface-alt)]/85 border border-[var(--cp-border-subtle)] hover:border-[var(--cp-accent)]/40 transition-all"
                                    >
                                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--cp-accent-text)] font-semibold tabular-nums">
                                        <span>Day {lesson.dayNumber} · {lesson.category}</span>
                                        <span className="font-mono">{lesson.durationMinutes}m</span>
                                      </div>
                                      <p className="text-xs font-semibold text-[var(--cp-text)] truncate mt-0.5">
                                        {lesson.title}
                                      </p>
                                      <p className="text-[10px] text-[var(--cp-text-subtle)] truncate mt-0.5 tabular-nums">
                                        {lesson.courseTitle} · {lesson.tasksDone}/{lesson.tasksTotal} tasks
                                      </p>
                                    </button>
                                  ))}
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  handleDismissNow();
                                  onNavigate('today');
                                }}
                                className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-[var(--cp-accent-text)] hover:bg-[var(--cp-accent-soft)] transition-colors flex items-center justify-between"
                              >
                                <span>Open Today&apos;s Plan</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}

                          {item.id === 'tracker' && (
                            <div className="space-y-3">
                              <div className="flex items-center justify-between px-0.5">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--cp-text-subtle)] inline-flex items-center gap-1">
                                  <TrendingUp className="w-3 h-3 text-[var(--cp-accent-text)]" aria-hidden="true" />
                                  <span>Completion Tracker</span>
                                </span>
                                <span className="text-[11px] font-semibold tabular-nums inline-flex items-center gap-1 text-[var(--cp-accent-text)]">
                                  <Flame className="w-3 h-3" aria-hidden="true" />
                                  {trackerSummary.streakDays}d streak
                                </span>
                              </div>

                              <div className="p-3 rounded-xl bg-[var(--cp-surface-alt)]/55 border border-[var(--cp-border-subtle)] flex items-center gap-3.5">
                                <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                                  <svg viewBox="0 0 48 48" className="w-14 h-14 -rotate-90" aria-hidden="true">
                                    <circle
                                      cx="24"
                                      cy="24"
                                      r="20"
                                      fill="none"
                                      stroke="var(--cp-surface-alt)"
                                      strokeWidth="5"
                                    />
                                    <circle
                                      cx="24"
                                      cy="24"
                                      r="20"
                                      fill="none"
                                      stroke="var(--cp-accent)"
                                      strokeWidth="5"
                                      strokeLinecap="round"
                                      strokeDasharray={2 * Math.PI * 20}
                                      strokeDashoffset={
                                        2 *
                                        Math.PI *
                                        20 *
                                        (1 - trackerSummary.overallCompletionPct / 100)
                                      }
                                    />
                                  </svg>
                                  <span
                                    data-testid="tracker-preview-pct"
                                    className="absolute text-xs font-bold font-mono tabular-nums text-[var(--cp-text)]"
                                  >
                                    {trackerSummary.overallCompletionPct}%
                                  </span>
                                </div>

                                <div className="min-w-0 flex-1 space-y-1 tabular-nums">
                                  <p className="text-xs font-bold text-[var(--cp-text)]">
                                    {trackerSummary.overallCompletionPct}% overall completed
                                  </p>
                                  <p className="text-[11px] text-[var(--cp-text-muted)]">
                                    {trackerSummary.completedDays} of {trackerSummary.totalDays} curriculum days
                                  </p>
                                  <div className="h-1.5 w-full rounded-full bg-[var(--cp-surface-alt)] overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${trackerSummary.todayGoalPct}%`,
                                        backgroundColor:
                                          trackerSummary.todayGoalPct >= 100
                                            ? 'var(--cp-success)'
                                            : 'var(--cp-accent)',
                                      }}
                                    />
                                  </div>
                                  <p className="text-[10px] text-[var(--cp-text-subtle)]">
                                    Today: {trackerSummary.todayGoalPct}% ({trackerSummary.todayMinutes}/
                                    {trackerSummary.dailyGoalMinutes}m)
                                  </p>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  handleDismissNow();
                                  onNavigate('tracker');
                                }}
                                className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-[var(--cp-accent-text)] hover:bg-[var(--cp-accent-soft)] transition-colors flex items-center justify-between"
                              >
                                <span>Inspect Analytics &amp; Logs</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}

                          {item.id === 'rooms' && (
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between px-1">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--cp-text-subtle)] inline-flex items-center gap-1">
                                  <Users className="w-3 h-3 text-[var(--cp-accent-text)]" aria-hidden="true" />
                                  <span>Study Together</span>
                                </span>
                                <span className="text-[11px] font-mono tabular-nums text-[var(--cp-accent-text)]">
                                  {activeRoom
                                    ? `${activeRoom.members.length}/${activeRoom.maxMembers} Live`
                                    : 'Max 5 friends'}
                                </span>
                              </div>

                              {activeRoom ? (
                                <div className="p-2.5 rounded-xl bg-[var(--cp-surface-alt)]/60 border border-[var(--cp-border-subtle)] space-y-1.5">
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <span className="font-semibold text-[var(--cp-text)] truncate">
                                      {activeRoom.course.title}
                                    </span>
                                    <span className="font-mono font-bold text-[var(--cp-accent-text)] shrink-0">
                                      {activeRoom.roomCode}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-[var(--cp-text-muted)]">
                                    Synced Day {activeRoom.playback.dayNumber} · {activeRoom.members.map((m) => m.name).join(', ')}
                                  </p>
                                </div>
                              ) : (
                                <div className="p-2.5 rounded-xl bg-[var(--cp-surface-alt)]/55 border border-[var(--cp-border-subtle)] space-y-1">
                                  <p className="text-xs font-semibold text-[var(--cp-text)]">
                                    Co-watch &amp; sync any course live
                                  </p>
                                  <p className="text-[11px] text-[var(--cp-text-muted)] leading-relaxed">
                                    Share a 6-character code with up to 5 friends. Watch the same video, share sprint timers, and save the course together.
                                  </p>
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  handleDismissNow();
                                  onNavigate('rooms');
                                }}
                                className="w-full py-2 px-3 rounded-xl text-xs font-semibold cp-accent-btn flex items-center justify-between"
                              >
                                <span>{activeRoom ? 'Return to Live Room' : 'Open Study Room'}</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}

                          {item.id === 'new' && (
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between px-1">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--cp-text-subtle)] inline-flex items-center gap-1">
                                  <Plus className="w-3 h-3 text-[var(--cp-accent-text)]" aria-hidden="true" />
                                  <span>Direct Course Options</span>
                                </span>
                                <span className="text-[11px] text-[var(--cp-text-subtle)]">
                                  Up to 700h
                                </span>
                              </div>

                              <div className="grid grid-cols-3 gap-1.5">
                                {[
                                  { pace: 15, label: '15m Sprint', detail: 'Quick daily' },
                                  { pace: 60, label: '60m Focus', detail: 'Balanced' },
                                  { pace: 120, label: '120m Deep', detail: 'Fast track' },
                                ].map((opt) => (
                                  <button
                                    key={opt.pace}
                                    type="button"
                                    onClick={() => {
                                      handleDismissNow();
                                      onQuickStartNewPace(opt.pace);
                                    }}
                                    className="p-2 rounded-xl bg-[var(--cp-surface-alt)]/55 hover:bg-[var(--cp-surface-alt)]/85 border border-[var(--cp-border-subtle)] hover:border-[var(--cp-accent)]/45 text-left transition-all"
                                  >
                                    <Clock
                                      className="w-3.5 h-3.5 text-[var(--cp-accent-text)] mb-1"
                                      aria-hidden="true"
                                    />
                                    <p className="text-[11px] font-semibold text-[var(--cp-text)] tabular-nums">
                                      {opt.label}
                                    </p>
                                    <p className="text-[10px] text-[var(--cp-text-subtle)]">
                                      {opt.detail}
                                    </p>
                                  </button>
                                ))}
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  handleDismissNow();
                                  onNavigate('new');
                                }}
                                className="w-full py-2 px-3 rounded-xl text-xs font-semibold cp-accent-btn flex items-center justify-between"
                              >
                                <span>Open Full Course Studio</span>
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                      </div>
                    </motion.div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Zone 3: Sign In + E2EE/Lock + Scroll-Enabled Customize Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            {authLoading ? (
              <span className="text-xs text-[var(--cp-text-muted)] whitespace-nowrap shrink-0">
                Checking account...
              </span>
            ) : !user ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={onSignIn}
                className="px-3.5 sm:px-4 min-h-[40px] md:min-h-0 md:py-1.5 text-xs sm:text-sm font-semibold rounded-xl cp-accent-btn whitespace-nowrap shrink-0 shadow-xs"
              >
                Sign In
              </motion.button>
            ) : null}

            {hasSecurityCode && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={onLockStudioNow}
                data-testid="header-lock-code-btn"
                title="Lock Studio with Security Code"
                aria-label="Lock Studio with Security Code"
                className="px-2.5 min-h-[40px] md:min-h-0 md:py-1.5 text-xs font-medium rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 shadow-2xs"
              >
                <Lock className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
              </motion.button>
            )}

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onOpenSecurity}
              data-testid="header-vault-btn"
              aria-label={
                vaultLocked
                  ? 'Vault locked: unlock end-to-end encryption'
                  : 'End-to-end encryption settings'
              }
              title={
                vaultLocked
                  ? 'Vault locked — click to unlock notes'
                  : vaultMode === 'passphrase'
                  ? 'Zero-Knowledge E2EE Unlocked'
                  : 'AES-256-GCM E2EE Active'
              }
              className={`px-2.5 min-h-[40px] md:min-h-0 md:py-1.5 text-xs font-medium rounded-xl border transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-2xs ${
                vaultLocked
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                  : 'bg-[var(--cp-surface)] border-[var(--cp-border)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
              }`}
            >
              {vaultLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              )}
              <span className="hidden lg:inline">{vaultLocked ? 'Locked' : 'E2EE'}</span>
            </motion.button>

            <div
              className="relative"
              onMouseEnter={() => handleOpenPreview('customize')}
              onMouseLeave={handleScheduleClose}
              onWheel={handleCustomizeWheel}
            >
              <motion.button
                type="button"
                data-testid="header-customize-btn"
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  handleDismissNow();
                  onOpenSettings();
                }}
                aria-label="Open profile and appearance settings (scroll or click)"
                className="group px-3 min-h-[40px] md:min-h-0 md:py-1.5 text-xs sm:text-sm font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl hover:bg-[var(--cp-surface-hover)] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 shadow-2xs"
              >
                {user ? (
                  <span className="w-5 h-5 rounded-full cp-accent-btn text-[11px] font-bold flex items-center justify-center shrink-0">
                    {userInitial}
                  </span>
                ) : (
                  <StudioSlidersGlyph />
                )}
                <span className="hidden sm:inline">{user ? 'Profile' : 'Customize'}</span>
              </motion.button>

              {openPreview === 'customize' && (
                <motion.div
                  data-testid="header-preview-customize"
                  initial={{ opacity: 1, y: 4, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.08, ease: [0.22, 1, 0.36, 1] }}
                    onMouseEnter={cancelCloseTimer}
                    onMouseLeave={handleScheduleClose}
                    onWheel={handleCustomizeWheel}
                    className="hidden md:block absolute right-0 top-full pt-2.5 z-40"
                  >
                    <div
                      className="rounded-2xl p-3.5 shadow-2xl border border-[var(--cp-border)] w-[290px] space-y-2.5"
                      style={{
                        backgroundColor: 'var(--cp-surface)',
                        boxShadow: 'var(--cp-glass-shadow), 0 24px 54px -12px rgba(15, 23, 42, 0.24)',
                      }}
                    >
                      <div className="flex items-center justify-between px-0.5">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--cp-text-subtle)] inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-[var(--cp-accent-text)]" aria-hidden="true" />
                          <span>Studio Quick Mixes</span>
                        </span>
                        <span className="text-[10px] text-[var(--cp-text-subtle)]">
                          Scroll to open all
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        {STUDIO_PRESETS.slice(0, 4).map((preset) => {
                          const active =
                            currentPrefs.theme === preset.patch.theme &&
                            currentPrefs.glassMode === preset.patch.glassMode;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => onQuickUpdatePrefs(preset.patch)}
                              className={`p-2 rounded-xl border text-left flex items-center gap-2 transition-colors ${
                                active
                                  ? 'border-[var(--cp-accent)] bg-[var(--cp-accent-soft)]'
                                  : 'border-[var(--cp-border-subtle)] bg-[var(--cp-surface-alt)]/55 hover:bg-[var(--cp-surface-alt)]/85'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className="w-4 h-4 rounded-md border border-black/15 shrink-0"
                                style={{ background: preset.swatch }}
                              />
                              <span className="text-[11px] font-semibold text-[var(--cp-text)] truncate">
                                {preset.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          handleDismissNow();
                          onOpenSettings();
                        }}
                        className="w-full py-2 px-3 rounded-xl text-xs font-semibold cp-accent-btn flex items-center justify-between"
                      >
                        <span>Open Studio &amp; Security</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                  </div>
                </motion.div>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

interface MobileBottomNavProps {
  activeRoute: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
  activeRoom: RoomPublicState | null;
}

export function MobileBottomNav({ activeRoute, onNavigate, activeRoom }: MobileBottomNavProps) {
  const mobileItems: {
    id: Exclude<ActiveRoute, 'workspace'>;
    label: string;
    icon: typeof BookOpen;
  }[] = [
    { id: 'courses', label: 'Courses', icon: BookOpen },
    { id: 'today', label: 'Plan', icon: CalendarCheck },
    { id: 'tracker', label: 'Tracker', icon: TrendingUp },
    { id: 'rooms', label: 'Room', icon: Users },
    { id: 'new', label: 'New', icon: PlusCircle },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      data-testid="mobile-bottom-nav"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--cp-surface)]/95 backdrop-blur-xl border-t border-[var(--cp-border)] shadow-[0_-6px_24px_-8px_rgba(15,23,42,0.14)] px-1.5 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))]"
    >
      <div className="grid grid-cols-5 gap-1 max-w-[540px] mx-auto">
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const isCurrent =
            activeRoute === item.id ||
            (activeRoute === 'workspace' && item.id === 'courses');

          return (
            <motion.button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              whileTap={{ scale: 0.94 }}
              onClick={() => onNavigate(item.id)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`relative isolate min-h-[50px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cp-accent)] ${
                isCurrent
                  ? 'text-[var(--cp-accent-text)] font-semibold'
                  : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] font-medium'
              }`}
            >
              {isCurrent && (
                <motion.span
                  layoutId="mobileBottomNavBg"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 -z-10 pointer-events-none rounded-xl bg-[var(--cp-accent-soft)] border border-[var(--cp-accent)]/25"
                />
              )}
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                {item.id === 'rooms' && activeRoom && (
                  <span
                    aria-label="Live room active"
                    className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full bg-emerald-500 animate-pulse"
                  />
                )}
              </span>
              <span className="text-[11px] leading-none tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}

