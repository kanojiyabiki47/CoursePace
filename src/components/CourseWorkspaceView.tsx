import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Layers,
  ListChecks,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Pin,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import type { Course, CourseModule, DailyTask, QuizQuestion } from '../types/course';
import {
  PLAYBACK_SPEED_OPTIONS,
  SNAPSHOT_PIN_TAGS,
  buildCourseGlossary,
  buildSegmentQuickMarkers,
  buildYouTubePlayerCommand,
  computeCourseProgress,
  computeDurationDeltaLabel,
  computeSecondsFromScrubPercent,
  computeSegmentScrubPercent,
  computeTimeSpanComparison,
  estimateCompletionDate,
  extractTimestampBookmarks,
  filterCourseGlossary,
  formatBookmarkLine,
  formatCourseStudyPackMarkdown,
  formatMinutesToDuration,
  formatModuleNotesMarkdown,
  formatSecondsToTimestamp,
  formatTaggedBookmarkLine,
  formatTimeOffsetDelta,
  getLocalDateIso,
  normalizePlaybackSpeed,
  parseTimestampToSeconds,
  parseYouTubePlayerMessage,
  rebalanceCourseSchedule,
  safeExternalHttpsUrl,
  scoreQuizAttempt,
  type SnapshotPinTag,
} from '../utils/courseMath';
import { secureApiFetch } from '../utils/authFetch';
import { isEncryptedPayload } from '../utils/e2ee';
import { FlashcardsDeck } from './FlashcardsDeck';

type WorkspaceTab = 'tasks' | 'notes' | 'summary' | 'flashcards' | 'quiz' | 'playbook' | 'settings';

interface CourseWorkspaceViewProps {
  course: Course;
  modules: CourseModule[];
  dailyGoalMinutes?: number;
  autoPlayTrigger?: number;
  isLoadingModules?: boolean;
  vaultLocked?: boolean;
  onOpenSecurity?: () => void;
  onBack: () => void;
  onUpdateModule: (
    courseId: string,
    moduleId: string,
    updates: Partial<CourseModule>
  ) => Promise<void>;
  onUpdateCoursePace: (courseId: string, newPaceMinutes: number) => Promise<void>;
  onUpdateCourseSummary: (
    courseId: string,
    summaryData: { videoSummary: string; masterStudyNotes: string; nextSteps: string[] }
  ) => Promise<void>;
  onRebalanceCourse: (
    courseId: string,
    newPaceMinutes: number,
    shiftMissedOnly?: boolean
  ) => Promise<void>;
  onLogStudySession: (
    courseId: string,
    courseTitle: string,
    minutes: number,
    tasksCompleted: number
  ) => Promise<void>;
  onDeleteCourse: (courseId: string) => Promise<void>;
}

function renderInlineText(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 text-xs font-mono bg-[var(--cp-surface)] text-[var(--cp-text)] border border-[var(--cp-border)] rounded"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--cp-text)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderFormattedNotes(markdown: string) {
  const lines = markdown.split('\n');
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  lines.forEach((line, idx) => {
    if (line.trim().startsWith('```')) {
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLines = [];
      } else {
        inCodeBlock = false;
        elements.push(
          <pre
            key={`code-${idx}`}
            className="bg-slate-950 text-slate-100 border border-[var(--cp-border)] rounded-xl p-4 text-xs font-mono overflow-x-auto my-3"
          >
            <code>{codeLines.join('\n')}</code>
          </pre>
        );
      }
      return;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      return;
    }

    const trimmed = line.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
      const text = trimmed.replace(/^#{2,3}\s+/, '');
      elements.push(
        <h4 key={`h-${idx}`} className="text-sm font-semibold text-[var(--cp-text)] mt-4 mb-1.5">
          {text}
        </h4>
      );
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      elements.push(
        <li
          key={`li-${idx}`}
          className="text-sm text-[var(--cp-text-muted)] leading-relaxed ml-4 list-disc"
        >
          {renderInlineText(trimmed.slice(2))}
        </li>
      );
    } else {
      elements.push(
        <p key={`p-${idx}`} className="text-sm text-[var(--cp-text-muted)] leading-relaxed my-1.5">
          {renderInlineText(trimmed)}
        </p>
      );
    }
  });

  return <div className="space-y-1">{elements}</div>;
}

export function CourseWorkspaceView({
  course,
  modules,
  dailyGoalMinutes = 60,
  autoPlayTrigger = 0,
  isLoadingModules = false,
  vaultLocked = false,
  onOpenSecurity,
  onBack,
  onUpdateModule,
  onUpdateCoursePace,
  onUpdateCourseSummary,
  onRebalanceCourse,
  onLogStudySession,
  onDeleteCourse,
}: CourseWorkspaceViewProps) {
  const firstPending = modules.find((m) => !m.completed) || modules[0];
  const [selectedModuleId, setSelectedModuleId] = useState<string>(firstPending?.id || '');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('tasks');
  const [dayFilter, setDayFilter] = useState<'all' | 'remaining' | 'completed'>('all');
  const [focusMode, setFocusMode] = useState(false);
  const [compareSpeed, setCompareSpeed] = useState<number>(1);
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);
  const [scrolledPastVideo, setScrolledPastVideo] = useState(false);
  const [miniPlayerDismissed, setMiniPlayerDismissed] = useState(false);
  const [mobileMiniExpanded, setMobileMiniExpanded] = useState(false);

  const activeModule =
    modules.find((m) => m.id === selectedModuleId) ||
    modules.find((m) => !m.completed) ||
    modules[0];
  const [playerStartSeconds, setPlayerStartSeconds] = useState<number>(
    activeModule?.startSeconds || 0
  );
  const [liveTimeSeconds, setLiveTimeSeconds] = useState<number>(
    activeModule?.startSeconds || 0
  );
  const [jumpNotice, setJumpNotice] = useState('');
  const pendingJumpSecondsRef = useRef<number | null>(null);
  const playOnModuleChangeRef = useRef<boolean>(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoAnchorRef = useRef<HTMLDivElement | null>(null);
  const loadedVideoIdRef = useRef<string>('');
  const initialEmbedStartRef = useRef<number>(activeModule?.startSeconds || 0);
  const playerReadyRef = useRef<boolean>(false);
  const pendingSeekRef = useRef<{ seconds: number; autoPlay: boolean } | null>(null);

  if (loadedVideoIdRef.current !== course.youtubeVideoId) {
    loadedVideoIdRef.current = course.youtubeVideoId;
    initialEmbedStartRef.current = activeModule?.startSeconds || 0;
    playerReadyRef.current = false;
    pendingSeekRef.current = null;
  }

  // Task creation state
  const [newTaskText, setNewTaskText] = useState('');

  // Personal notes, 1-click snapshot pin & timestamp bookmark state
  const [notesDraft, setNotesDraft] = useState(activeModule?.personalNotes || '');
  const [notesSavedNotice, setNotesSavedNotice] = useState(false);
  const [bookmarkTimeInput, setBookmarkTimeInput] = useState(
    formatSecondsToTimestamp(activeModule?.startSeconds || 0)
  );
  const [bookmarkNoteInput, setBookmarkNoteInput] = useState('');
  const [snapshotTag, setSnapshotTag] = useState<SnapshotPinTag>('Concept');
  const [snapshotLabelDraft, setSnapshotLabelDraft] = useState('');

  // Quiz state
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  // Enrichment & Full Video Summary state
  const [enriching, setEnriching] = useState(false);
  const [enrichError, setEnrichError] = useState('');
  const [summarizingCourse, setSummarizingCourse] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Quick study log feedback
  const [sessionLoggedMsg, setSessionLoggedMsg] = useState('');

  // Inline lesson focus timer (25 min sprint)
  const SPRINT_SECONDS = 25 * 60;
  const [timerSecondsLeft, setTimerSecondsLeft] = useState(SPRINT_SECONDS);
  const [timerRunning, setTimerRunning] = useState(false);

  // Pace & Catch-Up Rebalance setting
  const [paceDraft, setPaceDraft] = useState(course.dailyPaceMinutes);
  const [rebalancing, setRebalancing] = useState(false);
  const [rebalanceFeedback, setRebalanceFeedback] = useState('');

  // Course-Wide Playbook / Glossary search state
  const [playbookQuery, setPlaybookQuery] = useState('');
  const [playbookFilter, setPlaybookFilter] = useState<'all' | 'concept' | 'bookmark'>('all');

  function sendPlayerCommand(
    func: 'playVideo' | 'pauseVideo' | 'seekTo' | 'setPlaybackRate',
    args: (number | boolean)[] = []
  ) {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const payload = buildYouTubePlayerCommand(func, args);
    try {
      win.postMessage(payload, 'https://www.youtube-nocookie.com');
    } catch {
      // Ignore cross-origin frame errors while iframe initializes
    }
  }

  useEffect(() => {
    function handlePlayerMessage(event: MessageEvent) {
      if (
        event.origin !== 'https://www.youtube-nocookie.com' &&
        event.origin !== 'https://www.youtube.com'
      ) {
        return;
      }
      const parsed = parseYouTubePlayerMessage(event.data);
      if (!parsed) return;
      playerReadyRef.current = true;
      if (parsed.playerState !== undefined) {
        setIsPlayingVideo(parsed.playerState === 1);
      }
      if (parsed.currentTime !== undefined) {
        setLiveTimeSeconds(Math.round(parsed.currentTime));
      }
    }

    window.addEventListener('message', handlePlayerMessage);
    return () => window.removeEventListener('message', handlePlayerMessage);
  }, []);

  useEffect(() => {
    const anchor = videoAnchorRef.current;
    if (!anchor || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const past = !entry.isIntersecting;
        setScrolledPastVideo(past);
        if (!past) {
          setMiniPlayerDismissed(false);
          setMobileMiniExpanded(false);
        }
      },
      { threshold: 0.15, rootMargin: '-56px 0px 0px 0px' }
    );
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [activeModule?.id]);

  useEffect(() => {
    setPaceDraft(course.dailyPaceMinutes);
  }, [course.dailyPaceMinutes]);

  useEffect(() => {
    if (!isPlayingVideo || !activeModule) return;
    const stepMs = Math.max(250, Math.round(1000 / normalizePlaybackSpeed(compareSpeed)));
    const id = window.setInterval(() => {
      setLiveTimeSeconds((prev) => {
        if (prev >= activeModule.endSeconds) return prev;
        return prev + 1;
      });
    }, stepMs);
    return () => window.clearInterval(id);
  }, [isPlayingVideo, compareSpeed, activeModule?.id, activeModule?.endSeconds]);

  useEffect(() => {
    if (activeModule) {
      const targetStart =
        pendingJumpSecondsRef.current !== null
          ? pendingJumpSecondsRef.current
          : activeModule.startSeconds;
      const hadPendingJump = pendingJumpSecondsRef.current !== null;
      const shouldPlay = playOnModuleChangeRef.current || hadPendingJump;
      pendingJumpSecondsRef.current = null;
      playOnModuleChangeRef.current = false;

      setNotesDraft(activeModule.personalNotes || '');
      setNotesSavedNotice(false);
      setPlayerStartSeconds(targetStart);
      setLiveTimeSeconds(targetStart);
      setBookmarkTimeInput(formatSecondsToTimestamp(targetStart));
      setBookmarkNoteInput('');

      if (shouldPlay) {
        if (playerReadyRef.current) {
          sendPlayerCommand('seekTo', [targetStart, true]);
          sendPlayerCommand('setPlaybackRate', [normalizePlaybackSpeed(compareSpeed)]);
          sendPlayerCommand('playVideo');
        } else {
          pendingSeekRef.current = { seconds: targetStart, autoPlay: true };
        }
        setIsPlayingVideo(true);
        setJumpNotice(`Playing Day ${activeModule.dayNumber} at ${formatSecondsToTimestamp(targetStart)}`);
        setTimeout(() => setJumpNotice(''), 2500);
      } else {
        setJumpNotice('');
      }

      setSelectedAnswers({});
      setQuizSubmitted(false);
      setEnrichError('');
      setSessionLoggedMsg('');
    }
  }, [activeModule?.id]);

  useEffect(() => {
    if (!activeModule) return;
    if (vaultLocked || isEncryptedPayload(activeModule.personalNotes)) {
      setNotesDraft('');
    } else {
      setNotesDraft(activeModule.personalNotes || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultLocked]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const currentIndex = activeModule ? modules.findIndex((m) => m.id === activeModule.id) : -1;
  const prevModule = currentIndex > 0 ? modules[currentIndex - 1] : null;
  const nextModule =
    currentIndex >= 0 && currentIndex < modules.length - 1 ? modules[currentIndex + 1] : null;

  useEffect(() => {
    if (!activeModule) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setTimerRunning((r) => !r);
      } else if (e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        setActiveTab('notes');
        setBookmarkTimeInput(formatSecondsToTimestamp(liveTimeSeconds));
        setTimeout(() => {
          const input = document.getElementById('bookmark-note-input') as HTMLInputElement | null;
          input?.focus();
        }, 60);
      } else if (e.key === '[') {
        if (prevModule) {
          e.preventDefault();
          setSelectedModuleId(prevModule.id);
        }
      } else if (e.key === ']') {
        if (nextModule) {
          e.preventDefault();
          setSelectedModuleId(nextModule.id);
        }
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setFocusMode((f) => !f);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModule, liveTimeSeconds, prevModule, nextModule]);

  const progress = computeCourseProgress(modules);
  const todayIso = getLocalDateIso();
  const remainingMinutes = Math.max(0, progress.totalMinutes - progress.completedMinutes);
  const etaDate = estimateCompletionDate(remainingMinutes, course.dailyPaceMinutes, todayIso);

  const filteredModules = modules.filter((m) => {
    if (dayFilter === 'remaining') return !m.completed;
    if (dayFilter === 'completed') return m.completed;
    return true;
  });

  if (!activeModule) {
    return (
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Courses</span>
        </button>
        <div className="mt-6 cp-card rounded-2xl p-8 text-center text-[var(--cp-text-muted)] flex flex-col items-center gap-3">
          {isLoadingModules ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin text-[var(--cp-accent-text)]" aria-hidden="true" />
              <span>Loading daily syllabus and encrypted notes...</span>
            </>
          ) : (
            <span>No daily modules found for this course.</span>
          )}
        </div>
      </div>
    );
  }

  const isPlaylistOnly =
    course.youtubeVideoId.startsWith('PL') && course.youtubeUrl.includes('playlist');
  const embedOrigin =
    typeof window !== 'undefined' && window.location.origin
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';
  const initialEmbedStart = Math.max(0, Math.round(initialEmbedStartRef.current));
  const embedSrc = isPlaylistOnly
    ? `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(course.youtubeVideoId)}&enablejsapi=1&rel=0&modestbranding=1&playsinline=1${embedOrigin}`
    : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(course.youtubeVideoId)}?start=${initialEmbedStart}&enablejsapi=1&rel=0&modestbranding=1&playsinline=1${embedOrigin}`;

  const externalWatchUrl = isPlaylistOnly
    ? safeExternalHttpsUrl(course.youtubeUrl) || 'https://www.youtube.com'
    : `https://www.youtube.com/watch?v=${encodeURIComponent(course.youtubeVideoId)}&t=${Math.max(0, liveTimeSeconds)}s`;

  const elapsedSprintMins = Math.floor((SPRINT_SECONDS - timerSecondsLeft) / 60);
  const timerMm = String(Math.floor(timerSecondsLeft / 60)).padStart(2, '0');
  const timerSs = String(timerSecondsLeft % 60).padStart(2, '0');

  const isNotesLocked = vaultLocked || isEncryptedPayload(activeModule.personalNotes);
  const safeNotesDraft = isNotesLocked ? '' : notesDraft;
  const bookmarks = extractTimestampBookmarks(safeNotesDraft, activeModule.studyNotes);
  const segmentBookmarks = bookmarks.filter(
    (b) => b.seconds >= activeModule.startSeconds && b.seconds <= activeModule.endSeconds
  );
  const scrubPercent = computeSegmentScrubPercent(
    liveTimeSeconds,
    activeModule.startSeconds,
    activeModule.endSeconds
  );
  const quickMarkers = buildSegmentQuickMarkers(
    activeModule.startSeconds,
    activeModule.endSeconds
  );
  const glossaryEntries = buildCourseGlossary(modules);
  const filteredGlossary = filterCourseGlossary(glossaryEntries, playbookQuery, playbookFilter);
  const spanComparison = computeTimeSpanComparison(
    course,
    modules,
    activeModule,
    dailyGoalMinutes
  );
  const selectedSpeedDiff =
    spanComparison.speedComparisons.find((s) => s.speed === normalizePlaybackSpeed(compareSpeed)) ||
    spanComparison.speedComparisons[0];

  const pendingDaysCount = modules.filter((m) => !m.completed).length;
  const rebalancedPreview = rebalanceCourseSchedule(modules, paceDraft);
  const rebalancedPendingCount = rebalancedPreview.filter((m) => !m.completed).length;
  const rebalancedEta = estimateCompletionDate(remainingMinutes, paceDraft, todayIso);

  function handleIframeLoad() {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: 'coursepace-player', channel: 'widget' }),
        'https://www.youtube-nocookie.com'
      );
    } catch {
      // Ignore if cross-origin frame isn't ready yet
    }
    if (pendingSeekRef.current) {
      const { seconds, autoPlay } = pendingSeekRef.current;
      pendingSeekRef.current = null;
      sendPlayerCommand('seekTo', [seconds, true]);
      sendPlayerCommand('setPlaybackRate', [normalizePlaybackSpeed(compareSpeed)]);
      if (autoPlay) {
        sendPlayerCommand('playVideo');
      }
    } else if (autoPlayTrigger > 0 && initialEmbedStart > 0) {
      sendPlayerCommand('setPlaybackRate', [normalizePlaybackSpeed(compareSpeed)]);
    }
  }

  function jumpPlayerTo(seconds: number, autoPlay = true) {
    const clamped = Math.max(0, Math.round(seconds));
    setPlayerStartSeconds(clamped);
    setLiveTimeSeconds(clamped);
    setBookmarkTimeInput(formatSecondsToTimestamp(clamped));
    if (playerReadyRef.current) {
      sendPlayerCommand('seekTo', [clamped, true]);
      sendPlayerCommand('setPlaybackRate', [normalizePlaybackSpeed(compareSpeed)]);
      if (autoPlay) {
        sendPlayerCommand('playVideo');
      }
    } else {
      pendingSeekRef.current = { seconds: clamped, autoPlay };
    }
    if (autoPlay) {
      setIsPlayingVideo(true);
    }
    setJumpNotice(`Jumped video to ${formatSecondsToTimestamp(clamped)}`);
    setTimeout(() => setJumpNotice(''), 2500);
  }

  function handleToggleVideoPlay() {
    if (isPlayingVideo) {
      sendPlayerCommand('pauseVideo');
      setIsPlayingVideo(false);
    } else {
      sendPlayerCommand('seekTo', [liveTimeSeconds, true]);
      sendPlayerCommand('setPlaybackRate', [normalizePlaybackSpeed(compareSpeed)]);
      sendPlayerCommand('playVideo');
      setIsPlayingVideo(true);
    }
  }

  function handleStepVideo(deltaSeconds: number) {
    const minSecs = activeModule.startSeconds;
    const maxSecs = activeModule.endSeconds;
    const target = Math.max(minSecs, Math.min(maxSecs, liveTimeSeconds + deltaSeconds));
    jumpPlayerTo(target, true);
  }

  function handleScrubPercentChange(percent: number) {
    const targetSecs = computeSecondsFromScrubPercent(
      percent,
      activeModule.startSeconds,
      activeModule.endSeconds
    );
    jumpPlayerTo(targetSecs, isPlayingVideo);
  }

  function handleChangePlaybackSpeed(spd: number) {
    const normalized = normalizePlaybackSpeed(spd);
    setCompareSpeed(normalized);
    sendPlayerCommand('setPlaybackRate', [normalized]);
  }

  function selectDayAndPlay(moduleId: string) {
    playOnModuleChangeRef.current = true;
    if (moduleId === activeModule.id) {
      jumpPlayerTo(activeModule.startSeconds, true);
      return;
    }
    setSelectedModuleId(moduleId);
  }

  function handlePlaybookJump(dayNumber: number, seconds: number) {
    const targetMod = modules.find((m) => m.dayNumber === dayNumber);
    if (!targetMod) return;
    if (targetMod.id === activeModule.id) {
      jumpPlayerTo(seconds, true);
    } else {
      pendingJumpSecondsRef.current = Math.max(0, Math.round(seconds));
      playOnModuleChangeRef.current = true;
      setSelectedModuleId(targetMod.id);
    }
  }

  async function handleRunRebalance(shiftMissedOnly: boolean) {
    setRebalancing(true);
    setRebalanceFeedback('');
    try {
      await onRebalanceCourse(course.id, paceDraft, shiftMissedOnly);
      setRebalanceFeedback(
        shiftMissedOnly
          ? 'Schedule gently spread across upcoming days. Completed lessons stayed untouched.'
          : `Remaining lessons rebalanced to ${paceDraft} min/day without losing completed progress.`
      );
    } finally {
      setRebalancing(false);
    }
  }

  async function handleQuickSnapshotPin(e?: React.FormEvent) {
    e?.preventDefault();
    if (isNotesLocked) {
      onOpenSecurity?.();
      return;
    }
    const targetSecs = Math.max(0, Math.round(liveTimeSeconds));
    const line = formatTaggedBookmarkLine(targetSecs, snapshotTag, snapshotLabelDraft);
    const nextNotes = notesDraft.trim() ? `${notesDraft.trim()}\n${line}` : line;
    const truncated = nextNotes.slice(0, 5000);
    setNotesDraft(truncated);
    setSnapshotLabelDraft('');
    await onUpdateModule(course.id, activeModule.id, { personalNotes: truncated });
    setNotesSavedNotice(true);
    setJumpNotice(`Pinned [${snapshotTag}] at ${formatSecondsToTimestamp(targetSecs)}`);
    setTimeout(() => {
      setNotesSavedNotice(false);
      setJumpNotice('');
    }, 2400);
  }

  async function handleAddBookmark(e: React.FormEvent) {
    e.preventDefault();
    if (isNotesLocked) {
      onOpenSecurity?.();
      return;
    }
    const parsedSecs = parseTimestampToSeconds(bookmarkTimeInput);
    const targetSecs = parsedSecs !== null ? parsedSecs : playerStartSeconds;
    const line = formatBookmarkLine(
      targetSecs,
      bookmarkNoteInput.trim() || `Moment at ${formatSecondsToTimestamp(targetSecs)}`
    );
    const nextNotes = notesDraft.trim() ? `${notesDraft.trim()}\n${line}` : line;
    const truncated = nextNotes.slice(0, 5000);
    setNotesDraft(truncated);
    setBookmarkNoteInput('');
    await onUpdateModule(course.id, activeModule.id, { personalNotes: truncated });
    setNotesSavedNotice(true);
    setTimeout(() => setNotesSavedNotice(false), 2000);
  }

  async function handleToggleTask(taskId: string) {
    const updatedTasks: DailyTask[] = activeModule.tasks.map((t) =>
      t.id === taskId ? { ...t, done: !t.done } : t
    );
    const allTasksDone = updatedTasks.length > 0 && updatedTasks.every((t) => t.done);
    await onUpdateModule(course.id, activeModule.id, {
      tasks: updatedTasks,
      completed: allTasksDone ? true : activeModule.completed,
    });
  }

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    const label = newTaskText.trim();
    if (!label || activeModule.tasks.length >= 10) return;
    const updatedTasks: DailyTask[] = [
      ...activeModule.tasks,
      { id: `t_custom_${Date.now()}`, label: label.slice(0, 200), done: false },
    ];
    setNewTaskText('');
    await onUpdateModule(course.id, activeModule.id, { tasks: updatedTasks });
  }

  async function handleToggleDayComplete() {
    const nextCompleted = !activeModule.completed;
    const updatedTasks = nextCompleted
      ? activeModule.tasks.map((t) => ({ ...t, done: true }))
      : activeModule.tasks;
    await onUpdateModule(course.id, activeModule.id, {
      completed: nextCompleted,
      tasks: updatedTasks,
    });
    if (nextCompleted) {
      await onLogStudySession(
        course.id,
        course.title,
        activeModule.durationMinutes,
        activeModule.tasks.length
      );
      setSessionLoggedMsg(`Logged ${activeModule.durationMinutes} min to your Study Tracker.`);
    }
  }

  async function handleLogInlineTimer() {
    const mins = Math.max(1, elapsedSprintMins || 25);
    await onLogStudySession(course.id, course.title, mins, 0);
    setTimerRunning(false);
    setTimerSecondsLeft(SPRINT_SECONDS);
    setSessionLoggedMsg(`Logged ${mins} min focus sprint.`);
  }

  async function handleSaveNotes() {
    if (isNotesLocked) {
      onOpenSecurity?.();
      return;
    }
    await onUpdateModule(course.id, activeModule.id, {
      personalNotes: notesDraft.slice(0, 5000),
    });
    setNotesSavedNotice(true);
    setTimeout(() => setNotesSavedNotice(false), 2500);
  }

  function handleExportMarkdown() {
    const md = formatModuleNotesMarkdown(course.title, {
      ...activeModule,
      personalNotes: notesDraft,
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `day-${activeModule.dayNumber}-notes.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handleSubmitQuiz(e: React.FormEvent) {
    e.preventDefault();
    const result = scoreQuizAttempt(activeModule.quizQuestions, selectedAnswers);
    setQuizSubmitted(true);
    await onUpdateModule(course.id, activeModule.id, {
      quizScore: result.scorePercent,
      quizAttempts: (activeModule.quizAttempts || 0) + 1,
    });
  }

  async function handleEnrichModule() {
    setEnrichError('');
    setEnriching(true);
    try {
      const res = await secureApiFetch('/api/courses/enrich-module', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseTitle: course.title,
          dayNumber: activeModule.dayNumber,
          moduleTitle: activeModule.title,
          summary: activeModule.summary,
          durationMinutes: activeModule.durationMinutes,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        keyConcepts?: string[];
        studyNotes?: string;
        quizQuestions?: QuizQuestion[];
      };
      if (!res.ok) {
        setEnrichError(data.error || 'Could not generate notes and quiz for this day.');
        return;
      }
      await onUpdateModule(course.id, activeModule.id, {
        keyConcepts: data.keyConcepts || activeModule.keyConcepts,
        studyNotes: data.studyNotes || activeModule.studyNotes,
        quizQuestions: data.quizQuestions || activeModule.quizQuestions,
      });
    } catch {
      setEnrichError('Network error while generating notes and quiz.');
    } finally {
      setEnriching(false);
    }
  }

  const collectedPlainNotes = modules
    .map((m) => {
      const note = m.id === activeModule.id && !isNotesLocked ? notesDraft : m.personalNotes;
      if (!note || !note.trim() || isEncryptedPayload(note)) return '';
      return `Day ${m.dayNumber} (${m.title}):\n${note.trim()}`;
    })
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 4000);

  async function handleGenerateVideoSummary() {
    setSummaryError('');
    setSummarizingCourse(true);
    try {
      const res = await secureApiFetch('/api/courses/video-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseTitle: course.title,
          channelName: course.channelName,
          youtubeUrl: course.youtubeUrl,
          totalDurationMinutes: course.totalDurationMinutes,
          moduleOutline: modules.slice(0, 40).map((m) => ({
            dayNumber: m.dayNumber,
            title: m.title,
            summary: m.summary,
          })),
          studentNotes: collectedPlainNotes,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        videoSummary?: string;
        masterStudyNotes?: string;
        nextSteps?: string[];
      };
      if (!res.ok) {
        setSummaryError(data.error || 'Could not generate video summary right now.');
        return;
      }
      await onUpdateCourseSummary(course.id, {
        videoSummary: data.videoSummary || '',
        masterStudyNotes: data.masterStudyNotes || '',
        nextSteps: Array.isArray(data.nextSteps) ? data.nextSteps : [],
      });
    } catch {
      setSummaryError('Network error while summarizing the video.');
    } finally {
      setSummarizingCourse(false);
    }
  }

  function handleExportFullStudyPack() {
    const hydratedModules = modules.map((m) =>
      m.id === activeModule.id && !isNotesLocked ? { ...m, personalNotes: notesDraft } : m
    );
    const md = formatCourseStudyPackMarkdown(course, hydratedModules, {
      includePlainPersonalNotes: !vaultLocked,
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${course.id}-study-pack.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handleCopyStudyPack() {
    const hydratedModules = modules.map((m) =>
      m.id === activeModule.id && !isNotesLocked ? { ...m, personalNotes: notesDraft } : m
    );
    const md = formatCourseStudyPackMarkdown(course, hydratedModules, {
      includePlainPersonalNotes: !vaultLocked,
    });
    try {
      await navigator.clipboard.writeText(md);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      handleExportFullStudyPack();
    }
  }

  const quizGrading = scoreQuizAttempt(activeModule.quizQuestions, selectedAnswers);
  const completedTasksInDay = activeModule.tasks.filter((t) => t.done).length;
  const dayTaskPct =
    activeModule.tasks.length > 0
      ? Math.round((completedTasksInDay / activeModule.tasks.length) * 100)
      : 0;

  return (
    <div className="max-w-[1260px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Frosted Course Overview Header */}
      <div className="pb-5 border-b border-[var(--cp-border-subtle)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Courses</span>
            </button>
            <span className="text-[var(--cp-border)]" aria-hidden="true">
              /
            </span>
            <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--cp-text-subtle)] tabular-nums">
              <span>{course.category}</span>
              <span aria-hidden="true">·</span>
              <span>{formatMinutesToDuration(course.totalDurationMinutes)}</span>
              <span aria-hidden="true">·</span>
              <span>{course.dailyPaceMinutes}m/day</span>
              <span aria-hidden="true">·</span>
              <span>Est. finish {etaDate}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-0.5 bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl p-0.5 shadow-2xs">
              <button
                type="button"
                disabled={!prevModule}
                onClick={() => prevModule && selectDayAndPlay(prevModule.id)}
                aria-label="Previous day"
                className="px-2.5 py-1 text-xs font-medium text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] disabled:opacity-35 rounded-lg transition-colors inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Prev</span>
              </button>
              <span className="text-xs font-semibold text-[var(--cp-text)] px-2 tabular-nums whitespace-nowrap">
                Day {activeModule.dayNumber}/{modules.length}
              </span>
              <button
                type="button"
                disabled={!nextModule}
                onClick={() => nextModule && selectDayAndPlay(nextModule.id)}
                aria-label="Next day"
                className="px-2.5 py-1 text-xs font-medium text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] disabled:opacity-35 rounded-lg transition-colors inline-flex items-center gap-1"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setFocusMode((f) => !f)}
              aria-pressed={focusMode}
              className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs ${
                focusMode
                  ? 'bg-[var(--cp-accent-soft)] border-[var(--cp-accent)] text-[var(--cp-accent-text)]'
                  : 'bg-[var(--cp-surface)] border-[var(--cp-border)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
              }`}
            >
              {focusMode ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Show Time Spans</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Focus View</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--cp-text)] leading-snug">
            {course.title}
          </h1>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <span className="font-semibold text-[var(--cp-text)]">
                {progress.percentComplete}% complete
              </span>
              <span className="text-[var(--cp-text-subtle)]">
                {progress.completedDays} / {progress.totalDays} days · {progress.completedTasks} /{' '}
                {progress.totalTasks} tasks
                {progress.quizzesTaken > 0 ? ` · Quiz avg ${progress.quizAverage}%` : ''}
              </span>
            </div>
            <div
              className="w-full h-1.5 bg-[var(--cp-surface-alt)] rounded-full overflow-hidden"
              role="progressbar"
              aria-valuenow={progress.percentComplete}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Overall course progress"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  progress.completedDays === progress.totalDays ? 'cp-goal-shimmer' : ''
                }`}
                style={{
                  width: `${progress.percentComplete}%`,
                  backgroundColor:
                    progress.completedDays === progress.totalDays
                      ? 'var(--cp-success)'
                      : 'var(--cp-accent)',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Quick Jump Strip (Video & Tools <-> Time Span & Slices) */}
      {!focusMode && (
        <div className="lg:hidden grid grid-cols-2 gap-2" aria-label="Workspace quick jump">
          <button
            type="button"
            onClick={() =>
              videoAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[var(--cp-surface)] border border-[var(--cp-border)] text-xs font-semibold text-[var(--cp-text)] flex items-center justify-between gap-2 shadow-2xs"
          >
            <span className="truncate">Video · Day {activeModule.dayNumber}</span>
            <Play className="w-3.5 h-3.5 text-[var(--cp-accent-text)] shrink-0" aria-hidden="true" />
          </button>
          <a
            href="#time-span-panel"
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[var(--cp-accent-soft)] border border-[var(--cp-accent)]/30 text-xs font-semibold text-[var(--cp-accent-text)] flex items-center justify-between gap-2 shadow-2xs"
          >
            <span className="truncate tabular-nums">
              Time Span · {spanComparison.durationMinutes}m ({modules.length}d)
            </span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      )}

      {/* Main Split Workspace: Left = Video Player & Tools, Right = Time Span & Difference */}
      <div
        className={
          focusMode
            ? 'max-w-[920px] mx-auto space-y-6'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
        }
      >
        {/* Left Main Video Player & Lesson Study Stage */}
        <section
          data-testid="course-player-stage"
          className={focusMode ? 'space-y-6' : 'lg:col-span-7 space-y-6'}
        >
          {/* Embedded Video Slice Card */}
          <div className="cp-card rounded-2xl overflow-hidden">
            <div
              ref={videoAnchorRef}
              className="aspect-video bg-slate-950 relative flex items-center justify-center"
            >
              {scrolledPastVideo && !miniPlayerDismissed && (
                <div className="px-6 text-center space-y-2">
                  <p className="text-xs font-medium text-slate-300">
                    Video docked to floating mini-player while you study below
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      videoAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/15 text-white hover:bg-white/25 transition-colors"
                  >
                    Return Video Here
                  </button>
                </div>
              )}

              <div
                data-testid={
                  scrolledPastVideo && !miniPlayerDismissed
                    ? 'floating-mini-player'
                    : 'inline-video-frame'
                }
                className={
                  scrolledPastVideo && !miniPlayerDismissed
                    ? 'fixed bottom-[70px] left-3 right-3 md:left-auto md:right-6 md:bottom-6 z-40 md:w-[372px] rounded-2xl overflow-hidden shadow-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)]'
                    : 'w-full h-full'
                }
              >
                {scrolledPastVideo && !miniPlayerDismissed && (
                  <div className="px-3 py-2 bg-[var(--cp-surface-alt)] border-b border-[var(--cp-border-subtle)] flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                      <span className="font-semibold text-[var(--cp-text)] truncate tabular-nums">
                        Day {activeModule.dayNumber} · {formatSecondsToTimestamp(liveTimeSeconds)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setMobileMiniExpanded((v) => !v)}
                        aria-expanded={mobileMiniExpanded}
                        className="md:hidden px-2 py-1 rounded-md text-[11px] font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] transition-colors"
                      >
                        {mobileMiniExpanded ? 'Hide Video' : 'Video'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          videoAnchorRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'center',
                          })
                        }
                        aria-label="Expand back to main player"
                        className="px-2 py-1 rounded-md text-[11px] font-medium text-[var(--cp-accent-text)] hover:bg-[var(--cp-surface)] transition-colors inline-flex items-center gap-1"
                      >
                        <Maximize2 className="w-3 h-3" aria-hidden="true" />
                        <span className="hidden sm:inline">Expand</span>
                        <span className="sm:hidden">Top</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMiniPlayerDismissed(true)}
                        aria-label="Close floating mini-player"
                        className="p-1.5 rounded-md text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] hover:bg-[var(--cp-surface)] transition-colors"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}

                <div
                  className={
                    scrolledPastVideo && !miniPlayerDismissed
                      ? mobileMiniExpanded
                        ? 'aspect-video w-full bg-slate-950'
                        : 'h-0 overflow-hidden md:h-auto md:aspect-video w-full bg-slate-950'
                      : 'w-full h-full'
                  }
                >
                  <iframe
                    ref={iframeRef}
                    key={course.youtubeVideoId}
                    src={embedSrc}
                    onLoad={handleIframeLoad}
                    title={`Day ${activeModule.dayNumber}: ${activeModule.title}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>

                {scrolledPastVideo && !miniPlayerDismissed && (
                  <div className="px-3 py-2 bg-[var(--cp-surface)] border-t border-[var(--cp-border-subtle)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Mini-player rewind 15 seconds"
                        onClick={() => handleStepVideo(-15)}
                        className="px-2.5 min-h-[34px] md:min-h-0 py-1 text-[11px] font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-md hover:opacity-90"
                      >
                        -15s
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleVideoPlay}
                        className="px-3 min-h-[34px] md:min-h-0 py-1 text-[11px] font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-md hover:bg-[var(--cp-accent-hover)] inline-flex items-center gap-1"
                      >
                        {isPlayingVideo ? (
                          <>
                            <Pause className="w-3 h-3" aria-hidden="true" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" aria-hidden="true" />
                            <span>Play</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label="Mini-player forward 15 seconds"
                        onClick={() => handleStepVideo(15)}
                        className="px-2.5 min-h-[34px] md:min-h-0 py-1 text-[11px] font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-md hover:opacity-90"
                      >
                        +15s
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleQuickSnapshotPin()}
                      className="px-2.5 min-h-[34px] md:min-h-0 py-1 text-[11px] font-semibold text-[var(--cp-accent-text)] bg-[var(--cp-accent-soft)] rounded-md hover:opacity-90 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Pin className="w-3 h-3" aria-hidden="true" />
                      <span>Pin {formatSecondsToTimestamp(liveTimeSeconds)}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Segment Scrubber & Live Studio Controls */}
            <div className="px-5 sm:px-6 pt-4 pb-3.5 bg-[var(--cp-surface-alt)]/55 border-b border-[var(--cp-border-subtle)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[var(--cp-text)]">
                    Slice Playhead
                  </span>
                  <span
                    data-testid="live-player-time"
                    className="font-mono font-semibold text-[var(--cp-accent-text)] bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] px-2 py-0.5 rounded-md"
                  >
                    {formatSecondsToTimestamp(liveTimeSeconds)}
                  </span>
                  <span className="text-[var(--cp-text-subtle)]">
                    / {formatSecondsToTimestamp(activeModule.endSeconds)}
                  </span>
                </div>
                <span className="text-[var(--cp-text-muted)] font-medium">
                  {Math.round(scrubPercent)}% through Day {activeModule.dayNumber}
                </span>
              </div>

              {/* Interactive Timeline Track with Color-Coded Snapshot Pins */}
              <div className="relative h-6 flex items-center">
                <div className="w-full h-2 rounded-full bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] overflow-hidden relative">
                  <div
                    className="h-full bg-[var(--cp-accent)] transition-[width] duration-150"
                    style={{ width: `${scrubPercent}%` }}
                  />
                </div>
                {segmentBookmarks.slice(0, 8).map((bm) => {
                  const pinPct = computeSegmentScrubPercent(
                    bm.seconds,
                    activeModule.startSeconds,
                    activeModule.endSeconds
                  );
                  const pinTone =
                    bm.tag === 'Code'
                      ? 'bg-emerald-400'
                      : bm.tag === 'Concept'
                      ? 'bg-sky-400'
                      : 'bg-amber-400';
                  return (
                    <button
                      key={bm.id}
                      type="button"
                      title={`${bm.timestampLabel}${bm.tag ? ` [${bm.tag}]` : ''} · ${bm.note}`}
                      aria-label={`Jump to bookmark at ${bm.timestampLabel}: ${bm.note}`}
                      onClick={() => jumpPlayerTo(bm.seconds, true)}
                      style={{ left: `${pinPct}%` }}
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full ${pinTone} border border-slate-900 shadow-xs hover:scale-125 transition-transform z-10`}
                    />
                  );
                })}
                <input
                  type="range"
                  data-testid="segment-scrubber"
                  aria-label="Scrub within active lesson segment"
                  min={0}
                  max={100}
                  step={0.5}
                  value={scrubPercent}
                  onChange={(e) => handleScrubPercentChange(Number(e.target.value))}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                />
              </div>

              {/* Transport Controls, Quick Slice Markers & Synced Speed */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Rewind 15 seconds"
                    onClick={() => handleStepVideo(-15)}
                    className="px-2.5 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg hover:bg-[var(--cp-surface-hover)] transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>-15s</span>
                  </button>
                  <button
                    type="button"
                    data-testid="player-play-toggle"
                    onClick={handleToggleVideoPlay}
                    className="px-3.5 py-1.5 text-xs font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-lg hover:bg-[var(--cp-accent-hover)] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {isPlayingVideo ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Play Slice</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Forward 15 seconds"
                    onClick={() => handleStepVideo(15)}
                    className="px-2.5 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg hover:bg-[var(--cp-surface-hover)] transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>+15s</span>
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* Quick Percent Markers */}
                <div className="flex flex-wrap items-center gap-1 tabular-nums">
                  {quickMarkers.map((marker) => (
                    <button
                      key={marker.percent}
                      type="button"
                      data-testid={`quick-marker-${marker.percent}`}
                      onClick={() => jumpPlayerTo(marker.seconds, true)}
                      title={`Jump to ${marker.timestamp}`}
                      className="px-2 py-1 text-[11px] font-medium text-[var(--cp-text-muted)] bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] rounded-md hover:text-[var(--cp-text)] hover:border-[var(--cp-accent)] transition-colors whitespace-nowrap"
                    >
                      {marker.label}
                    </button>
                  ))}
                </div>

                {/* Synced Playback Speed */}
                <div className="flex items-center gap-1 bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] rounded-lg p-0.5 tabular-nums">
                  {PLAYBACK_SPEED_OPTIONS.map((spd) => {
                    const active = normalizePlaybackSpeed(compareSpeed) === spd;
                    return (
                      <button
                        key={spd}
                        type="button"
                        data-testid={`player-speed-${spd}x`}
                        aria-pressed={active}
                        onClick={() => handleChangePlaybackSpeed(spd)}
                        className={`px-2 py-0.5 text-[11px] rounded-md font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--cp-accent)] text-[var(--cp-accent-fg)] font-semibold'
                            : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                        }`}
                      >
                        {spd}x
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1-Click Timestamp Snapshot Pin Strip */}
              <form
                onSubmit={(e) => void handleQuickSnapshotPin(e)}
                data-testid="snapshot-pin-bar"
                className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--cp-border-subtle)]"
              >
                <div className="flex items-center gap-1 bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] rounded-lg p-0.5">
                  {SNAPSHOT_PIN_TAGS.map((tag) => {
                    const active = snapshotTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        data-testid={`snapshot-tag-${tag.toLowerCase()}`}
                        aria-pressed={active}
                        onClick={() => setSnapshotTag(tag)}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] font-semibold'
                            : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>

                <label htmlFor="snapshot-note-input" className="sr-only">
                  Optional snapshot pin label
                </label>
                <input
                  id="snapshot-note-input"
                  data-testid="snapshot-note-input"
                  type="text"
                  maxLength={120}
                  value={snapshotLabelDraft}
                  onChange={(e) => setSnapshotLabelDraft(e.target.value)}
                  placeholder="Optional label for this moment..."
                  className="flex-1 min-w-[140px] px-2.5 py-1 text-xs bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] rounded-lg text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                />

                <button
                  type="submit"
                  data-testid="quick-snapshot-pin-btn"
                  className="px-3 py-1 text-xs font-semibold text-[var(--cp-accent-text)] bg-[var(--cp-accent-soft)] border border-[var(--cp-accent)]/30 hover:border-[var(--cp-accent)] rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pin {formatSecondsToTimestamp(liveTimeSeconds)}</span>
                </button>
              </form>

              {/* Clickable Segment Bookmarks Strip (when available) */}
              {segmentBookmarks.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5" data-testid="segment-moments-strip">
                  <span className="text-[11px] font-medium text-[var(--cp-text-subtle)] inline-flex items-center gap-1 mr-1">
                    <Bookmark className="w-3 h-3" aria-hidden="true" />
                    <span>Moments:</span>
                  </span>
                  {segmentBookmarks.slice(0, 6).map((bm) => (
                    <button
                      key={`chip-${bm.id}`}
                      type="button"
                      onClick={() => jumpPlayerTo(bm.seconds, true)}
                      className="px-2 py-0.5 text-[11px] font-medium text-[var(--cp-accent-text)] bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] hover:border-[var(--cp-accent)] rounded-md transition-colors inline-flex items-center gap-1.5 max-w-[240px]"
                    >
                      <span className="font-mono tabular-nums">{bm.timestampLabel}</span>
                      {bm.tag && (
                        <span className="px-1 py-0 text-[10px] rounded bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] font-semibold">
                          {bm.tag}
                        </span>
                      )}
                      <span className="truncate text-[var(--cp-text-muted)]">{bm.note}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <p className="text-xs font-medium text-[var(--cp-accent-text)] tabular-nums">
                    Day {activeModule.dayNumber} of {modules.length} · Segment{' '}
                    <span className="font-mono">
                      {formatSecondsToTimestamp(activeModule.startSeconds)} –{' '}
                      {formatSecondsToTimestamp(activeModule.endSeconds)}
                    </span>{' '}
                    ({activeModule.durationMinutes} min)
                  </p>
                  <h2 className="text-xl font-bold text-[var(--cp-text)] leading-snug">
                    {activeModule.title}
                  </h2>
                  <p className="text-sm text-[var(--cp-text-muted)] leading-relaxed">
                    {activeModule.summary}
                  </p>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  animate={activeModule.completed ? { scale: [1, 1.04, 1] } : undefined}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => void handleToggleDayComplete()}
                  className={`px-4 py-2.5 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start ${
                    activeModule.completed
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-[var(--cp-accent)] text-[var(--cp-accent-fg)] hover:bg-[var(--cp-accent-hover)]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>{activeModule.completed ? 'Day Completed' : 'Mark Day Complete'}</span>
                </motion.button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--cp-border-subtle)]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => jumpPlayerTo(activeModule.startSeconds, true)}
                    className="px-3 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-xl hover:opacity-90 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Jump to {formatSecondsToTimestamp(activeModule.startSeconds)}</span>
                  </button>
                  <a
                    href={externalWatchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-xl hover:opacity-90 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open on YouTube</span>
                  </a>
                </div>

                {/* Inline Focus Sprint Timer */}
                <div className="flex items-center gap-2 bg-[var(--cp-surface-alt)] rounded-xl px-3 py-1.5">
                  <Timer className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                  <span className="text-xs font-mono font-semibold text-[var(--cp-text)] tabular-nums">
                    {timerMm}:{timerSs}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTimerRunning((r) => !r)}
                    className="text-xs font-medium text-[var(--cp-accent-text)] hover:underline inline-flex items-center gap-1 px-1"
                  >
                    {timerRunning ? (
                      <>
                        <Pause className="w-3 h-3" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <span>Focus</span>
                    )}
                  </button>
                  {(timerRunning || timerSecondsLeft < SPRINT_SECONDS) && (
                    <button
                      type="button"
                      onClick={() => void handleLogInlineTimer()}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline px-1"
                    >
                      Log
                    </button>
                  )}
                </div>
              </div>

              {(sessionLoggedMsg || jumpNotice) && (
                <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {jumpNotice || sessionLoggedMsg}
                </p>
              )}
            </div>
          </div>

          {/* Workspace Tabs Card (Tasks / Notes & Bookmarks / Flashcards / Quiz / Pace) */}
          <div className="cp-card rounded-2xl overflow-hidden">
            <div
              role="tablist"
              aria-label="Lesson study tools"
              className="flex items-center gap-1 px-4 border-b border-[var(--cp-border-subtle)] overflow-x-auto"
            >
              {(
                [
                  { id: 'tasks', label: 'Daily Tasks', icon: ListChecks },
                  {
                    id: 'notes',
                    label:
                      bookmarks.length > 0
                        ? `Notes (${bookmarks.length})`
                        : 'Study Notes',
                    icon: BookOpen,
                  },
                  { id: 'summary', label: 'Video Summary', icon: FileText },
                  { id: 'flashcards', label: 'Flashcards', icon: Layers },
                  {
                    id: 'quiz',
                    label: `Quiz${activeModule.quizScore >= 0 ? ` (${activeModule.quizScore}%)` : ''}`,
                    icon: ClipboardCheck,
                  },
                  { id: 'playbook', label: 'Playbook', icon: Search },
                  { id: 'settings', label: 'Pace', icon: null },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative px-3.5 py-3.5 text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-[var(--cp-text)] font-semibold'
                        : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                    }`}
                  >
                    {Icon && <Icon className="w-4 h-4" aria-hidden="true" />}
                    <span>{tab.label}</span>
                    {active && (
                      <motion.span
                        layoutId="workspaceTabIndicator"
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        className="absolute bottom-0 left-2 right-2 h-0.5 bg-[var(--cp-accent)] rounded-full"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="p-4 sm:p-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${activeModule.id}-${activeTab}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                >
                  {/* TAB 1: DAILY TASKS */}
                  {activeTab === 'tasks' && (
                    <div className="space-y-5">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-[var(--cp-text)]">
                            Today's Action Checklist
                          </h3>
                          <span className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
                            {completedTasksInDay} of {activeModule.tasks.length} completed ({dayTaskPct}
                            %)
                          </span>
                        </div>
                        <div className="w-full h-1 bg-[var(--cp-surface-alt)] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${dayTaskPct}%`,
                              backgroundColor:
                                dayTaskPct === 100 ? 'var(--cp-success)' : 'var(--cp-accent)',
                            }}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        {activeModule.tasks.map((task) => (
                          <motion.label
                            key={task.id}
                            whileTap={{ scale: 0.99 }}
                            className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                              task.done
                                ? 'bg-emerald-50/80 border-emerald-200 dark:bg-emerald-950/35 dark:border-emerald-800/70'
                                : 'bg-[var(--cp-surface)] border-[var(--cp-border)] hover:bg-[var(--cp-surface-hover)]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={task.done}
                              onChange={() => void handleToggleTask(task.id)}
                              className="mt-0.5 w-4 h-4 rounded border-[var(--cp-border)] accent-[var(--cp-accent)]"
                            />
                            <span
                              className={`text-sm leading-relaxed transition-colors ${
                                task.done
                                  ? 'line-through text-[var(--cp-text-subtle)]'
                                  : 'text-[var(--cp-text)]'
                              }`}
                            >
                              {task.label}
                            </span>
                          </motion.label>
                        ))}
                      </div>

                      {activeModule.tasks.length < 10 && (
                        <form onSubmit={(e) => void handleAddTask(e)} className="flex gap-2 pt-2">
                          <label htmlFor="add-custom-task" className="sr-only">
                            Add a personal study task
                          </label>
                          <input
                            id="add-custom-task"
                            type="text"
                            value={newTaskText}
                            onChange={(e) => setNewTaskText(e.target.value)}
                            placeholder="Add a custom practice task for this lesson..."
                            maxLength={200}
                            className="flex-1 min-w-0 px-3.5 py-2 text-sm bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)] focus:bg-[var(--cp-surface)]"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 text-sm font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-xl hover:opacity-90 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                            <span>Add Task</span>
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {/* TAB 2: STUDY NOTES & CLICKABLE TIMESTAMP BOOKMARKS */}
                  {activeTab === 'notes' && (
                    <div className="space-y-8">
                      {/* Study Guide */}
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="text-base font-semibold text-[var(--cp-text)]">
                              Lesson Study Guide
                            </h3>
                            {activeModule.keyConcepts.length > 0 && (
                              <p className="text-xs text-[var(--cp-text-subtle)] mt-1">
                                Key concepts: {activeModule.keyConcepts.join(' · ')}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={handleExportMarkdown}
                              className="px-3 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl hover:opacity-90 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Export .md</span>
                            </button>

                            {activeModule.quizQuestions.length === 0 && (
                              <button
                                type="button"
                                onClick={() => void handleEnrichModule()}
                                disabled={enriching}
                                className="px-3.5 py-1.5 text-xs font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] disabled:opacity-70 inline-flex items-center gap-2 whitespace-nowrap"
                              >
                                {enriching && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                )}
                                <span>
                                  {enriching ? 'Generating...' : 'Generate Full Notes & Quiz'}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>

                        {enrichError && (
                          <p
                            role="alert"
                            className="text-sm text-red-600 dark:text-red-400 font-medium"
                          >
                            {enrichError}
                          </p>
                        )}

                        <div className="bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)] rounded-2xl p-5">
                          {activeModule.studyNotes ? (
                            renderFormattedNotes(activeModule.studyNotes)
                          ) : (
                            <p className="text-sm text-[var(--cp-text-muted)]">
                              {activeModule.summary}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Clickable Timestamp Bookmarks */}
                      <div className="space-y-3 pt-6 border-t border-[var(--cp-border-subtle)]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-base font-semibold text-[var(--cp-text)]">
                              Timestamp Bookmarks
                            </h3>
                            <p className="text-xs text-[var(--cp-text-subtle)]">
                              Click any saved moment to jump the video player directly there.
                            </p>
                          </div>
                          <span className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
                            {bookmarks.length} saved
                          </span>
                        </div>

                        {bookmarks.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {bookmarks.map((bm) => (
                              <button
                                key={bm.id}
                                type="button"
                                onClick={() => jumpPlayerTo(bm.seconds)}
                                className="px-3 py-1.5 text-xs bg-[var(--cp-surface-alt)] hover:bg-[var(--cp-accent-soft)] border border-[var(--cp-border)] hover:border-[var(--cp-accent)]/40 rounded-xl transition-colors inline-flex items-center gap-2 text-left"
                              >
                                <span className="font-mono font-semibold text-[var(--cp-accent-text)] tabular-nums">
                                  {bm.timestampLabel}
                                </span>
                                <span className="text-[var(--cp-text)] line-clamp-1 max-w-[240px]">
                                  {bm.note}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => void handleAddBookmark(e)}
                          className="flex flex-col sm:flex-row gap-2 pt-1"
                        >
                          <label htmlFor="bookmark-time-input" className="sr-only">
                            Timestamp (MM:SS or HH:MM:SS)
                          </label>
                          <input
                            id="bookmark-time-input"
                            type="text"
                            value={bookmarkTimeInput}
                            onChange={(e) => setBookmarkTimeInput(e.target.value)}
                            placeholder="00:12:40"
                            maxLength={10}
                            className="sm:w-28 px-3 py-2 text-xs font-mono tabular-nums bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                          />
                          <label htmlFor="bookmark-note-input" className="sr-only">
                            Bookmark label
                          </label>
                          <input
                            id="bookmark-note-input"
                            type="text"
                            value={bookmarkNoteInput}
                            onChange={(e) => setBookmarkNoteInput(e.target.value)}
                            placeholder="What happens at this timestamp? (e.g., JWT refresh middleware)"
                            maxLength={140}
                            className="flex-1 min-w-0 px-3.5 py-2 text-xs bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                          />
                          <button
                            type="submit"
                            className="px-3.5 py-2 text-xs font-semibold text-[var(--cp-text)] bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl hover:opacity-90 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <Bookmark className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                            <span>Bookmark Time</span>
                          </button>
                        </form>
                      </div>

                      {/* Personal Notes Editor (End-to-End Encrypted) */}
                      <div className="space-y-3 pt-6 border-t border-[var(--cp-border-subtle)]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <label
                              htmlFor="personal-study-notes"
                              className="text-base font-semibold text-[var(--cp-text)]"
                            >
                              My Personal Notes
                            </label>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                isNotesLocked
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {isNotesLocked ? (
                                <Lock className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                              )}
                              <span>{isNotesLocked ? 'Vault Locked' : 'AES-256 Encrypted'}</span>
                            </span>
                          </div>
                          {!isNotesLocked && (
                            <span className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
                              {notesDraft.length} / 5000 chars
                            </span>
                          )}
                        </div>

                        {isNotesLocked ? (
                          <div className="p-6 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-alt)]/50 text-center space-y-3">
                            <Lock
                              className="w-6 h-6 mx-auto text-amber-600 dark:text-amber-400"
                              aria-hidden="true"
                            />
                            <div className="space-y-1">
                              <p className="text-sm font-semibold text-[var(--cp-text)]">
                                Personal notes are encrypted with your Zero-Knowledge passphrase
                              </p>
                              <p className="text-xs text-[var(--cp-text-muted)] max-w-md mx-auto">
                                Unlock your vault in memory to view, search timestamps, or edit your
                                private notes for Day {activeModule.dayNumber}.
                              </p>
                            </div>
                            {onOpenSecurity && (
                              <button
                                type="button"
                                onClick={onOpenSecurity}
                                className="px-4 py-2 text-xs font-semibold rounded-xl cp-accent-btn inline-flex items-center gap-1.5"
                              >
                                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Unlock Encryption Vault</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <>
                            <textarea
                              id="personal-study-notes"
                              rows={5}
                              maxLength={5000}
                              value={notesDraft}
                              onChange={(e) => setNotesDraft(e.target.value)}
                              placeholder="Write [HH:MM:SS] timestamps, code snippets, or takeaways in your own words..."
                              className="w-full p-3.5 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)] leading-relaxed font-sans"
                            />

                            <div className="flex items-center justify-between gap-3">
                              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                {notesSavedNotice ? 'Encrypted, saved & synced' : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleSaveNotes()}
                                className="px-4 py-2 text-sm font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                              >
                                <Save className="w-4 h-4" aria-hidden="true" />
                                <span>Save Notes</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 3: FULL VIDEO SUMMARY, MASTER NOTES & FURTHER NEXT STEPS */}
                  {activeTab === 'summary' && (
                    <div className="space-y-6" data-testid="video-summary-panel">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <h3 className="text-base font-semibold text-[var(--cp-text)]">
                            Complete Video Summary &amp; Study Pack
                          </h3>
                          <p className="text-xs text-[var(--cp-text-muted)] max-w-xl">
                            An overview of the entire video, consolidated master study notes (folding
                            in your unlocked personal notes), and clear next steps for revision or
                            projects.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopyStudyPack()}
                            className="px-3 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl hover:opacity-90 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            {copiedSummary ? (
                              <Check className="w-3.5 h-3.5 text-[var(--cp-success)]" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{copiedSummary ? 'Copied' : 'Copy Study Sheet'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleExportFullStudyPack}
                            className="px-3 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl hover:opacity-90 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Export Full Pack</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleGenerateVideoSummary()}
                            disabled={summarizingCourse}
                            className="px-3.5 py-1.5 text-xs font-semibold rounded-xl cp-accent-btn disabled:opacity-65 inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            {summarizingCourse ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {summarizingCourse
                                ? 'Summarizing...'
                                : course.videoSummary
                                ? 'Refresh with My Notes'
                                : 'Generate Video Summary'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {summaryError && (
                        <p role="alert" className="text-sm text-red-600 dark:text-red-400 font-medium">
                          {summaryError}
                        </p>
                      )}

                      {!course.videoSummary && !course.masterStudyNotes ? (
                        <div className="p-8 text-center bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)] rounded-2xl space-y-3">
                          <FileText
                            className="w-7 h-7 mx-auto text-[var(--cp-accent-text)]"
                            aria-hidden="true"
                          />
                          <h4 className="text-sm font-semibold text-[var(--cp-text)]">
                            Create a complete summary &amp; study sheet for this video
                          </h4>
                          <p className="text-xs text-[var(--cp-text-muted)] max-w-md mx-auto">
                            Synthesize the full video syllabus and any personal notes you wrote into
                            structured study notes plus a next-step study roadmap.
                          </p>
                          <button
                            type="button"
                            onClick={() => void handleGenerateVideoSummary()}
                            disabled={summarizingCourse}
                            className="px-5 py-2.5 text-xs font-semibold rounded-xl cp-accent-btn disabled:opacity-65 inline-flex items-center gap-2"
                          >
                            {summarizingCourse && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            )}
                            <span>
                              {summarizingCourse ? 'Summarizing Video...' : 'Generate Summary & Study Notes'}
                            </span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-5">
                          {course.videoSummary && (
                            <div className="bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)] rounded-2xl p-5 space-y-2">
                              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-accent-text)]">
                                Entire Video Overview
                              </p>
                              <p className="text-sm text-[var(--cp-text)] leading-relaxed">
                                {course.videoSummary}
                              </p>
                            </div>
                          )}

                          {course.masterStudyNotes && (
                            <div className="bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)] rounded-2xl p-5 space-y-2">
                              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-accent-text)]">
                                Master Study Notes
                              </p>
                              {renderFormattedNotes(course.masterStudyNotes)}
                            </div>
                          )}

                          {Array.isArray(course.nextSteps) && course.nextSteps.length > 0 && (
                            <div className="bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)] rounded-2xl p-5 space-y-3">
                              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cp-accent-text)]">
                                What To Do Next · Further Study Roadmap
                              </p>
                              <ul className="space-y-2">
                                {course.nextSteps.map((step, idx) => (
                                  <li
                                    key={`${idx}-${step.slice(0, 24)}`}
                                    className="flex items-start gap-2.5 text-sm text-[var(--cp-text)]"
                                  >
                                    <span className="font-mono text-xs font-semibold text-[var(--cp-accent-text)] pt-0.5 shrink-0 tabular-nums">
                                      {String(idx + 1).padStart(2, '0')}.
                                    </span>
                                    <span className="leading-relaxed">{step}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 4: CONCEPT FLASHCARDS */}
                  {activeTab === 'flashcards' && (
                    <FlashcardsDeck courseId={course.id} module={activeModule} />
                  )}

                  {/* TAB 4: QUIZ */}
                  {activeTab === 'quiz' && (
                    <div className="space-y-6">
                      {activeModule.quizQuestions.length === 0 ? (
                        <div className="text-center py-8 space-y-4">
                          <h3 className="text-base font-semibold text-[var(--cp-text)]">
                            Quiz not generated for Day {activeModule.dayNumber} yet
                          </h3>
                          <p className="text-sm text-[var(--cp-text-muted)] max-w-md mx-auto">
                            Long multi-week courses generate deep notes and quizzes on demand so your
                            curriculum builds quickly.
                          </p>
                          {enrichError && (
                            <p
                              role="alert"
                              className="text-sm text-red-600 dark:text-red-400 font-medium"
                            >
                              {enrichError}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleEnrichModule()}
                            disabled={enriching}
                            className="px-5 py-2.5 text-sm font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] disabled:opacity-70 inline-flex items-center gap-2"
                          >
                            {enriching && (
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            )}
                            <span>{enriching ? 'Generating Quiz...' : 'Generate Day Quiz'}</span>
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={(e) => void handleSubmitQuiz(e)} className="space-y-6">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-base font-semibold text-[var(--cp-text)]">
                                Day {activeModule.dayNumber} Knowledge Check
                              </h3>
                              <p className="text-xs text-[var(--cp-text-subtle)]">
                                Score 70% or higher to pass this module check.
                              </p>
                            </div>

                            {activeModule.quizScore >= 0 && (
                              <span className="text-xs font-semibold text-[var(--cp-text-muted)] tabular-nums">
                                Best recorded score: {activeModule.quizScore}%
                              </span>
                            )}
                          </div>

                          {quizSubmitted && (
                            <div
                              role="status"
                              className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                                quizGrading.passed
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/45 dark:border-emerald-800 dark:text-emerald-200'
                                  : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/45 dark:border-amber-800 dark:text-amber-200'
                              }`}
                            >
                              <div className="space-y-0.5">
                                <p className="text-sm font-semibold tabular-nums">
                                  {quizGrading.passed ? 'Passed' : 'Needs Review'} ·{' '}
                                  {quizGrading.scorePercent}% ({quizGrading.correctCount} /{' '}
                                  {quizGrading.totalCount} correct)
                                </p>
                                <p className="text-xs">
                                  {quizGrading.passed
                                    ? 'Strong understanding of today’s segment.'
                                    : 'Review the explanations below and retake whenever ready.'}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedAnswers({});
                                  setQuizSubmitted(false);
                                }}
                                className="px-3.5 py-1.5 text-xs font-semibold bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)] inline-flex items-center gap-1.5"
                              >
                                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Retake Quiz</span>
                              </button>
                            </div>
                          )}

                          <div className="space-y-6">
                            {activeModule.quizQuestions.map((q, qIdx) => {
                              const chosen = selectedAnswers[q.id];
                              const isCorrect = chosen === q.correctIndex;
                              return (
                                <fieldset
                                  key={q.id}
                                  className="p-4 border border-[var(--cp-border)] rounded-xl space-y-3"
                                >
                                  <legend className="text-sm font-semibold text-[var(--cp-text)] px-1">
                                    {qIdx + 1}. {q.question}
                                  </legend>

                                  <div className="space-y-2">
                                    {q.options.map((opt, optIdx) => {
                                      const isChecked = chosen === optIdx;
                                      const showCorrectMark =
                                        quizSubmitted && optIdx === q.correctIndex;
                                      const showWrongMark =
                                        quizSubmitted && isChecked && optIdx !== q.correctIndex;

                                      return (
                                        <label
                                          key={optIdx}
                                          className={`flex items-center gap-3 p-3 rounded-xl border text-sm cursor-pointer transition-colors ${
                                            showCorrectMark
                                              ? 'bg-emerald-50 border-emerald-300 text-emerald-950 dark:bg-emerald-950/45 dark:border-emerald-700 dark:text-emerald-200'
                                              : showWrongMark
                                              ? 'bg-red-50 border-red-300 text-red-950 dark:bg-red-950/45 dark:border-red-700 dark:text-red-200'
                                              : isChecked
                                              ? 'bg-[var(--cp-accent-soft)] border-[var(--cp-accent)] text-[var(--cp-text)]'
                                              : 'bg-[var(--cp-surface)] border-[var(--cp-border)] hover:bg-[var(--cp-surface-hover)] text-[var(--cp-text-muted)]'
                                          }`}
                                        >
                                          <input
                                            type="radio"
                                            name={`question-${q.id}`}
                                            checked={isChecked}
                                            disabled={quizSubmitted}
                                            onChange={() =>
                                              setSelectedAnswers((prev) => ({
                                                ...prev,
                                                [q.id]: optIdx,
                                              }))
                                            }
                                            className="w-4 h-4 accent-[var(--cp-accent)]"
                                          />
                                          <span className="flex-1">{opt}</span>
                                          {showCorrectMark && (
                                            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                              Correct
                                            </span>
                                          )}
                                          {showWrongMark && (
                                            <span className="text-xs font-semibold text-red-700 dark:text-red-300">
                                              Incorrect
                                            </span>
                                          )}
                                        </label>
                                      );
                                    })}
                                  </div>

                                  {quizSubmitted && (
                                    <p
                                      className={`text-xs leading-relaxed pt-1 ${
                                        isCorrect
                                          ? 'text-emerald-800 dark:text-emerald-300'
                                          : 'text-[var(--cp-text-muted)]'
                                      }`}
                                    >
                                      <strong>Explanation:</strong> {q.explanation}
                                    </p>
                                  )}
                                </fieldset>
                              );
                            })}
                          </div>

                          {!quizSubmitted && (
                            <div className="flex justify-end">
                              <button
                                type="submit"
                                disabled={
                                  Object.keys(selectedAnswers).length <
                                  activeModule.quizQuestions.length
                                }
                                className="px-5 py-2.5 text-sm font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] disabled:opacity-50 transition-colors"
                              >
                                Submit Answers
                              </button>
                            </div>
                          )}
                        </form>
                      )}
                    </div>
                  )}

                  {/* TAB 5: SEARCHABLE COURSE PLAYBOOK & GLOSSARY */}
                  {activeTab === 'playbook' && (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-base font-semibold text-[var(--cp-text)]">
                            Course Playbook &amp; Glossary
                          </h3>
                          <p className="text-xs text-[var(--cp-text-subtle)]">
                            Search key concepts and timestamp bookmarks across all {modules.length}{' '}
                            days, then jump straight to the exact second.
                          </p>
                        </div>
                        <span className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
                          {filteredGlossary.length} entries
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <div className="relative flex-1 min-w-0">
                          <Search
                            className="w-4 h-4 text-[var(--cp-text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                          <label htmlFor="playbook-search-input" className="sr-only">
                            Search concepts and bookmarks
                          </label>
                          <input
                            id="playbook-search-input"
                            type="search"
                            value={playbookQuery}
                            onChange={(e) => setPlaybookQuery(e.target.value)}
                            placeholder="Search concepts, formulas, bookmarks, or day number..."
                            className="w-full pl-9 pr-3.5 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                          />
                        </div>

                        <div className="flex items-center gap-1 p-1 bg-[var(--cp-surface-alt)] rounded-xl self-start sm:self-auto">
                          {(
                            [
                              { id: 'all', label: 'All' },
                              { id: 'concept', label: 'Concepts' },
                              { id: 'bookmark', label: 'Bookmarks' },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setPlaybookFilter(f.id)}
                              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                                playbookFilter === f.id
                                  ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] shadow-2xs'
                                  : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {filteredGlossary.length === 0 ? (
                        <div className="p-8 text-center bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)] rounded-2xl text-sm text-[var(--cp-text-muted)]">
                          No matching concepts or timestamp bookmarks found.
                        </div>
                      ) : (
                        <div className="max-h-[420px] overflow-y-auto space-y-2.5 pr-1">
                          {filteredGlossary.map((entry) => (
                            <div
                              key={entry.id}
                              className="p-3.5 bg-[var(--cp-surface-alt)] border border-[var(--cp-border-subtle)] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--cp-text-subtle)]">
                                  <span className="font-semibold uppercase tracking-wider text-[11px] text-[var(--cp-accent-text)]">
                                    {entry.type === 'bookmark' ? 'Bookmark' : 'Concept'}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">
                                    Day {entry.dayNumber}: {entry.dayTitle}
                                  </span>
                                </div>
                                <p className="text-sm font-semibold text-[var(--cp-text)]">
                                  {entry.title}
                                </p>
                                <p className="text-xs text-[var(--cp-text-muted)] line-clamp-2">
                                  {entry.detail}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => handlePlaybookJump(entry.dayNumber, entry.jumpSeconds)}
                                className="px-3 py-1.5 text-xs font-semibold text-[var(--cp-accent-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] hover:border-[var(--cp-accent)] rounded-xl transition-colors inline-flex items-center gap-1.5 font-mono tabular-nums whitespace-nowrap shrink-0 self-start sm:self-center"
                              >
                                <span>
                                  Day {entry.dayNumber} · {formatSecondsToTimestamp(entry.jumpSeconds)}
                                </span>
                                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 6: PACE, CATCH-UP REBALANCER & COURSE SETTINGS */}
                  {activeTab === 'settings' && (
                    <div className="space-y-7">
                      <div className="space-y-3">
                        <h3 className="text-base font-semibold text-[var(--cp-text)]">
                          Adjust Daily Study Goal
                        </h3>
                        <p className="text-sm text-[var(--cp-text-muted)]">
                          Choose how many minutes per day you want to commit, then either update the
                          target or rebalance remaining days cleanly.
                        </p>
                        <div className="flex flex-wrap items-center gap-3">
                          <select
                            aria-label="Daily study pace in minutes"
                            value={paceDraft}
                            onChange={(e) => {
                              setPaceDraft(Number(e.target.value));
                              setRebalanceFeedback('');
                            }}
                            className="px-3.5 py-2 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)]"
                          >
                            {[30, 45, 60, 70, 90, 120].map((mins) => (
                              <option key={mins} value={mins}>
                                {mins} minutes / day
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void onUpdateCoursePace(course.id, paceDraft)}
                            className="px-4 py-2 text-sm font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl hover:opacity-90 transition-colors whitespace-nowrap"
                          >
                            Update Target Only
                          </button>
                        </div>
                      </div>

                      {/* Guilt-Free Catch-Up Mode & Rebalancer */}
                      <div className="p-5 bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-2xl space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <CalendarClock
                                className="w-4 h-4 text-[var(--cp-accent-text)]"
                                aria-hidden="true"
                              />
                              <h4 className="text-sm font-semibold text-[var(--cp-text)]">
                                Catch-Up Mode &amp; Schedule Rebalancer
                              </h4>
                            </div>
                            <p className="text-xs text-[var(--cp-text-muted)] leading-relaxed">
                              Fell behind or want a lighter pace? Rebalance only your uncompleted
                              video timestamps while keeping every finished lesson, quiz score, and
                              note intact.
                            </p>
                          </div>
                        </div>

                        {pendingDaysCount > 0 ? (
                          <>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--cp-text-muted)] tabular-nums">
                              <span>
                                Completed days locked:{' '}
                                <strong className="text-[var(--cp-text)]">
                                  {progress.completedDays}
                                </strong>
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                Remaining slices:{' '}
                                <strong className="text-[var(--cp-text)]">
                                  {pendingDaysCount} -&gt; {rebalancedPendingCount}
                                </strong>
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                New finish:{' '}
                                <strong className="text-[var(--cp-text)]">{rebalancedEta}</strong>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5">
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.98 }}
                                disabled={rebalancing}
                                onClick={() => void handleRunRebalance(false)}
                                className="px-4 py-2 text-xs font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] disabled:opacity-60 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                              >
                                {rebalancing && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                )}
                                <span>Rebalance at {paceDraft}m/day</span>
                              </motion.button>

                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.98 }}
                                disabled={rebalancing}
                                onClick={() => void handleRunRebalance(true)}
                                className="px-4 py-2 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl hover:bg-[var(--cp-surface-hover)] disabled:opacity-60 transition-colors whitespace-nowrap"
                              >
                                Lighten Pace &amp; Spread Missed Days
                              </motion.button>
                            </div>
                          </>
                        ) : (
                          <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                            All days in this course are complete — nothing left to rebalance.
                          </p>
                        )}

                        {rebalanceFeedback && (
                          <p
                            role="status"
                            className="text-xs font-medium text-emerald-700 dark:text-emerald-400"
                          >
                            {rebalanceFeedback}
                          </p>
                        )}
                      </div>

                      <div className="pt-6 border-t border-[var(--cp-border)] flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <h4 className="text-sm font-semibold text-[var(--cp-text)]">
                            Remove Course
                          </h4>
                          <p className="text-xs text-[var(--cp-text-subtle)]">
                            Permanently delete this course and its daily modules from your library.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteCourse(course.id)}
                          className="px-4 py-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 dark:text-red-300 dark:bg-red-950/40 dark:border-red-800/70 dark:hover:bg-red-950/60 transition-colors"
                        >
                          Delete Course
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Keyboard Shortcuts Legend */}
          <div
            aria-label="Keyboard shortcuts"
            className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 px-4 py-2.5 text-xs text-[var(--cp-text-subtle)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded text-[var(--cp-text)]">
                Space
              </kbd>
              <span>Focus timer</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded text-[var(--cp-text)]">
                B
              </kbd>
              <span>Quick bookmark</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded text-[var(--cp-text)]">
                [
              </kbd>
              <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded text-[var(--cp-text)]">
                ]
              </kbd>
              <span>Prev / Next day</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 text-[11px] font-mono bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded text-[var(--cp-text)]">
                F
              </kbd>
              <span>Focus view</span>
            </span>
          </div>
        </section>

        {/* Right-Hand Side: Time Span & Difference Comparison Panel */}
        {!focusMode && (
          <aside
            id="time-span-panel"
            aria-label="Time span and difference"
            data-testid="time-span-panel"
            className="lg:col-span-5 cp-card rounded-2xl overflow-hidden lg:sticky lg:top-24 scroll-mt-4"
          >
            <div className="p-4 border-b border-[var(--cp-border-subtle)] space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                    Time Span &amp; Difference
                  </h2>
                  <p className="text-[11px] text-[var(--cp-text-subtle)] tabular-nums">
                    Click any slice to play · Day {activeModule.dayNumber} active
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
                    {progress.completedDays}/{progress.totalDays} done
                  </span>
                  {pendingDaysCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="text-xs font-medium text-[var(--cp-accent-text)] hover:underline whitespace-nowrap"
                    >
                      Catch-Up
                    </button>
                  )}
                </div>
              </div>

              {/* Active Span & Difference Comparison Strip */}
              <div
                data-testid="time-span-difference"
                className="rounded-xl bg-[var(--cp-surface-alt)]/75 border border-[var(--cp-border-subtle)] p-3 space-y-3"
              >
                <div className="grid grid-cols-2 sm:grid-cols-[1.3fr_0.9fr_0.9fr] gap-2 text-xs tabular-nums">
                  <div className="col-span-2 sm:col-span-1 rounded-lg bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] p-2 space-y-0.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--cp-text-subtle)]">
                      Active Span
                    </p>
                    <p className="font-mono font-semibold text-[var(--cp-text)] truncate">
                      {spanComparison.startLabel}–{spanComparison.endLabel}
                    </p>
                    <p className="text-[11px] text-[var(--cp-accent-text)] font-medium">
                      {spanComparison.durationMinutes}m segment
                    </p>
                  </div>

                  <div className="rounded-lg bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] p-2 space-y-0.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--cp-text-subtle)]">
                      Position
                    </p>
                    <p className="font-semibold text-[var(--cp-text)] truncate">
                      {formatMinutesToDuration(spanComparison.watchedBeforeMinutes)} in
                    </p>
                    <p className="text-[11px] text-[var(--cp-text-muted)] truncate">
                      {formatMinutesToDuration(spanComparison.remainingAfterMinutes)} left
                    </p>
                  </div>

                  <div className="rounded-lg bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] p-2 space-y-0.5">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--cp-text-subtle)]">
                      Goal Diff
                    </p>
                    <p
                      className={`font-semibold truncate ${
                        spanComparison.goalDeltaMinutes === 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : spanComparison.goalDeltaMinutes > 0
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-[var(--cp-accent-text)]'
                      }`}
                    >
                      {spanComparison.goalDeltaMinutes === 0
                        ? 'Exact match'
                        : spanComparison.goalDeltaMinutes > 0
                        ? `+${spanComparison.goalDeltaMinutes}m`
                        : `${spanComparison.goalDeltaMinutes}m`}
                    </p>
                    <p className="text-[11px] text-[var(--cp-text-muted)] truncate">
                      {spanComparison.goalDeltaLabel}
                    </p>
                  </div>
                </div>

                {/* Speed Comparison Difference Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--cp-border-subtle)] text-[11px] tabular-nums">
                  <div className="flex items-center gap-1">
                    {PLAYBACK_SPEED_OPTIONS.map((spd) => {
                      const active = normalizePlaybackSpeed(compareSpeed) === spd;
                      return (
                        <button
                          key={spd}
                          type="button"
                          data-testid={`workspace-speed-${spd}x`}
                          aria-pressed={active}
                          onClick={() => handleChangePlaybackSpeed(spd)}
                          className={`px-2 py-0.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[var(--cp-surface)] text-[var(--cp-accent-text)] font-semibold shadow-2xs border border-[var(--cp-border)]'
                              : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                          }`}
                        >
                          {spd}x
                        </button>
                      );
                    })}
                  </div>
                  <span
                    data-testid="workspace-speed-diff"
                    className="font-medium text-[var(--cp-text)]"
                  >
                    {selectedSpeedDiff.speed > 1
                      ? `${selectedSpeedDiff.watchMinutes}m watch · saves ${selectedSpeedDiff.savedMinutes}m (${selectedSpeedDiff.daysSaved}d faster)`
                      : `${selectedSpeedDiff.watchMinutes}m watch · ${selectedSpeedDiff.estimatedTotalDays}d baseline`}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[var(--cp-surface-alt)] rounded-xl">
                {(['all', 'remaining', 'completed'] as const).map((filterKey) => (
                  <button
                    key={filterKey}
                    type="button"
                    onClick={() => setDayFilter(filterKey)}
                    className={`flex-1 py-1 text-xs font-medium rounded-lg transition-colors capitalize whitespace-nowrap ${
                      dayFilter === filterKey
                        ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] shadow-2xs'
                        : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                    }`}
                  >
                    {filterKey}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[520px] overflow-y-auto divide-y divide-[var(--cp-border-subtle)]">
              {filteredModules.length === 0 ? (
                <p className="p-6 text-sm text-[var(--cp-text-subtle)] text-center">
                  No time spans match this filter.
                </p>
              ) : (
                filteredModules.map((mod) => {
                  const isSelected = mod.id === activeModule.id;
                  const doneCount = mod.tasks.filter((t) => t.done).length;
                  const offsetLabel = formatTimeOffsetDelta(
                    mod.startSeconds - activeModule.startSeconds
                  );
                  const durationDiff = computeDurationDeltaLabel(
                    mod.durationMinutes,
                    activeModule.durationMinutes
                  );

                  return (
                    <button
                      key={mod.id}
                      type="button"
                      data-testid={`timespan-day-${mod.dayNumber}`}
                      onClick={() => selectDayAndPlay(mod.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      className={`w-full text-left px-4 py-3.5 transition-colors flex items-start gap-3 ${
                        isSelected
                          ? 'bg-[var(--cp-accent-soft)]'
                          : 'hover:bg-[var(--cp-surface-hover)]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 tabular-nums transition-colors ${
                          mod.completed
                            ? 'bg-emerald-600 text-white'
                            : isSelected
                            ? 'bg-[var(--cp-accent)] text-[var(--cp-accent-fg)]'
                            : 'bg-[var(--cp-surface-alt)] text-[var(--cp-text-muted)]'
                        }`}
                      >
                        {mod.completed ? (
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          mod.dayNumber
                        )}
                      </span>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={`text-sm font-medium leading-snug line-clamp-1 ${
                              isSelected ? 'text-[var(--cp-accent-text)]' : 'text-[var(--cp-text)]'
                            }`}
                          >
                            Day {mod.dayNumber}: {mod.title}
                          </p>
                          <span
                            className={`text-[11px] font-medium whitespace-nowrap shrink-0 tabular-nums ${
                              isSelected
                                ? 'text-[var(--cp-accent-text)] font-semibold'
                                : 'text-[var(--cp-text-subtle)]'
                            }`}
                          >
                            {offsetLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--cp-text-subtle)] tabular-nums">
                          <span className="font-mono text-[var(--cp-text-muted)]">
                            {formatSecondsToTimestamp(mod.startSeconds)}–
                            {formatSecondsToTimestamp(mod.endSeconds)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{mod.durationMinutes}m</span>
                          {durationDiff !== 'Same span' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[var(--cp-accent-text)] font-medium">
                                {durationDiff}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>
                            {doneCount}/{mod.tasks.length} tasks
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
