import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Headphones,
  Link2,
  Lock,
  LogOut,
  MessageSquare,
  Pause,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Send,
  Sparkles,
  Users,
  Video,
  Volume2,
  Zap,
} from 'lucide-react';
import type { Course, CourseModule } from '../types/course';
import type {
  ActiveRoomCredentials,
  CheerKind,
  RoomPlaybackAction,
  RoomPreviewSummary,
  RoomPublicState,
  RoomReactionKind,
  RoomTimestampReaction,
} from '../types/studyRoom';
import { secureApiFetch } from '../utils/authFetch';
import {
  PLAYBACK_SPEED_OPTIONS,
  buildYouTubePlayerCommand,
  computeSecondsFromScrubPercent,
  computeSegmentScrubPercent,
  formatMinutesToDuration,
  formatSecondsToTimestamp,
  normalizePlaybackSpeed,
  parseYouTubePlayerMessage,
  sanitizeId,
} from '../utils/courseMath';
import {
  FocusSoundscapeEngine,
  SOUNDSCAPE_PRESETS,
  type SoundscapePresetId,
} from '../utils/soundscape';
import { CourseThumbnail } from './CourseThumbnail';
import { SpotlightCard } from './SpotlightCard';

interface StudyRoomViewProps {
  courses: Course[];
  modulesByCourse: Record<string, CourseModule[]>;
  defaultDisplayName: string;
  initialJoinCode?: string;
  initialCreateCourseId?: string;
  activeSession: {
    credentials: ActiveRoomCredentials | null;
    room: RoomPublicState | null;
  };
  onSessionChange: (
    credentials: ActiveRoomCredentials | null,
    room: RoomPublicState | null
  ) => void;
  onSaveSharedCourseToLibrary: (course: Course, modules: CourseModule[]) => Promise<void>;
  onLogStudySession: (
    courseId: string,
    courseTitle: string,
    minutes: number,
    tasksCompleted: number
  ) => Promise<void>;
}

export function StudyRoomView({
  courses,
  modulesByCourse,
  defaultDisplayName,
  initialJoinCode = '',
  initialCreateCourseId = '',
  activeSession,
  onSessionChange,
  onSaveSharedCourseToLibrary,
  onLogStudySession,
}: StudyRoomViewProps) {
  const { credentials, room } = activeSession;

  const [hostName, setHostName] = useState(() => defaultDisplayName || 'Host Learner');
  const [selectedCourseId, setSelectedCourseId] = useState(
    () => initialCreateCourseId || courses[0]?.id || ''
  );
  const [createPasscode, setCreatePasscode] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState('');

  const [joinCodeInput, setJoinCodeInput] = useState(() => initialJoinCode.toUpperCase());
  const [joinName, setJoinName] = useState(() => defaultDisplayName || 'Friend');
  const [joinPasscode, setJoinPasscode] = useState('');
  const [roomPreview, setRoomPreview] = useState<RoomPreviewSummary | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState('');

  const [wsConnected, setWsConnected] = useState(false);
  const [wsError, setWsError] = useState('');
  const [wsReconnectTick, setWsReconnectTick] = useState(0);
  const [followRoomSync, setFollowRoomSync] = useState(true);
  const [localDay, setLocalDay] = useState(1);
  const [localVideoSeconds, setLocalVideoSeconds] = useState(0);
  const [localIsPlaying, setLocalIsPlaying] = useState(false);
  const [localPlaybackRate, setLocalPlaybackRate] = useState(1);
  const [completedTaskIds, setCompletedTaskIds] = useState<string[]>([]);
  const [completedDayNumbers, setCompletedDayNumbers] = useState<number[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [savedToLibrary, setSavedToLibrary] = useState(false);
  const [savingCourse, setSavingCourse] = useState(false);
  const [cheerToast, setCheerToast] = useState<{ fromName: string; cheerType: CheerKind } | null>(
    null
  );
  const [reactionToast, setReactionToast] = useState<RoomTimestampReaction | null>(null);
  const [soundPreset, setSoundPreset] = useState<SoundscapePresetId>('off');
  const [timerSecondsLeft, setTimerSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const roomIframeRef = useRef<HTMLIFrameElement | null>(null);
  const loadedRoomVideoIdRef = useRef<string>('');
  const initialRoomStartRef = useRef<number>(0);
  const roomPlayerReadyRef = useRef<boolean>(false);
  const pendingRoomSyncRef = useRef<{ seconds: number; playing: boolean; rate: number } | null>(
    null
  );
  const lastAppliedPlaybackAtRef = useRef<number>(0);
  const soundEngineRef = useRef<FocusSoundscapeEngine | null>(null);
  const cheerTimerRef = useRef<number | null>(null);
  const reactionTimerRef = useRef<number | null>(null);

  const roomVideoId = room?.course.youtubeVideoId || '';
  if (roomVideoId && loadedRoomVideoIdRef.current !== roomVideoId) {
    loadedRoomVideoIdRef.current = roomVideoId;
    initialRoomStartRef.current = Math.max(0, Math.round(room?.playback.videoSeconds || 0));
    roomPlayerReadyRef.current = false;
    pendingRoomSyncRef.current = null;
    lastAppliedPlaybackAtRef.current = 0;
  } else if (!roomVideoId) {
    loadedRoomVideoIdRef.current = '';
  }

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCodeInput(initialJoinCode.toUpperCase());
    }
  }, [initialJoinCode]);

  useEffect(() => {
    if (initialCreateCourseId && courses.some((c) => c.id === initialCreateCourseId)) {
      setSelectedCourseId(initialCreateCourseId);
    }
  }, [initialCreateCourseId, courses]);

  useEffect(() => {
    const engine = new FocusSoundscapeEngine();
    soundEngineRef.current = engine;
    return () => {
      engine.dispose();
      soundEngineRef.current = null;
      if (cheerTimerRef.current !== null) {
        window.clearTimeout(cheerTimerRef.current);
      }
    };
  }, []);

  function handleSoundPresetChange(next: SoundscapePresetId) {
    setSoundPreset(next);
    soundEngineRef.current?.setPreset(next);
  }

  // Lookup public room preview when code is 6 characters
  useEffect(() => {
    const clean = joinCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (room || clean.length < 6) {
      setRoomPreview(null);
      return;
    }
    let cancelled = false;
    setPreviewBusy(true);
    setJoinError('');

    fetch(`/api/rooms/${encodeURIComponent(clean)}`)
      .then(async (res) => {
        const data = (await res.json()) as RoomPreviewSummary & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Room not found.');
        }
        if (!cancelled) {
          setRoomPreview(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRoomPreview(null);
          setJoinError(err instanceof Error ? err.message : 'Unable to find study room.');
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [joinCodeInput, room]);

  function sendRoomPlayerCommand(
    func: 'playVideo' | 'pauseVideo' | 'seekTo' | 'setPlaybackRate',
    args: (number | boolean)[] = []
  ) {
    const win = roomIframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(buildYouTubePlayerCommand(func, args), 'https://www.youtube-nocookie.com');
    } catch {
      // Ignore cross-origin frame errors while iframe initializes
    }
  }

  function applyPlaybackToIframe(seconds: number, playing: boolean, rate: number) {
    const clampedSec = Math.max(0, Math.round(seconds));
    const safeRate = normalizePlaybackSpeed(rate);
    if (roomPlayerReadyRef.current) {
      sendRoomPlayerCommand('seekTo', [clampedSec, true]);
      sendRoomPlayerCommand('setPlaybackRate', [safeRate]);
      sendRoomPlayerCommand(playing ? 'playVideo' : 'pauseVideo');
    } else {
      pendingRoomSyncRef.current = {
        seconds: clampedSec,
        playing,
        rate: safeRate,
      };
    }
  }

  // Listen to YouTube nocookie player events in Study Room
  useEffect(() => {
    function handleRoomPlayerMsg(event: MessageEvent) {
      if (
        event.origin !== 'https://www.youtube-nocookie.com' &&
        event.origin !== 'https://www.youtube.com'
      ) {
        return;
      }
      const parsed = parseYouTubePlayerMessage(event.data);
      if (!parsed) return;
      roomPlayerReadyRef.current = true;
      if (parsed.currentTime !== undefined) {
        setLocalVideoSeconds(Math.round(parsed.currentTime));
      }
      if (parsed.playerState !== undefined) {
        setLocalIsPlaying(parsed.playerState === 1);
      }
    }

    window.addEventListener('message', handleRoomPlayerMsg);
    return () => window.removeEventListener('message', handleRoomPlayerMsg);
  }, []);

  // Connect live WebSocket whenever credentials exist (with clean auto-reconnect)
  useEffect(() => {
    if (!credentials) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let disposed = false;
    let reconnectTimeout: number | null = null;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/study-room?code=${encodeURIComponent(
      credentials.roomCode
    )}&memberId=${encodeURIComponent(credentials.memberId)}&token=${encodeURIComponent(
      credentials.memberToken
    )}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (disposed) return;
      setWsConnected(true);
      setWsError('');
    };

    ws.onmessage = (evt) => {
      if (disposed) return;
      try {
        const payload = JSON.parse(String(evt.data)) as {
          type?: string;
          room?: RoomPublicState;
          error?: string;
          fromName?: string;
          cheerType?: CheerKind;
          reaction?: RoomTimestampReaction;
        };

        if (payload.type === 'room:error' && payload.error) {
          setWsError(payload.error);
          return;
        }

        if (payload.type === 'room:cheer' && payload.fromName && payload.cheerType) {
          setCheerToast({ fromName: payload.fromName, cheerType: payload.cheerType });
          if (cheerTimerRef.current !== null) window.clearTimeout(cheerTimerRef.current);
          cheerTimerRef.current = window.setTimeout(() => setCheerToast(null), 3200);
        }

        if (payload.type === 'room:reaction' && payload.reaction) {
          setReactionToast(payload.reaction);
          if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current);
          reactionTimerRef.current = window.setTimeout(() => setReactionToast(null), 2800);
        }

        if (payload.room) {
          onSessionChange(credentials, payload.room);
        }
      } catch {
        // ignore malformed incoming frames
      }
    };

    ws.onclose = () => {
      if (disposed) return;
      setWsConnected(false);
      reconnectTimeout = window.setTimeout(() => {
        if (!disposed) {
          setWsReconnectTick((t) => t + 1);
        }
      }, 1500);
    };

    ws.onerror = () => {
      if (!disposed) {
        setWsError('Real-time sync connection interrupted. Reconnecting...');
      }
    };

    return () => {
      disposed = true;
      if (reconnectTimeout !== null) window.clearTimeout(reconnectTimeout);
      if (reactionTimerRef.current !== null) window.clearTimeout(reactionTimerRef.current);
      ws.close();
      wsRef.current = null;
    };
  }, [credentials?.roomCode, credentials?.memberId, credentials?.memberToken, wsReconnectTick]);

  // Follow room playback & timer updates cleanly without echo loops
  useEffect(() => {
    if (!room) return;
    if (followRoomSync && room.playback.updatedAt !== lastAppliedPlaybackAtRef.current) {
      lastAppliedPlaybackAtRef.current = room.playback.updatedAt;
      const targetRate = normalizePlaybackSpeed(room.playback.playbackRate || 1);
      setLocalDay(room.playback.dayNumber);
      setLocalVideoSeconds(room.playback.videoSeconds);
      setLocalIsPlaying(room.playback.isPlaying);
      setLocalPlaybackRate(targetRate);
      applyPlaybackToIframe(room.playback.videoSeconds, room.playback.isPlaying, targetRate);
    }
    setTimerRunning(room.timer.running);
    setTimerSecondsLeft(room.timer.remainingSeconds);
  }, [
    room?.playback.dayNumber,
    room?.playback.videoSeconds,
    room?.playback.isPlaying,
    room?.playback.playbackRate,
    room?.playback.updatedAt,
    room?.timer.running,
    room?.timer.remainingSeconds,
    room?.timer.updatedAt,
    followRoomSync,
  ]);

  // Keep local watch-party playhead ticking while room playback is active
  useEffect(() => {
    if (!localIsPlaying || !room) return;
    const mod = room.modules.find((m) => m.dayNumber === localDay) || room.modules[0];
    const maxSecs = mod ? mod.endSeconds : room.course.totalDurationMinutes * 60;
    const stepMs = Math.max(250, Math.round(1000 / normalizePlaybackSpeed(localPlaybackRate)));
    const id = window.setInterval(() => {
      setLocalVideoSeconds((prev) => (prev >= maxSecs ? prev : prev + 1));
    }, stepMs);
    return () => window.clearInterval(id);
  }, [localIsPlaying, localPlaybackRate, localDay, room?.roomCode]);

  // Local 1s countdown when room sprint timer is running
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          soundEngineRef.current?.playSprintChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  function sendWs(payload: Record<string, unknown>) {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    const targetCourse = courses.find((c) => c.id === selectedCourseId) || courses[0];
    if (!targetCourse) {
      setCreateError('Create or open a course first to start a Study Together room.');
      return;
    }
    const mods = modulesByCourse[targetCourse.id] || [];
    if (mods.length === 0) {
      setCreateError('This course needs at least one daily module before sharing.');
      return;
    }

    setCreateBusy(true);
    setCreateError('');
    try {
      const res = await secureApiFetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostName: hostName.trim() || 'Host Learner',
          passcode: createPasscode.trim() || undefined,
          course: targetCourse,
          modules: mods,
          initialDay: 1,
        }),
      });
      const data = (await res.json()) as {
        roomCode?: string;
        memberId?: string;
        memberToken?: string;
        room?: RoomPublicState;
        error?: string;
      };
      if (!res.ok || !data.roomCode || !data.memberId || !data.memberToken || !data.room) {
        throw new Error(data.error || 'Could not create study room.');
      }

      setLocalDay(data.room.playback.dayNumber);
      setLocalVideoSeconds(data.room.playback.videoSeconds);
      setCompletedTaskIds([]);
      setCompletedDayNumbers([]);
      setSavedToLibrary(false);

      onSessionChange(
        {
          roomCode: data.roomCode,
          memberId: data.memberId,
          memberToken: data.memberToken,
        },
        data.room
      );
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create study room.');
    } finally {
      setCreateBusy(false);
    }
  }

  async function handleJoinRoom(e: React.FormEvent) {
    e.preventDefault();
    const clean = joinCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4) {
      setJoinError('Enter a valid 6-character room invite code.');
      return;
    }
    setJoinBusy(true);
    setJoinError('');
    try {
      const res = await secureApiFetch(`/api/rooms/${encodeURIComponent(clean)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberName: joinName.trim() || 'Friend',
          passcode: joinPasscode.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        roomCode?: string;
        memberId?: string;
        memberToken?: string;
        room?: RoomPublicState;
        error?: string;
      };
      if (!res.ok || !data.roomCode || !data.memberId || !data.memberToken || !data.room) {
        throw new Error(data.error || 'Unable to join room.');
      }

      setLocalDay(data.room.playback.dayNumber);
      setLocalVideoSeconds(data.room.playback.videoSeconds);
      setCompletedTaskIds([]);
      setCompletedDayNumbers([]);
      setSavedToLibrary(false);

      onSessionChange(
        {
          roomCode: data.roomCode,
          memberId: data.memberId,
          memberToken: data.memberToken,
        },
        data.room
      );
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Could not join study room.');
    } finally {
      setJoinBusy(false);
    }
  }

  async function handleLeaveRoom() {
    if (credentials) {
      try {
        await secureApiFetch(`/api/rooms/${encodeURIComponent(credentials.roomCode)}/leave`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberId: credentials.memberId,
            memberToken: credentials.memberToken,
          }),
        });
      } catch {
        // leave silently even if server already expired
      }
    }
    handleSoundPresetChange('off');
    onSessionChange(null, null);
  }

  const activeModule = useMemo(() => {
    if (!room) return null;
    return room.modules.find((m) => m.dayNumber === localDay) || room.modules[0] || null;
  }, [room, localDay]);

  const inviteUrl = room
    ? `${window.location.origin}/?room=${encodeURIComponent(room.roomCode)}`
    : '';

  async function copyRoomCode() {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  }

  async function copyInviteLink() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  function handleRoomIframeLoad() {
    const win = roomIframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: 'coursepace-room-player', channel: 'widget' }),
        'https://www.youtube-nocookie.com'
      );
    } catch {
      // Ignore cross-origin initialization errors
    }
    if (pendingRoomSyncRef.current) {
      const { seconds, playing, rate } = pendingRoomSyncRef.current;
      pendingRoomSyncRef.current = null;
      sendRoomPlayerCommand('seekTo', [seconds, true]);
      sendRoomPlayerCommand('setPlaybackRate', [rate]);
      sendRoomPlayerCommand(playing ? 'playVideo' : 'pauseVideo');
    }
  }

  function syncDayAndTimestamp(
    dayNum: number,
    sec: number,
    playing: boolean,
    rate = localPlaybackRate,
    action: RoomPlaybackAction = 'seek'
  ) {
    const clampedSec = Math.max(0, Math.round(sec));
    const safeRate = normalizePlaybackSpeed(rate);
    setLocalDay(dayNum);
    setLocalVideoSeconds(clampedSec);
    setLocalIsPlaying(playing);
    setLocalPlaybackRate(safeRate);
    applyPlaybackToIframe(clampedSec, playing, safeRate);
    sendWs({
      type: 'playback:update',
      dayNumber: dayNum,
      videoSeconds: clampedSec,
      isPlaying: playing,
      playbackRate: safeRate,
      action,
    });
  }

  function sendTimestampReaction(reactionType: RoomReactionKind) {
    sendWs({
      type: 'reaction:send',
      reactionType,
      dayNumber: localDay,
      videoSeconds: Math.max(0, Math.round(localVideoSeconds)),
    });
  }

  function toggleTaskAndBroadcast(taskId: string) {
    if (!activeModule || !room) return;
    const nextTasks = completedTaskIds.includes(taskId)
      ? completedTaskIds.filter((id) => id !== taskId)
      : [...completedTaskIds, taskId];
    setCompletedTaskIds(nextTasks);

    const modDone = activeModule.tasks.every((t) => nextTasks.includes(t.id));
    const nextDays = modDone
      ? Array.from(new Set([...completedDayNumbers, activeModule.dayNumber]))
      : completedDayNumbers.filter((d) => d !== activeModule.dayNumber);
    setCompletedDayNumbers(nextDays);

    sendWs({
      type: 'progress:update',
      currentDay: activeModule.dayNumber,
      completedDays: nextDays.length,
      quizAverage: 0,
    });
  }

  async function handleSaveCourseCopy() {
    if (!room || savingCourse) return;
    setSavingCourse(true);
    try {
      const clonedCourseId = sanitizeId(`crs_${Date.now()}_${room.roomCode.toLowerCase()}`);
      const copiedCourse: Course = {
        ...room.course,
        id: clonedCourseId,
        completedDays: 0,
        completedTasks: 0,
      };
      const copiedModules: CourseModule[] = room.modules.map((m) => ({
        ...m,
        courseId: clonedCourseId,
        completed: completedDayNumbers.includes(m.dayNumber),
        personalNotes: '',
        tasks: m.tasks.map((t) => ({
          ...t,
          done: completedTaskIds.includes(t.id),
        })),
      }));
      await onSaveSharedCourseToLibrary(copiedCourse, copiedModules);
      setSavedToLibrary(true);
    } finally {
      setSavingCourse(false);
    }
  }

  function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean) return;
    sendWs({ type: 'chat:send', text: clean });
    setChatInput('');
  }

  // Lobby View (Create or Join)
  if (!room || !credentials) {
    return (
      <div
        data-testid="study-room-lobby"
        className="max-w-[1160px] mx-auto px-3.5 sm:px-6 py-5 sm:py-12 space-y-6 sm:space-y-8"
      >
        <div className="text-center max-w-2xl mx-auto space-y-2.5 sm:space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--cp-accent-text)] inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Study Together · Up to 5 Learners Per Room</span>
          </p>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[var(--cp-text)] font-display">
            Watch the same course together and improve as a group.
          </h1>
          <p className="text-sm sm:text-base text-[var(--cp-text-muted)]">
            Create an instant private room with any of your courses, share the 6-character code or
            link with up to 4 friends, and stay synced on chapters, video timestamps, and focus sprints.
            Personal E2EE notes remain strictly private on your own device.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-stretch">
          {/* Card 1: Create Room */}
          <SpotlightCard className="cp-spatial-stage rounded-[24px] sm:rounded-[28px] p-4 sm:p-8" delay={0.02}>
            <form onSubmit={(e) => void handleCreateRoom(e)} className="space-y-5 flex flex-col justify-between h-full">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-[var(--cp-text)] font-display">
                      Create Study Room
                    </h2>
                    <p className="text-xs text-[var(--cp-text-muted)] mt-0.5">
                      Share a course cleanly — private personal notes are automatically excluded.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)] text-xs font-semibold whitespace-nowrap">
                    Max 5 seats
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="room-host-name"
                    className="block text-xs font-semibold text-[var(--cp-text)]"
                  >
                    Your Display Name
                  </label>
                  <input
                    id="room-host-name"
                    data-testid="room-host-name-input"
                    type="text"
                    maxLength={40}
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                    placeholder="e.g. Alex"
                    className="w-full px-3.5 py-2.5 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="room-course-select"
                    className="block text-xs font-semibold text-[var(--cp-text)]"
                  >
                    Select Course to Share
                  </label>
                  <select
                    id="room-course-select"
                    data-testid="room-course-select"
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.totalDays} days · {formatMinutesToDuration(c.totalDurationMinutes)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="room-create-passcode"
                    className="block text-xs font-semibold text-[var(--cp-text)]"
                  >
                    Optional Room Passcode
                  </label>
                  <input
                    id="room-create-passcode"
                    type="password"
                    maxLength={32}
                    value={createPasscode}
                    onChange={(e) => setCreatePasscode(e.target.value)}
                    placeholder="Leave blank for open invite link"
                    className="w-full px-3.5 py-2.5 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                  />
                </div>

                {createError && (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {createError}
                  </p>
                )}
              </div>

              <motion.button
                type="submit"
                data-testid="create-study-room-btn"
                disabled={createBusy || courses.length === 0}
                whileTap={{ scale: 0.97 }}
                className="w-full py-3 px-4 text-sm font-semibold rounded-xl cp-accent-btn flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Users className="w-4 h-4" aria-hidden="true" />
                <span>{createBusy ? 'Opening Room...' : 'Create Live Study Room'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </motion.button>
            </form>
          </SpotlightCard>

          {/* Card 2: Join Room */}
          <SpotlightCard className="cp-spatial-stage rounded-[24px] sm:rounded-[28px] p-4 sm:p-8" delay={0.07}>
            <form onSubmit={(e) => void handleJoinRoom(e)} className="space-y-5 flex flex-col justify-between h-full">
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-[var(--cp-text)] font-display">
                    Join a Friend&apos;s Room
                  </h2>
                  <p className="text-xs text-[var(--cp-text-muted)] mt-0.5">
                    Enter a 6-character code to load their course immediately and study in sync.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="room-join-code"
                    className="block text-xs font-semibold text-[var(--cp-text)]"
                  >
                    Room Code
                  </label>
                  <input
                    id="room-join-code"
                    data-testid="room-join-code-input"
                    type="text"
                    maxLength={8}
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g. K7M9P2"
                    className="w-full px-3.5 py-2.5 text-base font-mono font-bold tracking-[0.22em] uppercase bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                  />
                </div>

                {previewBusy && (
                  <p className="text-xs text-[var(--cp-text-subtle)]">Looking up room...</p>
                )}

                {roomPreview && (
                  <div
                    data-testid="room-preview-card"
                    className="p-3.5 rounded-2xl bg-[var(--cp-surface-alt)]/65 border border-[var(--cp-border-subtle)] flex items-center gap-3.5"
                  >
                    <div className="w-20 aspect-video rounded-xl overflow-hidden bg-[var(--cp-surface)] shrink-0">
                      <CourseThumbnail
                        src={roomPreview.thumbnailUrl}
                        alt={roomPreview.courseTitle}
                        category={roomPreview.category}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs font-bold text-[var(--cp-text)] truncate">
                        {roomPreview.courseTitle}
                      </p>
                      <p className="text-[11px] text-[var(--cp-text-muted)] truncate">
                        Host: {roomPreview.hostName} · {roomPreview.totalDays} days
                      </p>
                      <p className="text-[11px] font-semibold text-[var(--cp-accent-text)] tabular-nums inline-flex items-center gap-1.5">
                        <span>
                          {roomPreview.memberCount}/{roomPreview.maxMembers} friends studying
                        </span>
                        {roomPreview.requiresPasscode && (
                          <Lock className="w-3 h-3" aria-label="Passcode required" />
                        )}
                      </p>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="room-join-name"
                    className="block text-xs font-semibold text-[var(--cp-text)]"
                  >
                    Your Display Name
                  </label>
                  <input
                    id="room-join-name"
                    data-testid="room-join-name-input"
                    type="text"
                    maxLength={40}
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    placeholder="e.g. Maya"
                    className="w-full px-3.5 py-2.5 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                  />
                </div>

                {roomPreview?.requiresPasscode && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="room-join-passcode"
                      className="block text-xs font-semibold text-[var(--cp-text)]"
                    >
                      Room Passcode
                    </label>
                    <input
                      id="room-join-passcode"
                      type="password"
                      value={joinPasscode}
                      onChange={(e) => setJoinPasscode(e.target.value)}
                      placeholder="Enter passcode shared by host"
                      className="w-full px-3.5 py-2.5 text-sm bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                    />
                  </div>
                )}

                {joinError && (
                  <p role="alert" data-testid="room-join-error" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {joinError}
                  </p>
                )}
              </div>

              <motion.button
                type="submit"
                data-testid="join-study-room-btn"
                disabled={joinBusy}
                whileTap={{ scale: 0.97 }}
                className="cp-btn-tactile w-full py-3 px-4 text-sm font-semibold rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] text-[var(--cp-text)] flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Link2 className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
                <span>{joinBusy ? 'Joining Room...' : 'Join Friend Study Room'}</span>
              </motion.button>
            </form>
          </SpotlightCard>
        </div>
      </div>
    );
  }

  // Active Live Room Stage
  const videoId = room.course.youtubeVideoId;
  const embedOrigin =
    typeof window !== 'undefined' && window.location.origin
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';
  const initialRoomEmbedStart = Math.max(0, Math.round(initialRoomStartRef.current));
  const embedSrc =
    videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)
      ? `https://www.youtube-nocookie.com/embed/${videoId}?start=${initialRoomEmbedStart}&enablejsapi=1&rel=0&modestbranding=1&playsinline=1${embedOrigin}`
      : '';

  const activeStartSecs = activeModule ? activeModule.startSeconds : 0;
  const activeEndSecs = activeModule
    ? activeModule.endSeconds
    : Math.max(60, room.course.totalDurationMinutes * 60);
  const roomScrubPercent = computeSegmentScrubPercent(
    localVideoSeconds,
    activeStartSecs,
    activeEndSecs
  );
  const activeDayReactions = (room.reactions || []).filter((rx) => rx.dayNumber === localDay);
  const reactionMeta: Record<RoomReactionKind, { emoji: string; label: string }> = {
    fire: { emoji: '🔥', label: 'Fire' },
    lightbulb: { emoji: '💡', label: 'Aha!' },
    mindblown: { emoji: '🤯', label: 'Whoa' },
    clap: { emoji: '👏', label: 'Clap' },
  };
  const actionVerbMap: Record<RoomPlaybackAction, string> = {
    play: 'pressed Play at',
    pause: 'paused at',
    seek: 'jumped to',
    day: 'switched to',
    speed: 'changed speed at',
  };

  const mm = String(Math.floor(timerSecondsLeft / 60)).padStart(2, '0');
  const ss = String(timerSecondsLeft % 60).padStart(2, '0');
  const openSeats = Math.max(0, room.maxMembers - room.members.length);

  return (
    <div
      data-testid="study-room-active"
      className="max-w-[1260px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6"
    >
      {/* Cheer Celebration Floating Toast */}
      <AnimatePresence>
        {cheerToast && (
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 460, damping: 24 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-2xl cp-spatial-stage shadow-xl border border-[var(--cp-accent)]/40 flex items-center gap-2.5 text-xs font-semibold text-[var(--cp-text)]"
          >
            <Sparkles className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
            <span>
              {cheerToast.fromName}{' '}
              {cheerToast.cheerType === 'fire'
                ? 'sparked streak motivation!'
                : cheerToast.cheerType === 'focus'
                ? 'entered Deep Focus mode!'
                : 'cheered the room on!'}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Room Header Bar */}
      <section className="cp-spatial-stage rounded-[26px] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
              <Radio className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{wsConnected ? 'Live Sync' : 'Connecting...'}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span data-testid="room-seat-counter" className="font-semibold text-[var(--cp-text)]">
              {room.members.length}/{room.maxMembers} Friends Studying
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[var(--cp-text-muted)]">{room.course.category}</span>
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-[var(--cp-text)] font-display truncate">
            {room.course.title}
          </h1>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => void copyRoomCode()}
            data-testid="room-code-badge"
            className="min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] text-xs font-mono font-bold tracking-widest text-[var(--cp-text)] inline-flex items-center justify-center gap-2"
          >
            <span>{room.roomCode}</span>
            {copiedCode ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[var(--cp-text-subtle)]" aria-hidden="true" />
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => void copyInviteLink()}
            data-testid="room-copy-invite-btn"
            className="min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl cp-accent-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{copiedLink ? 'Invite Copied!' : 'Share Link'}</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => void handleSaveCourseCopy()}
            disabled={savingCourse || savedToLibrary}
            data-testid="room-save-course-btn"
            className="min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] hover:bg-[var(--cp-surface-hover)] text-xs font-semibold text-[var(--cp-text)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-70"
          >
            {savedToLibrary ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <BookmarkPlus className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
            )}
            <span>{savedToLibrary ? 'Saved in Courses' : 'Save Course'}</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => void handleLeaveRoom()}
            data-testid="room-leave-btn"
            className="min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl border border-[var(--cp-border)] text-xs font-medium text-[var(--cp-text-muted)] hover:text-red-600 dark:hover:text-red-400 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Leave</span>
          </motion.button>
        </div>
      </section>

      {wsError && (
        <div role="alert" className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs font-medium text-amber-800 dark:text-amber-200">
          {wsError}
        </div>
      )}

      {/* Mobile Quick Jump to Roster & Chat */}
      <div className="lg:hidden">
        <a
          href="#room-roster-chat"
          className="min-h-[44px] w-full px-3.5 py-2 rounded-xl bg-[var(--cp-surface)] border border-[var(--cp-border)] text-xs font-semibold text-[var(--cp-text)] flex items-center justify-between gap-2 shadow-2xs"
        >
          <span className="inline-flex items-center gap-2">
            <Users className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
            <span>
              Room Roster ({room.members.length}/{room.maxMembers}) &amp; Chat
            </span>
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
        </a>
      </div>

      {/* Main 12-Col Collaborative Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: Synced Watch-Party Video Player + Sprint Timer + Soundscapes + Shared Lesson Tasks */}
        <div className="lg:col-span-8 space-y-6">
          <div className="cp-spatial-stage rounded-[26px] overflow-hidden">
            <div className="aspect-video bg-slate-950 relative">
              {embedSrc ? (
                <iframe
                  ref={roomIframeRef}
                  key={videoId}
                  src={embedSrc}
                  onLoad={handleRoomIframeLoad}
                  title={room.course.title}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-sm text-slate-300">
                  Video preview unavailable
                </div>
              )}

              {/* Floating Live Watch-Party Reaction Overlay */}
              <AnimatePresence>
                {reactionToast && (
                  <motion.div
                    key={reactionToast.id}
                    initial={{ opacity: 0, y: 16, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -12, scale: 0.92 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                    data-testid="room-reaction-toast"
                    className="pointer-events-none absolute bottom-3 left-3 px-3.5 py-1.5 rounded-xl bg-slate-950/85 backdrop-blur-md border border-white/15 text-xs font-semibold text-white flex items-center gap-2 shadow-lg"
                  >
                    <span aria-hidden="true">{reactionMeta[reactionToast.reactionType].emoji}</span>
                    <span>
                      {reactionToast.memberName} reacted at{' '}
                      {formatSecondsToTimestamp(reactionToast.videoSeconds)}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Watch-Party Live Sync Transport & Scrubber */}
            <div className="px-4 sm:px-5 pt-4 pb-3 bg-[var(--cp-surface-alt)]/55 border-b border-[var(--cp-border-subtle)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[var(--cp-text)]">
                    Watch-Party Playhead
                  </span>
                  <span
                    data-testid="room-live-time"
                    className="font-mono font-semibold text-[var(--cp-accent-text)] bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] px-2 py-0.5 rounded-md"
                  >
                    {formatSecondsToTimestamp(localVideoSeconds)}
                  </span>
                  <span className="text-[var(--cp-text-subtle)]">
                    / {formatSecondsToTimestamp(activeEndSecs)}
                  </span>
                </div>
                <span
                  data-testid="room-sync-status"
                  className="text-[11px] font-medium text-[var(--cp-text-muted)]"
                >
                  {room.playback.updatedByName}{' '}
                  {actionVerbMap[room.playback.lastAction || 'seek']}{' '}
                  {formatSecondsToTimestamp(room.playback.videoSeconds)} ·{' '}
                  {normalizePlaybackSpeed(room.playback.playbackRate || 1)}x
                </span>
              </div>

              {/* Watch-Party Scrubber with Peer Reaction Markers */}
              <div className="relative h-6 flex items-center">
                <div className="w-full h-2 rounded-full bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] overflow-hidden relative">
                  <div
                    className="h-full bg-[var(--cp-accent)] transition-[width] duration-150"
                    style={{ width: `${roomScrubPercent}%` }}
                  />
                </div>
                {activeDayReactions.slice(-8).map((rx) => {
                  const rxPct = computeSegmentScrubPercent(
                    rx.videoSeconds,
                    activeStartSecs,
                    activeEndSecs
                  );
                  return (
                    <button
                      key={rx.id}
                      type="button"
                      title={`${rx.memberName}: ${reactionMeta[rx.reactionType].label} at ${formatSecondsToTimestamp(rx.videoSeconds)}`}
                      aria-label={`Jump to ${rx.memberName}'s reaction at ${formatSecondsToTimestamp(rx.videoSeconds)}`}
                      onClick={() =>
                        syncDayAndTimestamp(localDay, rx.videoSeconds, localIsPlaying, localPlaybackRate, 'seek')
                      }
                      style={{ left: `${rxPct}%` }}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-xs leading-none hover:scale-125 transition-transform z-10"
                    >
                      {reactionMeta[rx.reactionType].emoji}
                    </button>
                  );
                })}
                <input
                  type="range"
                  data-testid="room-segment-scrubber"
                  aria-label="Scrub watch-party video for the room"
                  min={0}
                  max={100}
                  step={0.5}
                  value={roomScrubPercent}
                  onChange={(e) => {
                    const nextSec = computeSecondsFromScrubPercent(
                      Number(e.target.value),
                      activeStartSecs,
                      activeEndSecs
                    );
                    syncDayAndTimestamp(localDay, nextSec, localIsPlaying, localPlaybackRate, 'seek');
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                />
              </div>

              {/* Watch-Party Transport & Speed */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Rewind room 15 seconds"
                    onClick={() =>
                      syncDayAndTimestamp(
                        localDay,
                        Math.max(activeStartSecs, localVideoSeconds - 15),
                        localIsPlaying,
                        localPlaybackRate,
                        'seek'
                      )
                    }
                    className="px-2.5 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg hover:bg-[var(--cp-surface-hover)] inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>-15s</span>
                  </button>
                  <button
                    type="button"
                    data-testid="room-play-toggle"
                    onClick={() =>
                      syncDayAndTimestamp(
                        localDay,
                        localVideoSeconds,
                        !localIsPlaying,
                        localPlaybackRate,
                        localIsPlaying ? 'pause' : 'play'
                      )
                    }
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg cp-accent-btn inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {localIsPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause Room</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Play Together</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Forward room 15 seconds"
                    onClick={() =>
                      syncDayAndTimestamp(
                        localDay,
                        Math.min(activeEndSecs, localVideoSeconds + 15),
                        localIsPlaying,
                        localPlaybackRate,
                        'seek'
                      )
                    }
                    className="px-2.5 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-lg hover:bg-[var(--cp-surface-hover)] inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>+15s</span>
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* Live Timestamp Reaction Buttons */}
                <div className="flex items-center gap-1" data-testid="room-reaction-bar">
                  {(Object.keys(reactionMeta) as RoomReactionKind[]).map((rxKey) => (
                    <motion.button
                      key={rxKey}
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      data-testid={`room-react-${rxKey}`}
                      onClick={() => sendTimestampReaction(rxKey)}
                      title={`React ${reactionMeta[rxKey].label} at ${formatSecondsToTimestamp(localVideoSeconds)}`}
                      className="px-2 py-1 text-[11px] font-medium rounded-lg bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] hover:border-[var(--cp-accent)] text-[var(--cp-text)] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span aria-hidden="true">{reactionMeta[rxKey].emoji}</span>
                      <span className="hidden sm:inline">{reactionMeta[rxKey].label}</span>
                    </motion.button>
                  ))}
                </div>

                {/* Synced Playback Speed */}
                <div className="flex items-center gap-1 bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] rounded-lg p-0.5 tabular-nums">
                  {PLAYBACK_SPEED_OPTIONS.map((spd) => {
                    const active = normalizePlaybackSpeed(localPlaybackRate) === spd;
                    return (
                      <button
                        key={spd}
                        type="button"
                        data-testid={`room-speed-${spd}x`}
                        aria-pressed={active}
                        onClick={() =>
                          syncDayAndTimestamp(localDay, localVideoSeconds, localIsPlaying, spd, 'speed')
                        }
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

              {/* Recent Clickable Timestamp Reactions */}
              {room.reactions && room.reactions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5" data-testid="room-reactions-strip">
                  <span className="text-[11px] font-medium text-[var(--cp-text-subtle)] mr-1">
                    Reactions:
                  </span>
                  {room.reactions.slice(-6).map((rx) => (
                    <button
                      key={`pill-${rx.id}`}
                      type="button"
                      onClick={() =>
                        syncDayAndTimestamp(
                          rx.dayNumber,
                          rx.videoSeconds,
                          localIsPlaying,
                          localPlaybackRate,
                          'seek'
                        )
                      }
                      className="px-2 py-0.5 text-[11px] font-medium text-[var(--cp-text)] bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] hover:border-[var(--cp-accent)] rounded-md inline-flex items-center gap-1"
                    >
                      <span aria-hidden="true">{reactionMeta[rx.reactionType].emoji}</span>
                      <span className="font-mono text-[var(--cp-accent-text)] tabular-nums">
                        {formatSecondsToTimestamp(rx.videoSeconds)}
                      </span>
                      <span className="text-[var(--cp-text-muted)]">{rx.memberName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-[var(--cp-accent-text)] inline-flex items-center gap-1.5 tabular-nums">
                    <Video className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Synced to Day {room.playback.dayNumber} ·{' '}
                      {formatSecondsToTimestamp(room.playback.videoSeconds)}
                    </span>
                  </p>
                  <p className="text-sm font-bold text-[var(--cp-text)]">
                    {activeModule ? activeModule.title : room.course.title}
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[var(--cp-text-muted)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={followRoomSync}
                    onChange={(e) => setFollowRoomSync(e.target.checked)}
                    className="rounded accent-[var(--cp-accent)]"
                  />
                  <span>Auto-follow room</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[var(--cp-border-subtle)]">
                <div className="flex items-center gap-2">
                  <label htmlFor="room-day-select" className="text-xs font-medium text-[var(--cp-text-muted)]">
                    Day:
                  </label>
                  <select
                    id="room-day-select"
                    value={localDay}
                    onChange={(e) => {
                      const nextDay = Number(e.target.value);
                      const mod = room.modules.find((m) => m.dayNumber === nextDay);
                      syncDayAndTimestamp(
                        nextDay,
                        mod ? mod.startSeconds : 0,
                        true,
                        localPlaybackRate,
                        'day'
                      );
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)]"
                  >
                    {room.modules.map((m) => (
                      <option key={m.id} value={m.dayNumber}>
                        Day {m.dayNumber} · {formatMinutesToDuration(m.durationMinutes)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      syncDayAndTimestamp(
                        localDay,
                        Math.min(activeEndSecs, localVideoSeconds + 60),
                        localIsPlaying,
                        localPlaybackRate,
                        'seek'
                      )
                    }
                    className="px-3 py-1.5 text-xs font-medium rounded-xl bg-[var(--cp-surface-alt)] text-[var(--cp-text)] hover:opacity-85"
                  >
                    +1m Jump for Room
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      syncDayAndTimestamp(
                        localDay,
                        localVideoSeconds,
                        true,
                        localPlaybackRate,
                        'play'
                      )
                    }
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-xl cp-accent-btn inline-flex items-center gap-1.5"
                  >
                    <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sync Everyone Here</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Group Pomodoro Timer + Offline Focus Soundscapes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="cp-spatial-stage rounded-[24px] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[var(--cp-text)]">Shared Study Sprint</h2>
                  <p className="text-[11px] text-[var(--cp-text-subtle)]">
                    Synced countdown across all room members
                  </p>
                </div>
                <span className="text-2xl font-bold font-mono tabular-nums text-[var(--cp-accent-text)]">
                  {mm}:{ss}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    const nextRunning = !timerRunning;
                    setTimerRunning(nextRunning);
                    sendWs({
                      type: 'timer:update',
                      durationMinutes: room.timer.durationMinutes,
                      remainingSeconds: timerSecondsLeft,
                      running: nextRunning,
                    });
                  }}
                  className="flex-1 py-2 px-3 rounded-xl cp-accent-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{timerRunning ? 'Pause Group' : 'Start Group Sprint'}</span>
                </motion.button>
                <button
                  type="button"
                  onClick={() => {
                    const resetSec = room.timer.durationMinutes * 60;
                    setTimerRunning(false);
                    setTimerSecondsLeft(resetSec);
                    sendWs({
                      type: 'timer:update',
                      durationMinutes: room.timer.durationMinutes,
                      remainingSeconds: resetSec,
                      running: false,
                    });
                  }}
                  aria-label="Reset shared sprint timer"
                  className="p-2 rounded-xl bg-[var(--cp-surface-alt)] text-[var(--cp-text)]"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => void onLogStudySession(room.course.id, room.course.title, 25, completedTaskIds.length)}
                  className="px-3 py-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] text-xs font-medium text-[var(--cp-text)]"
                >
                  Log +25m
                </button>
              </div>
            </div>

            <div className="cp-spatial-stage rounded-[24px] p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
                  <div>
                    <h2 className="text-sm font-bold text-[var(--cp-text)]">Focus Soundscape</h2>
                    <p className="text-[11px] text-[var(--cp-text-subtle)]">
                      Synthesized locally · Zero distraction
                    </p>
                  </div>
                </div>
                <Volume2 className="w-4 h-4 text-[var(--cp-text-subtle)]" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-4 gap-1.5 p-1 bg-[var(--cp-surface-alt)] rounded-xl">
                {SOUNDSCAPE_PRESETS.map((preset) => {
                  const active = soundPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`soundscape-${preset.id}`}
                      onClick={() => handleSoundPresetChange(preset.id)}
                      className={`py-1.5 px-1.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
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
          </div>

          {/* Active Day Checklist & Key Concepts */}
          {activeModule && (
            <div className="cp-spatial-stage rounded-[24px] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[var(--cp-text)] font-display">
                  Day {activeModule.dayNumber} · Checklist &amp; Concepts
                </h2>
                <span className="text-xs font-mono text-[var(--cp-text-muted)] tabular-nums">
                  {formatSecondsToTimestamp(activeModule.startSeconds)}–
                  {formatSecondsToTimestamp(activeModule.endSeconds)}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[var(--cp-text-muted)] leading-relaxed">
                {activeModule.summary}
              </p>

              <div className="space-y-2">
                {activeModule.tasks.map((task) => {
                  const checked = completedTaskIds.includes(task.id);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => toggleTaskAndBroadcast(task.id)}
                      className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 transition-colors ${
                        checked
                          ? 'bg-emerald-500/10 border-emerald-500/35 text-[var(--cp-text)]'
                          : 'bg-[var(--cp-surface-alt)]/55 border-[var(--cp-border-subtle)] text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)]'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-[var(--cp-border)] bg-[var(--cp-surface)]'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" aria-hidden="true" />}
                      </span>
                      <span className={`text-xs sm:text-sm ${checked ? 'line-through opacity-75' : ''}`}>
                        {task.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right 4 Cols: 5-Seat Roster + Quick Cheers + Live Room Chat */}
        <aside id="room-roster-chat" className="lg:col-span-4 space-y-5 lg:sticky lg:top-24 scroll-mt-4">
          {/* 5-Seat Roster */}
          <div className="cp-spatial-stage rounded-[24px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--cp-text)] inline-flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
                <span>Room Roster ({room.members.length}/{room.maxMembers})</span>
              </h2>
              <span className="text-[11px] text-[var(--cp-text-subtle)]">Max 5 learners</span>
            </div>

            <div className="space-y-2" data-testid="room-members-list">
              {room.members.map((m) => {
                const pct =
                  m.totalDays > 0 ? Math.round((m.completedDays / m.totalDays) * 100) : 0;
                return (
                  <div
                    key={m.id}
                    className="p-2.5 rounded-xl bg-[var(--cp-surface-alt)]/55 border border-[var(--cp-border-subtle)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            m.connected ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-[var(--cp-text)] truncate">
                          {m.name}
                        </span>
                        {m.isHost && (
                          <span className="text-[10px] font-semibold text-[var(--cp-accent-text)]">
                            · Host
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-[var(--cp-text-muted)] shrink-0 tabular-nums">
                        Day {m.currentDay}
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-[var(--cp-surface)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(4, pct)}%`,
                          background: 'var(--cp-accent-grad, var(--cp-accent))',
                        }}
                      />
                    </div>
                  </div>
                );
              })}

              {Array.from({ length: openSeats }).map((_, idx) => (
                <div
                  key={`open-seat-${idx}`}
                  className="px-3 py-2 rounded-xl border border-dashed border-[var(--cp-border)] text-[11px] text-[var(--cp-text-subtle)] flex items-center justify-between"
                >
                  <span>Open Seat {room.members.length + idx + 1} of {room.maxMembers}</span>
                  <span>Invite Ready</span>
                </div>
              ))}
            </div>

            {/* Quick Cheers */}
            <div className="pt-2 border-t border-[var(--cp-border-subtle)] space-y-2">
              <p className="text-[11px] font-semibold text-[var(--cp-text-subtle)]">
                Encourage Friends
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'fire' as const, label: 'Spark', icon: Flame },
                  { id: 'clap' as const, label: 'Cheer', icon: Sparkles },
                  { id: 'focus' as const, label: 'Focus', icon: Headphones },
                ].map((c) => {
                  const Icon = c.icon;
                  return (
                    <motion.button
                      key={c.id}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => sendWs({ type: 'cheer:send', cheerType: c.id })}
                      data-testid={`room-cheer-${c.id}`}
                      className="py-1.5 px-2 rounded-xl bg-[var(--cp-surface-alt)] hover:bg-[var(--cp-accent-soft)] border border-[var(--cp-border-subtle)] text-xs font-medium text-[var(--cp-text)] inline-flex items-center justify-center gap-1"
                    >
                      <Icon className="w-3 h-3 text-[var(--cp-accent-text)]" aria-hidden="true" />
                      <span>{c.label}</span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Live Room Chat */}
          <div className="cp-spatial-stage rounded-[24px] p-5 space-y-3">
            <h2 className="text-sm font-bold text-[var(--cp-text)] inline-flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
              <span>Study Room Chat</span>
            </h2>

            <div
              data-testid="room-chat-feed"
              className="h-56 overflow-y-auto space-y-2 pr-1"
            >
              {room.messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-2.5 rounded-xl text-xs ${
                    msg.kind === 'system'
                      ? 'bg-[var(--cp-surface-alt)]/45 text-[var(--cp-text-subtle)] italic'
                      : msg.kind === 'cheer'
                      ? 'bg-[var(--cp-accent-soft)] text-[var(--cp-text)] border border-[var(--cp-accent)]/25'
                      : 'bg-[var(--cp-surface)] border border-[var(--cp-border-subtle)] text-[var(--cp-text)]'
                  }`}
                >
                  {msg.kind !== 'system' && (
                    <span className="font-semibold text-[var(--cp-accent-text)] mr-1.5">
                      {msg.memberName}:
                    </span>
                  )}
                  <span>{msg.text}</span>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendChat} className="flex items-center gap-2">
              <label htmlFor="room-chat-input" className="sr-only">
                Send a message to the study room
              </label>
              <input
                id="room-chat-input"
                data-testid="room-chat-input"
                type="text"
                maxLength={400}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Share a takeaway or ask..."
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
              />
              <motion.button
                type="submit"
                data-testid="room-chat-send-btn"
                whileTap={{ scale: 0.94 }}
                aria-label="Send message"
                className="p-2 rounded-xl cp-accent-btn shrink-0"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
              </motion.button>
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}
