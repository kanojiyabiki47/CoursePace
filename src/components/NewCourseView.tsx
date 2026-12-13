import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Calendar, ChevronDown, Clock, ListTree, Loader2, Search } from 'lucide-react';
import type { Course, CourseModule } from '../types/course';
import type { AnimatedBgStyleId } from '../utils/theme';
import {
  MAX_COURSE_DAYS,
  MAX_VIDEO_HOURS,
  MAX_VIDEO_MINUTES,
  PLAYBACK_SPEED_OPTIONS,
  buildChapterAlignedSlices,
  buildDayTimeSlices,
  computeEffectiveVideoPaceMinutes,
  estimateCompletionDate,
  formatMinutesToDuration,
  formatSecondsToTimestamp,
  getLocalDateIso,
  parseYouTubeChaptersText,
  parseYouTubeUrl,
  safeYouTubeThumbnailUrl,
  type ChapterAlignedSlice,
  type YouTubeChapter,
} from '../utils/courseMath';
import { secureApiFetch } from '../utils/authFetch';
import { CourseThumbnail } from './CourseThumbnail';
import { LoadingPage } from './LoadingPage';
import { SmoothSlider } from './SmoothSlider';
import { VideoSpreadPreview } from './VideoSpreadPreview';

interface NewCourseViewProps {
  initialUrl?: string;
  initialPaceMinutes?: number;
  initialPlaybackSpeed?: number;
  animatedBackground?: boolean;
  animatedBgStyle?: AnimatedBgStyleId;
  onCancel: () => void;
  onCreateCourse: (course: Course, modules: CourseModule[]) => Promise<void>;
}

export function NewCourseView({
  initialUrl = '',
  initialPaceMinutes = 60,
  initialPlaybackSpeed = 1,
  animatedBackground = true,
  animatedBgStyle = 'aurora',
  onCancel,
  onCreateCourse,
}: NewCourseViewProps) {
  const [youtubeUrl, setYoutubeUrl] = useState(initialUrl);
  const [title, setTitle] = useState('');
  const [channelName, setChannelName] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [durationHours, setDurationHours] = useState(12);
  const [durationMinutesExtra, setDurationMinutesExtra] = useState(0);
  const [dailyPaceMinutes, setDailyPaceMinutes] = useState(initialPaceMinutes);
  const [playbackSpeed, setPlaybackSpeed] = useState(initialPlaybackSpeed);
  const [focusGoal, setFocusGoal] = useState('');

  const [chaptersText, setChaptersText] = useState('');
  const [alignChapters, setAlignChapters] = useState(true);
  const [showChaptersBox, setShowChaptersBox] = useState(false);

  const [inspecting, setInspecting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [inspectNotice, setInspectNotice] = useState('');

  useEffect(() => {
    setDailyPaceMinutes(initialPaceMinutes);
  }, [initialPaceMinutes]);

  useEffect(() => {
    setPlaybackSpeed(initialPlaybackSpeed);
  }, [initialPlaybackSpeed]);

  useEffect(() => {
    if (initialUrl) {
      setYoutubeUrl(initialUrl);
      void handleInspectLink(initialUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  const totalMinutes = Math.min(
    MAX_VIDEO_MINUTES,
    Math.max(15, durationHours * 60 + durationMinutesExtra)
  );
  const effectiveVideoPaceMinutes = computeEffectiveVideoPaceMinutes(
    dailyPaceMinutes,
    playbackSpeed
  );
  const parsedChapters = parseYouTubeChaptersText(chaptersText, totalMinutes);
  const hasChapterAlignment = alignChapters && parsedChapters.length >= 2;
  const previewSlices: ChapterAlignedSlice[] = hasChapterAlignment
    ? buildChapterAlignedSlices(
        totalMinutes,
        effectiveVideoPaceMinutes,
        parsedChapters,
        MAX_COURSE_DAYS
      )
    : buildDayTimeSlices(totalMinutes, effectiveVideoPaceMinutes, MAX_COURSE_DAYS).map((s) => ({
        ...s,
        includedChapters: [],
      }));
  const todayIso = getLocalDateIso();
  const estimatedFinish = estimateCompletionDate(totalMinutes, effectiveVideoPaceMinutes, todayIso);

  async function handleInspectLink(urlToInspect = youtubeUrl) {
    const parsed = parseYouTubeUrl(urlToInspect);
    if (!parsed.valid) {
      setErrorMessage(parsed.error || 'Please enter a valid YouTube link.');
      return;
    }

    setErrorMessage('');
    setInspectNotice('');
    setInspecting(true);

    try {
      const res = await secureApiFetch('/api/youtube/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlToInspect }),
      });
      const data = (await res.json()) as {
        error?: string;
        title?: string;
        channelName?: string;
        thumbnailUrl?: string;
        detectedDurationMinutes?: number | null;
        chapters?: YouTubeChapter[];
      };

      if (!res.ok) {
        setErrorMessage(data.error || 'Could not inspect that YouTube link.');
        return;
      }

      if (data.title) setTitle(data.title);
      if (data.channelName) setChannelName(data.channelName);
      if (data.thumbnailUrl) setThumbnailUrl(safeYouTubeThumbnailUrl(data.thumbnailUrl));

      const detectedChapters = Array.isArray(data.chapters) ? data.chapters : [];
      if (detectedChapters.length >= 2) {
        setChaptersText(
          detectedChapters
            .map((ch) => `${formatSecondsToTimestamp(ch.startSeconds)} ${ch.title}`)
            .join('\n')
        );
        setShowChaptersBox(true);
      }

      if (data.detectedDurationMinutes && data.detectedDurationMinutes >= 10) {
        const clampedMins = Math.min(MAX_VIDEO_MINUTES, data.detectedDurationMinutes);
        setDurationHours(Math.floor(clampedMins / 60));
        setDurationMinutesExtra(clampedMins % 60);
        setInspectNotice(
          `Detected video length: ${formatMinutesToDuration(data.detectedDurationMinutes)}${
            detectedChapters.length >= 2
              ? ` · ${detectedChapters.length} chapters extracted`
              : ''
          }.`
        );
      } else {
        setInspectNotice(
          detectedChapters.length >= 2
            ? `Loaded video details and ${detectedChapters.length} chapters. Confirm total duration below.`
            : 'Video details loaded. Set the total video length below if your video is multi-hour.'
        );
      }
    } catch {
      setErrorMessage('Network error while checking YouTube link. Please try again.');
    } finally {
      setInspecting(false);
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseYouTubeUrl(youtubeUrl);
    if (!parsed.valid) {
      setErrorMessage(parsed.error || 'Please provide a valid YouTube link.');
      return;
    }

    if (totalMinutes < 10) {
      setErrorMessage('Video length should be at least 10 minutes.');
      return;
    }

    setErrorMessage('');
    setGenerating(true);

    try {
      const res = await secureApiFetch('/api/courses/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          youtubeUrl: youtubeUrl.trim(),
          title: title.trim(),
          channelName: channelName.trim(),
          thumbnailUrl: thumbnailUrl.trim(),
          totalDurationMinutes: totalMinutes,
          dailyPaceMinutes: effectiveVideoPaceMinutes,
          focusGoal: focusGoal.trim(),
          chapters: parsedChapters,
          alignChapters,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        course?: Course;
        modules?: CourseModule[];
      };

      if (!res.ok || !data.course || !data.modules) {
        setErrorMessage(
          data.error || 'Unable to generate your daily course right now. Please try again.'
        );
        return;
      }

      try {
        await onCreateCourse(data.course, data.modules);
      } catch (saveErr) {
        const msg =
          saveErr instanceof Error && saveErr.message
            ? saveErr.message
            : 'Could not save the generated course.';
        setErrorMessage(msg);
      }
    } catch {
      setErrorMessage('Network error while contacting the course generator. Please try again.');
    } finally {
      setGenerating(false);
    }
  }

  const paceOptions = [30, 45, 60, 75, 90, 120];
  const durationPresets = [
    { label: '2h', hours: 2 },
    { label: '35h', hours: 35 },
    { label: '100h', hours: 100 },
    { label: '350h', hours: 350 },
    { label: '700h', hours: 700 },
  ];

  return (
    <div className="max-w-[1140px] mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-4 sm:space-y-5">
      <button
        type="button"
        onClick={onCancel}
        disabled={generating}
        className="inline-flex items-center gap-2 text-sm font-medium text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] disabled:opacity-50 transition-colors min-h-[40px]"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Back to Courses</span>
      </button>

      {generating ? (
        <LoadingPage
          key="course-building-loader"
          mode="building"
          courseTitle={title.trim()}
          dailyPaceMinutes={dailyPaceMinutes}
          animatedBackground={animatedBackground}
          animatedBgStyle={animatedBgStyle}
        />
      ) : (
        <motion.div
          key="course-builder-form"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="cp-card rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12"
        >
            {/* Left: Form Inputs */}
            <form
              onSubmit={handleGenerate}
              className="lg:col-span-7 p-4 sm:p-8 space-y-5 sm:space-y-6 lg:border-r lg:border-[var(--cp-border-subtle)]"
              noValidate
            >
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-[var(--cp-text)]">
              Create Daily Course from YouTube
            </h1>
            <p className="text-sm text-[var(--cp-text-muted)]">
              Paste a video or playlist link and dial in your daily pace. Preview updates live.
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="course-youtube-url"
              className="block text-sm font-semibold text-[var(--cp-text)]"
            >
              YouTube Video or Playlist Link
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="course-youtube-url"
                type="url"
                value={youtubeUrl}
                onChange={(e) => {
                  const next = e.target.value;
                  setYoutubeUrl(next);
                  if (errorMessage) setErrorMessage('');
                  if (inspectNotice) setInspectNotice('');
                  if (!next.trim()) setThumbnailUrl('');
                }}
                placeholder="https://www.youtube.com/watch?v=..."
                className="flex-1 min-w-0 px-4 py-2.5 text-sm bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)] focus:bg-[var(--cp-surface)]"
              />
              <button
                type="button"
                onClick={() => void handleInspectLink()}
                disabled={inspecting || generating}
                className="px-4 py-2.5 text-sm font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl hover:opacity-90 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                {inspecting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{inspecting ? 'Checking...' : 'Fetch Video Info'}</span>
              </button>
            </div>
            {inspectNotice && (
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {inspectNotice}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
            <div className="aspect-video rounded-xl overflow-hidden border border-[var(--cp-border)] bg-[var(--cp-surface-alt)]">
              <CourseThumbnail
                src={thumbnailUrl}
                alt={title || 'Course thumbnail preview'}
                category="YouTube Video"
                youtubeVideoId={parseYouTubeUrl(youtubeUrl).videoId || undefined}
              />
            </div>

            <div className="sm:col-span-2 space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="course-title"
                  className="block text-xs font-medium text-[var(--cp-text)]"
                >
                  Course Title
                </label>
                <input
                  id="course-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Python & FastAPI 100-Hour Bootcamp"
                  maxLength={180}
                  className="w-full px-3.5 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="course-channel"
                    className="block text-xs font-medium text-[var(--cp-text)]"
                  >
                    Instructor / Channel
                  </label>
                  <input
                    id="course-channel"
                    type="text"
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    placeholder="e.g., freeCodeCamp.org"
                    maxLength={120}
                    className="w-full px-3.5 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="course-goal"
                    className="block text-xs font-medium text-[var(--cp-text)]"
                  >
                    Your Goal (optional)
                  </label>
                  <input
                    id="course-goal"
                    type="text"
                    value={focusGoal}
                    onChange={(e) => setFocusGoal(e.target.value)}
                    placeholder="e.g., Portfolio projects"
                    maxLength={250}
                    className="w-full px-3.5 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4 pt-2 border-t border-[var(--cp-border-subtle)]">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="text-sm font-semibold text-[var(--cp-text)]">
                    Total Video Length
                  </label>
                  <span className="ml-2 text-[11px] text-[var(--cp-text-subtle)]">
                    Up to {MAX_VIDEO_HOURS} hours
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--cp-surface-alt)] rounded-xl">
                  {durationPresets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      data-testid={`duration-preset-${preset.label}`}
                      onClick={() => {
                        setDurationHours(preset.hours);
                        setDurationMinutesExtra(0);
                      }}
                      className={`px-2.5 min-h-[34px] sm:min-h-0 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                        durationHours === preset.hours && durationMinutesExtra === 0
                          ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] shadow-2xs'
                          : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <span className="text-[11px] font-mono text-[var(--cp-text-subtle)] tabular-nums shrink-0">
                  1h
                </span>
                <SmoothSlider
                  id="duration-hours-range"
                  min={1}
                  max={100}
                  step={1}
                  value={Math.min(100, Math.max(1, durationHours))}
                  onChange={(hrs) => {
                    setDurationHours(hrs);
                    setDurationMinutesExtra(0);
                  }}
                  ariaLabel="Quick video length slider (1 to 100 hours)"
                  unit="h"
                  ticks={[1, 35, 100]}
                  className="flex-1"
                />
                <span className="text-[11px] font-mono text-[var(--cp-text-subtle)] tabular-nums shrink-0">
                  100h
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="duration-hours"
                    className="block text-xs text-[var(--cp-text-muted)] mb-1"
                  >
                    Hours (0–{MAX_VIDEO_HOURS})
                  </label>
                  <input
                    id="duration-hours"
                    type="number"
                    min={0}
                    max={MAX_VIDEO_HOURS}
                    value={durationHours}
                    onChange={(e) => {
                      const nextH = Math.max(
                        0,
                        Math.min(MAX_VIDEO_HOURS, Number(e.target.value) || 0)
                      );
                      setDurationHours(nextH);
                      if (nextH >= MAX_VIDEO_HOURS) {
                        setDurationMinutesExtra(0);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl tabular-nums text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="duration-mins"
                    className="block text-xs text-[var(--cp-text-muted)] mb-1"
                  >
                    Minutes
                  </label>
                  <input
                    id="duration-mins"
                    type="number"
                    min={0}
                    max={durationHours >= MAX_VIDEO_HOURS ? 0 : 59}
                    disabled={durationHours >= MAX_VIDEO_HOURS}
                    value={durationHours >= MAX_VIDEO_HOURS ? 0 : durationMinutesExtra}
                    onChange={(e) =>
                      setDurationMinutesExtra(
                        Math.max(0, Math.min(59, Number(e.target.value) || 0))
                      )
                    }
                    className="w-full px-3.5 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl tabular-nums text-[var(--cp-text)] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="block text-sm font-semibold text-[var(--cp-text)]">
                Daily Study Pace
              </label>
              <div className="grid grid-cols-3 gap-2">
                {paceOptions.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDailyPaceMinutes(mins)}
                    className={`py-2 px-3 text-xs sm:text-sm font-medium rounded-xl border transition-colors tabular-nums whitespace-nowrap ${
                      dailyPaceMinutes === mins
                        ? 'bg-[var(--cp-accent)] text-[var(--cp-accent-fg)] border-[var(--cp-accent)]'
                        : 'bg-[var(--cp-surface)] text-[var(--cp-text-muted)] border-[var(--cp-border)] hover:text-[var(--cp-text)]'
                    }`}
                  >
                    {mins} min/day
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-sm font-semibold text-[var(--cp-text)]">
                  Playback Speed
                </label>
                <span
                  data-testid="newcourse-effective-pace"
                  className="text-xs text-[var(--cp-text-muted)] tabular-nums"
                >
                  {playbackSpeed > 1
                    ? `${dailyPaceMinutes}m study @ ${playbackSpeed}x = ${effectiveVideoPaceMinutes}m video/day`
                    : `${dailyPaceMinutes}m video/day at normal speed`}
                </span>
              </div>
              <div
                role="group"
                aria-label="Video playback speed"
                className="grid grid-cols-4 gap-2"
              >
                {PLAYBACK_SPEED_OPTIONS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    data-testid={`speed-preset-${spd}x`}
                    onClick={() => setPlaybackSpeed(spd)}
                    aria-pressed={playbackSpeed === spd}
                    className={`py-2 px-3 text-xs sm:text-sm font-medium rounded-xl border transition-colors tabular-nums whitespace-nowrap ${
                      playbackSpeed === spd
                        ? 'bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] border-[var(--cp-accent)] font-semibold'
                        : 'bg-[var(--cp-surface)] text-[var(--cp-text-muted)] border-[var(--cp-border)] hover:text-[var(--cp-text)]'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>

            {/* YouTube Chapters Auto-Splitting */}
            <div className="pt-2 border-t border-[var(--cp-border-subtle)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowChaptersBox((v) => !v)}
                  aria-expanded={showChaptersBox}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--cp-text)] hover:text-[var(--cp-accent-text)] transition-colors"
                >
                  <ListTree className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                  <span>
                    YouTube Chapters & Auto-Split
                    {parsedChapters.length >= 2 ? ` · ${parsedChapters.length} chapters` : ''}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showChaptersBox ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <label className="inline-flex items-center gap-2 text-xs text-[var(--cp-text-muted)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={alignChapters}
                    onChange={(e) => setAlignChapters(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-[var(--cp-accent)]"
                  />
                  <span>Split on chapter boundaries</span>
                </label>
              </div>

              {showChaptersBox && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="course-chapters-input"
                    className="block text-xs text-[var(--cp-text-muted)]"
                  >
                    Auto-detected from YouTube when available, or paste timestamps from any video
                    description:
                  </label>
                  <textarea
                    id="course-chapters-input"
                    rows={4}
                    value={chaptersText}
                    onChange={(e) => setChaptersText(e.target.value)}
                    placeholder={`00:00 Course Introduction\n28:15 Core Setup & Tooling\n01:05:00 Routing & Data Flow\n01:55:00 Auth & Deployment`}
                    className="w-full p-3 text-xs font-mono bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)] leading-relaxed"
                  />
                </div>
              )}
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-4 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl text-sm text-red-700 dark:text-red-300 font-medium"
            >
              {errorMessage}
            </div>
          )}

          {generating && (
            <p className="text-xs text-[var(--cp-text-subtle)] text-right">
              Organizing daily timestamps, tasks, flashcards, and quizzes—usually 5–15 seconds.
            </p>
          )}

          {/* Mobile Live Schedule Strip */}
          <div className="lg:hidden rounded-xl bg-[var(--cp-surface-alt)]/75 border border-[var(--cp-border-subtle)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs tabular-nums">
            <span className="font-semibold text-[var(--cp-text)]">
              {previewSlices.length} calm days ({formatMinutesToDuration(totalMinutes)})
            </span>
            <span className="text-[var(--cp-accent-text)] font-medium">
              Est. {estimatedFinish}
            </span>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={generating}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl hover:bg-[var(--cp-surface-hover)] transition-colors"
            >
              Cancel
            </button>
            <motion.button
              type="submit"
              whileTap={{ scale: 0.98 }}
              disabled={generating}
              className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 text-sm font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] disabled:opacity-70 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {generating && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{generating ? 'Building Daily Curriculum...' : 'Create Daily Course'}</span>
            </motion.button>
          </div>
        </form>

        {/* Right: Live Day-Split Preview */}
        <aside
          aria-label="Live day schedule preview"
          className="lg:col-span-5 bg-[var(--cp-surface-alt)]/50 p-4 sm:p-8 flex flex-col justify-between space-y-5 border-t lg:border-t-0 border-[var(--cp-border-subtle)]"
        >
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold tracking-wider uppercase text-[var(--cp-accent-text)]">
                Live Schedule Preview
              </p>
              <h2 className="text-lg font-bold text-[var(--cp-text)]">
                {previewSlices.length} Daily Video Slices
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--cp-text-muted)] tabular-nums pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                  <span>{formatMinutesToDuration(totalMinutes)} total</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[var(--cp-text-subtle)]" aria-hidden="true" />
                  <span>Est. finish {estimatedFinish}</span>
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--cp-surface)] border border-[var(--cp-border)]">
              <VideoSpreadPreview
                totalMinutes={totalMinutes}
                dailyPaceMinutes={effectiveVideoPaceMinutes}
                slices={previewSlices}
                maxSegments={26}
              />
            </div>

            <div className="bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--cp-border-subtle)] flex items-center justify-between text-xs font-medium text-[var(--cp-text-subtle)] tabular-nums">
                <span>
                  {hasChapterAlignment ? 'Chapter-Aligned Breakdown' : 'Daily Timestamp Breakdown'}
                </span>
                <span>
                  {effectiveVideoPaceMinutes}m video/day
                  {playbackSpeed > 1 ? ` (${playbackSpeed}x)` : ''}
                </span>
              </div>

              <div className="max-h-[420px] overflow-y-auto divide-y divide-[var(--cp-border-subtle)]">
                {previewSlices.slice(0, 60).map((slice) => (
                  <div
                    key={slice.dayNumber}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] font-semibold flex items-center justify-center shrink-0 tabular-nums text-[11px]">
                        {slice.dayNumber}
                      </span>
                      <span className="font-medium text-[var(--cp-text)] truncate">
                        {slice.chapterTitle || `Day ${slice.dayNumber} Lesson Slice`}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[var(--cp-text-subtle)] font-mono tabular-nums shrink-0">
                      <span>
                        {formatSecondsToTimestamp(slice.startSeconds)}–
                        {formatSecondsToTimestamp(slice.endSeconds)}
                      </span>
                    </div>
                  </div>
                ))}
                {previewSlices.length > 60 && (
                  <div className="px-4 py-3 text-[11px] text-center text-[var(--cp-text-muted)] bg-[var(--cp-surface-alt)]/35 tabular-nums">
                    Showing first 60 of {previewSlices.length} daily slices · All{' '}
                    {previewSlices.length} days will be generated
                  </div>
                )}
              </div>
            </div>
          </div>

            <p className="text-xs text-[var(--cp-text-subtle)] leading-relaxed">
              Each day includes its own playable timestamp window, action checklist, formatted study
              notes, timestamp bookmarks, and recall flashcards.
            </p>
          </aside>
        </motion.div>
      )}
    </div>
  );
}
