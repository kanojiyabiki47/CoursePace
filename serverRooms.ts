import crypto from 'node:crypto';
import type { Course, CourseModule } from './src/types/course.ts';
import {
  MAX_COURSE_DAYS,
  MAX_VIDEO_MINUTES,
  normalizePlaybackSpeed,
  parseYouTubeUrl,
  safeYouTubeThumbnailUrl,
  sanitizeId,
  sanitizeText,
} from './src/utils/courseMath.ts';

export const MAX_ROOM_MEMBERS = 5;
export const ROOM_IDLE_TTL_MS = 6 * 60 * 60 * 1000;
export const DISCONNECTED_SEAT_GRACE_MS = 10 * 60 * 1000;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type CheerKind = 'fire' | 'clap' | 'focus';
export type RoomReactionKind = 'fire' | 'lightbulb' | 'mindblown' | 'clap';
export type RoomPlaybackAction = 'play' | 'pause' | 'seek' | 'day' | 'speed';

export interface RoomTimestampReaction {
  id: string;
  memberId: string;
  memberName: string;
  reactionType: RoomReactionKind;
  dayNumber: number;
  videoSeconds: number;
  createdAt: number;
}

export interface SharedCoursePayload {
  course: Course;
  modules: CourseModule[];
}

export interface RoomMemberPublic {
  id: string;
  name: string;
  isHost: boolean;
  currentDay: number;
  completedDays: number;
  totalDays: number;
  quizAverage: number;
  connected: boolean;
  joinedAt: number;
}

export interface RoomPlaybackState {
  dayNumber: number;
  videoSeconds: number;
  isPlaying: boolean;
  playbackRate: number;
  lastAction: RoomPlaybackAction;
  updatedAt: number;
  updatedByName: string;
}

export interface RoomTimerState {
  durationMinutes: number;
  remainingSeconds: number;
  running: boolean;
  updatedAt: number;
  updatedByName: string;
}

export interface RoomChatMessage {
  id: string;
  memberId: string;
  memberName: string;
  kind: 'chat' | 'cheer' | 'system';
  text: string;
  cheerType?: CheerKind;
  createdAt: number;
}

export interface RoomPublicState {
  roomCode: string;
  requiresPasscode: boolean;
  maxMembers: number;
  course: Course;
  modules: CourseModule[];
  members: RoomMemberPublic[];
  playback: RoomPlaybackState;
  timer: RoomTimerState;
  messages: RoomChatMessage[];
  reactions: RoomTimestampReaction[];
  createdAt: number;
}

export interface RoomPreviewSummary {
  roomCode: string;
  requiresPasscode: boolean;
  maxMembers: number;
  memberCount: number;
  courseTitle: string;
  channelName: string;
  category: string;
  thumbnailUrl: string;
  totalDays: number;
  totalDurationMinutes: number;
  activeDay: number;
  hostName: string;
}

interface InternalRoomMember extends RoomMemberPublic {
  tokenHash: string;
  disconnectedAt: number | null;
}

interface InternalRoomRecord {
  roomCode: string;
  passcodeSalt: string | null;
  passcodeHash: string | null;
  course: Course;
  modules: CourseModule[];
  members: InternalRoomMember[];
  playback: RoomPlaybackState;
  timer: RoomTimerState;
  messages: RoomChatMessage[];
  reactions: RoomTimestampReaction[];
  createdAt: number;
  lastActivityAt: number;
}

export class StudyRoomError extends Error {
  code:
    | 'ROOM_NOT_FOUND'
    | 'ROOM_FULL'
    | 'INVALID_PASSCODE'
    | 'INVALID_INPUT'
    | 'UNAUTHORIZED';
  status: number;

  constructor(
    code:
      | 'ROOM_NOT_FOUND'
      | 'ROOM_FULL'
      | 'INVALID_PASSCODE'
      | 'INVALID_INPUT'
      | 'UNAUTHORIZED',
    status: number,
    message: string
  ) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function normalizeRoomCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return out;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 32).toString('hex');
}

function verifyPasscode(passcode: string, salt: string, expectedHex: string): boolean {
  const candidateHex = hashPasscode(passcode, salt);
  const a = Buffer.from(candidateHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Sanitizes a user course + module list for collaborative room sharing.
 * SECURITY INVARIANT: personalNotes are strictly stripped so private or E2EE notes
 * never leave a member's device into a shared study room.
 */
export function sanitizeSharedCoursePayload(
  rawCourse: unknown,
  rawModules: unknown
): SharedCoursePayload {
  if (!rawCourse || typeof rawCourse !== 'object' || Array.isArray(rawCourse)) {
    throw new StudyRoomError('INVALID_INPUT', 400, 'A valid course object is required.');
  }

  const c = rawCourse as Record<string, unknown>;
  const rawUrl = typeof c.youtubeUrl === 'string' ? c.youtubeUrl : '';
  const parsedUrl = parseYouTubeUrl(rawUrl);
  if (!parsedUrl.valid || !parsedUrl.normalizedUrl) {
    throw new StudyRoomError(
      'INVALID_INPUT',
      400,
      parsedUrl.error || 'A valid YouTube course link is required to create a room.'
    );
  }

  const modListRaw = Array.isArray(rawModules) ? rawModules : [];
  if (modListRaw.length === 0) {
    throw new StudyRoomError(
      'INVALID_INPUT',
      400,
      'Course must include at least 1 study day module.'
    );
  }

  const safeCourseId = sanitizeId(
    typeof c.id === 'string' && c.id ? c.id : `shared_${Date.now().toString(36)}`
  );
  const videoId =
    sanitizeText(
      typeof c.youtubeVideoId === 'string' && c.youtubeVideoId
        ? c.youtubeVideoId
        : parsedUrl.videoId || parsedUrl.playlistId || 'video',
      32
    ) || 'video';

  const safeModules: CourseModule[] = modListRaw
    .slice(0, MAX_COURSE_DAYS)
    .filter((m): m is Record<string, unknown> => Boolean(m) && typeof m === 'object')
    .map((m, idx) => {
      const dayNum =
        typeof m.dayNumber === 'number' && Number.isFinite(m.dayNumber)
          ? Math.max(1, Math.min(MAX_COURSE_DAYS, Math.round(m.dayNumber)))
          : idx + 1;
      const startSeconds =
        typeof m.startSeconds === 'number' && Number.isFinite(m.startSeconds)
          ? Math.max(0, Math.min(MAX_VIDEO_MINUTES * 60, Math.round(m.startSeconds)))
          : 0;
      const endSeconds =
        typeof m.endSeconds === 'number' && Number.isFinite(m.endSeconds)
          ? Math.max(startSeconds + 60, Math.min(MAX_VIDEO_MINUTES * 60, Math.round(m.endSeconds)))
          : startSeconds + 1800;
      const durationMinutes =
        typeof m.durationMinutes === 'number' && Number.isFinite(m.durationMinutes)
          ? Math.max(5, Math.min(360, Math.round(m.durationMinutes)))
          : Math.max(5, Math.round((endSeconds - startSeconds) / 60));

      const rawTasks = Array.isArray(m.tasks) ? m.tasks : [];
      const cleanTasks = rawTasks
        .slice(0, 10)
        .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object')
        .map((t, tIdx) => ({
          id: sanitizeId(typeof t.id === 'string' ? t.id : `t_${dayNum}_${tIdx + 1}`),
          label: sanitizeText(typeof t.label === 'string' ? t.label : `Task ${tIdx + 1}`, 220),
          done: false,
        }))
        .filter((t) => t.label.length > 0);

      const rawConcepts = Array.isArray(m.keyConcepts) ? m.keyConcepts : [];
      const cleanConcepts = rawConcepts
        .slice(0, 10)
        .filter((k): k is string => typeof k === 'string')
        .map((k) => sanitizeText(k, 140))
        .filter(Boolean);

      const rawQuizzes = Array.isArray(m.quizQuestions) ? m.quizQuestions : [];
      const cleanQuizzes = rawQuizzes
        .slice(0, 8)
        .filter((q): q is Record<string, unknown> => Boolean(q) && typeof q === 'object')
        .map((q, qIdx) => ({
          id: sanitizeId(typeof q.id === 'string' ? q.id : `q_${dayNum}_${qIdx + 1}`),
          question: sanitizeText(typeof q.question === 'string' ? q.question : 'Review question', 320),
          options: (Array.isArray(q.options) ? q.options : [])
            .slice(0, 4)
            .filter((o): o is string => typeof o === 'string')
            .map((o) => sanitizeText(o, 220)),
          correctIndex:
            typeof q.correctIndex === 'number' && q.correctIndex >= 0 && q.correctIndex < 4
              ? Math.floor(q.correctIndex)
              : 0,
          explanation: sanitizeText(
            typeof q.explanation === 'string' ? q.explanation : '',
            420
          ),
        }));

      return {
        id: sanitizeId(typeof m.id === 'string' ? m.id : `day_${dayNum}`),
        courseId: safeCourseId,
        ownerId: 'room',
        dayNumber: dayNum,
        title: sanitizeText(typeof m.title === 'string' ? m.title : `Day ${dayNum}`, 180) || `Day ${dayNum}`,
        summary: sanitizeText(typeof m.summary === 'string' ? m.summary : '', 800),
        startSeconds,
        endSeconds,
        durationMinutes,
        completed: false,
        tasks: cleanTasks,
        keyConcepts: cleanConcepts,
        studyNotes: sanitizeText(typeof m.studyNotes === 'string' ? m.studyNotes : '', 5200),
        personalNotes: '', // Strictly stripped!
        quizQuestions: cleanQuizzes,
        quizScore: -1,
        quizAttempts: 0,
      };
    });

  if (safeModules.length === 0) {
    throw new StudyRoomError(
      'INVALID_INPUT',
      400,
      'Course must include valid study modules.'
    );
  }

  const totalDurationMinutes =
    typeof c.totalDurationMinutes === 'number' && Number.isFinite(c.totalDurationMinutes)
      ? Math.max(10, Math.min(MAX_VIDEO_MINUTES, Math.round(c.totalDurationMinutes)))
      : safeModules.reduce((sum, m) => sum + m.durationMinutes, 0);

  const dailyPaceMinutes =
    typeof c.dailyPaceMinutes === 'number' && Number.isFinite(c.dailyPaceMinutes)
      ? Math.max(15, Math.min(360, Math.round(c.dailyPaceMinutes)))
      : 60;

  const totalTasks = safeModules.reduce((sum, m) => sum + m.tasks.length, 0);
  const rawThumb = typeof c.thumbnailUrl === 'string' ? c.thumbnailUrl : '';
  const resolvedThumb =
    safeYouTubeThumbnailUrl(rawThumb) ||
    (parsedUrl.videoId ? `https://i.ytimg.com/vi/${parsedUrl.videoId}/hqdefault.jpg` : '');

  const cleanCourse: Course = {
    id: safeCourseId,
    ownerId: 'room',
    title: sanitizeText(typeof c.title === 'string' ? c.title : 'Shared Study Course', 180) || 'Shared Study Course',
    channelName: sanitizeText(typeof c.channelName === 'string' ? c.channelName : 'Creator', 120) || 'Creator',
    youtubeUrl: parsedUrl.normalizedUrl,
    youtubeVideoId: videoId,
    category: sanitizeText(typeof c.category === 'string' ? c.category : 'Study Together', 60) || 'Study Together',
    thumbnailUrl: resolvedThumb,
    totalDurationMinutes,
    dailyPaceMinutes,
    totalDays: safeModules.length,
    completedDays: 0,
    totalTasks,
    completedTasks: 0,
    quizAverage: 0,
    quizzesTaken: 0,
    status: 'active',
    videoSummary: sanitizeText(typeof c.videoSummary === 'string' ? c.videoSummary : '', 4800),
    masterStudyNotes: sanitizeText(
      typeof c.masterStudyNotes === 'string' ? c.masterStudyNotes : '',
      9500
    ),
    nextSteps: Array.isArray(c.nextSteps)
      ? c.nextSteps
          .slice(0, 8)
          .filter((s): s is string => typeof s === 'string')
          .map((s) => sanitizeText(s, 280))
          .filter(Boolean)
      : [],
  };

  return { course: cleanCourse, modules: safeModules };
}

export class StudyRoomStore {
  private rooms = new Map<string, InternalRoomRecord>();

  private toPublicMember(m: InternalRoomMember): RoomMemberPublic {
    return {
      id: m.id,
      name: m.name,
      isHost: m.isHost,
      currentDay: m.currentDay,
      completedDays: m.completedDays,
      totalDays: m.totalDays,
      quizAverage: m.quizAverage,
      connected: m.connected,
      joinedAt: m.joinedAt,
    };
  }

  private toPublicState(room: InternalRoomRecord): RoomPublicState {
    return {
      roomCode: room.roomCode,
      requiresPasscode: Boolean(room.passcodeHash),
      maxMembers: MAX_ROOM_MEMBERS,
      course: room.course,
      modules: room.modules,
      members: room.members.map((m) => this.toPublicMember(m)),
      playback: { ...room.playback },
      timer: { ...room.timer },
      messages: room.messages.map((msg) => ({ ...msg })),
      reactions: room.reactions.map((rx) => ({ ...rx })),
      createdAt: room.createdAt,
    };
  }

  private purgeStaleRooms(now = Date.now()) {
    for (const [code, room] of this.rooms.entries()) {
      // Reap stale disconnected members past grace window
      room.members = room.members.filter(
        (m) =>
          m.connected ||
          m.disconnectedAt === null ||
          now - m.disconnectedAt < DISCONNECTED_SEAT_GRACE_MS
      );
      if (room.members.length === 0 || now - room.lastActivityAt > ROOM_IDLE_TTL_MS) {
        this.rooms.delete(code);
        continue;
      }
      if (!room.members.some((m) => m.isHost) && room.members[0]) {
        room.members[0].isHost = true;
      }
    }
  }

  private getRoomOrThrow(rawCode: string, now = Date.now()): InternalRoomRecord {
    this.purgeStaleRooms(now);
    const code = normalizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) {
      throw new StudyRoomError(
        'ROOM_NOT_FOUND',
        404,
        'Study room not found or has expired.'
      );
    }
    return room;
  }

  private appendMessage(
    room: InternalRoomRecord,
    message: Omit<RoomChatMessage, 'id'>
  ): RoomChatMessage {
    const entry: RoomChatMessage = {
      id: `msg_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      ...message,
    };
    room.messages.push(entry);
    if (room.messages.length > 60) {
      room.messages = room.messages.slice(-60);
    }
    return entry;
  }

  createRoom(params: {
    hostName: string;
    passcode?: string;
    course: unknown;
    modules: unknown;
    initialDay?: number;
    now?: number;
  }): {
    roomCode: string;
    memberId: string;
    memberToken: string;
    room: RoomPublicState;
  } {
    const now = params.now ?? Date.now();
    this.purgeStaleRooms(now);

    const safeHostName = sanitizeText(params.hostName || 'Host Learner', 40) || 'Host Learner';
    const rawPass = typeof params.passcode === 'string' ? params.passcode.trim().slice(0, 32) : '';
    const sanitized = sanitizeSharedCoursePayload(params.course, params.modules);

    let roomCode = generateRoomCode();
    let guard = 0;
    while (this.rooms.has(roomCode) && guard < 20) {
      roomCode = generateRoomCode();
      guard += 1;
    }

    const passcodeSalt = rawPass ? crypto.randomBytes(16).toString('hex') : null;
    const passcodeHash = rawPass && passcodeSalt ? hashPasscode(rawPass, passcodeSalt) : null;

    const memberId = `mem_${crypto.randomBytes(6).toString('hex')}`;
    const memberToken = crypto.randomBytes(24).toString('hex');

    const startDay = Math.max(
      1,
      Math.min(sanitized.modules.length, Math.round(Number(params.initialDay) || 1))
    );
    const startModule = sanitized.modules[startDay - 1] || sanitized.modules[0];

    const record: InternalRoomRecord = {
      roomCode,
      passcodeSalt,
      passcodeHash,
      course: sanitized.course,
      modules: sanitized.modules,
      members: [
        {
          id: memberId,
          name: safeHostName,
          isHost: true,
          currentDay: startDay,
          completedDays: 0,
          totalDays: sanitized.modules.length,
          quizAverage: 0,
          connected: true,
          joinedAt: now,
          tokenHash: hashToken(memberToken),
          disconnectedAt: null,
        },
      ],
      playback: {
        dayNumber: startDay,
        videoSeconds: startModule ? startModule.startSeconds : 0,
        isPlaying: false,
        playbackRate: 1,
        lastAction: 'seek',
        updatedAt: now,
        updatedByName: safeHostName,
      },
      timer: {
        durationMinutes: Math.min(120, Math.max(15, sanitized.course.dailyPaceMinutes || 25)),
        remainingSeconds: Math.min(120, Math.max(15, sanitized.course.dailyPaceMinutes || 25)) * 60,
        running: false,
        updatedAt: now,
        updatedByName: safeHostName,
      },
      messages: [
        {
          id: `msg_${now.toString(36)}_init`,
          memberId: 'system',
          memberName: 'Study Room',
          kind: 'system',
          text: `${safeHostName} opened this room (up to ${MAX_ROOM_MEMBERS} learners).`,
          createdAt: now,
        },
      ],
      reactions: [],
      createdAt: now,
      lastActivityAt: now,
    };

    this.rooms.set(roomCode, record);
    return {
      roomCode,
      memberId,
      memberToken,
      room: this.toPublicState(record),
    };
  }

  getRoomPreview(rawCode: string, now = Date.now()): RoomPreviewSummary {
    const room = this.getRoomOrThrow(rawCode, now);
    const host = room.members.find((m) => m.isHost) || room.members[0];
    return {
      roomCode: room.roomCode,
      requiresPasscode: Boolean(room.passcodeHash),
      maxMembers: MAX_ROOM_MEMBERS,
      memberCount: room.members.length,
      courseTitle: room.course.title,
      channelName: room.course.channelName,
      category: room.course.category,
      thumbnailUrl: room.course.thumbnailUrl,
      totalDays: room.modules.length,
      totalDurationMinutes: room.course.totalDurationMinutes,
      activeDay: room.playback.dayNumber,
      hostName: host ? host.name : 'Host',
    };
  }

  joinRoom(params: {
    roomCode: string;
    memberName: string;
    passcode?: string;
    now?: number;
  }): {
    roomCode: string;
    memberId: string;
    memberToken: string;
    room: RoomPublicState;
  } {
    const now = params.now ?? Date.now();
    const room = this.getRoomOrThrow(params.roomCode, now);

    if (room.passcodeHash && room.passcodeSalt) {
      const candidate = typeof params.passcode === 'string' ? params.passcode.trim() : '';
      if (!candidate || !verifyPasscode(candidate, room.passcodeSalt, room.passcodeHash)) {
        throw new StudyRoomError(
          'INVALID_PASSCODE',
          403,
          'Incorrect room passcode.'
        );
      }
    }

    if (room.members.length >= MAX_ROOM_MEMBERS) {
      throw new StudyRoomError(
        'ROOM_FULL',
        403,
        `This study room is full (${MAX_ROOM_MEMBERS}/${MAX_ROOM_MEMBERS} learners max).`
      );
    }

    const safeName = sanitizeText(params.memberName || 'Friend', 40) || 'Friend';
    const memberId = `mem_${crypto.randomBytes(6).toString('hex')}`;
    const memberToken = crypto.randomBytes(24).toString('hex');

    room.members.push({
      id: memberId,
      name: safeName,
      isHost: false,
      currentDay: room.playback.dayNumber,
      completedDays: 0,
      totalDays: room.modules.length,
      quizAverage: 0,
      connected: true,
      joinedAt: now,
      tokenHash: hashToken(memberToken),
      disconnectedAt: null,
    });

    room.lastActivityAt = now;
    this.appendMessage(room, {
      memberId: 'system',
      memberName: 'Study Room',
      kind: 'system',
      text: `${safeName} joined the study room (${room.members.length}/${MAX_ROOM_MEMBERS}).`,
      createdAt: now,
    });

    return {
      roomCode: room.roomCode,
      memberId,
      memberToken,
      room: this.toPublicState(room),
    };
  }

  authenticateMember(
    rawCode: string,
    memberId: string,
    memberToken: string,
    now = Date.now()
  ): { room: RoomPublicState; member: RoomMemberPublic } {
    const room = this.getRoomOrThrow(rawCode, now);
    const member = room.members.find((m) => m.id === memberId);
    if (!member || !memberToken) {
      throw new StudyRoomError('UNAUTHORIZED', 401, 'Invalid study room session.');
    }

    const incomingHash = Buffer.from(hashToken(memberToken), 'hex');
    const storedHash = Buffer.from(member.tokenHash, 'hex');
    if (
      incomingHash.length !== storedHash.length ||
      !crypto.timingSafeEqual(incomingHash, storedHash)
    ) {
      throw new StudyRoomError('UNAUTHORIZED', 401, 'Invalid room member credentials.');
    }

    member.connected = true;
    member.disconnectedAt = null;
    room.lastActivityAt = now;
    return {
      room: this.toPublicState(room),
      member: this.toPublicMember(member),
    };
  }

  markDisconnected(rawCode: string, memberId: string, now = Date.now()): RoomPublicState | null {
    const code = normalizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) return null;
    const member = room.members.find((m) => m.id === memberId);
    if (member) {
      member.connected = false;
      member.disconnectedAt = now;
    }
    return this.toPublicState(room);
  }

  leaveRoom(
    rawCode: string,
    memberId: string,
    memberToken: string,
    now = Date.now()
  ): { removed: boolean; roomDeleted: boolean; room: RoomPublicState | null } {
    const { room: publicBefore } = this.authenticateMember(rawCode, memberId, memberToken, now);
    const room = this.rooms.get(publicBefore.roomCode);
    if (!room) {
      return { removed: false, roomDeleted: true, room: null };
    }
    const leaving = room.members.find((m) => m.id === memberId);
    room.members = room.members.filter((m) => m.id !== memberId);
    if (room.members.length === 0) {
      this.rooms.delete(room.roomCode);
      return { removed: true, roomDeleted: true, room: null };
    }

    if (leaving?.isHost && !room.members.some((m) => m.isHost) && room.members[0]) {
      room.members[0].isHost = true;
    }

    room.lastActivityAt = now;
    if (leaving) {
      this.appendMessage(room, {
        memberId: 'system',
        memberName: 'Study Room',
        kind: 'system',
        text: `${leaving.name} left the room.`,
        createdAt: now,
      });
    }
    return {
      removed: true,
      roomDeleted: false,
      room: this.toPublicState(room),
    };
  }

  updatePlayback(params: {
    roomCode: string;
    memberId: string;
    memberToken: string;
    dayNumber: number;
    videoSeconds: number;
    isPlaying: boolean;
    playbackRate?: number;
    action?: RoomPlaybackAction;
    now?: number;
  }): RoomPublicState {
    const now = params.now ?? Date.now();
    this.authenticateMember(params.roomCode, params.memberId, params.memberToken, now);
    const room = this.getRoomOrThrow(params.roomCode, now);
    const actor = room.members.find((m) => m.id === params.memberId)!;

    const clampedDay = Math.max(
      1,
      Math.min(room.modules.length, Math.round(Number(params.dayNumber) || 1))
    );
    const clampedSec = Math.max(
      0,
      Math.min(MAX_VIDEO_MINUTES * 60, Math.round(Number(params.videoSeconds) || 0))
    );
    const nextRate = normalizePlaybackSpeed(
      typeof params.playbackRate === 'number' && Number.isFinite(params.playbackRate)
        ? params.playbackRate
        : room.playback.playbackRate
    );
    const validActions: RoomPlaybackAction[] = ['play', 'pause', 'seek', 'day', 'speed'];
    const resolvedAction: RoomPlaybackAction =
      params.action && validActions.includes(params.action)
        ? params.action
        : params.isPlaying
        ? 'play'
        : 'pause';

    room.playback = {
      dayNumber: clampedDay,
      videoSeconds: clampedSec,
      isPlaying: Boolean(params.isPlaying),
      playbackRate: nextRate,
      lastAction: resolvedAction,
      updatedAt: now,
      updatedByName: actor.name,
    };
    actor.currentDay = clampedDay;
    room.lastActivityAt = now;

    return this.toPublicState(room);
  }

  updateTimer(params: {
    roomCode: string;
    memberId: string;
    memberToken: string;
    durationMinutes: number;
    remainingSeconds: number;
    running: boolean;
    now?: number;
  }): RoomPublicState {
    const now = params.now ?? Date.now();
    this.authenticateMember(params.roomCode, params.memberId, params.memberToken, now);
    const room = this.getRoomOrThrow(params.roomCode, now);
    const actor = room.members.find((m) => m.id === params.memberId)!;

    const dur = Math.max(15, Math.min(120, Math.round(Number(params.durationMinutes) || 25)));
    const rem = Math.max(0, Math.min(120 * 60, Math.round(Number(params.remainingSeconds) || 0)));

    room.timer = {
      durationMinutes: dur,
      remainingSeconds: rem,
      running: Boolean(params.running),
      updatedAt: now,
      updatedByName: actor.name,
    };
    room.lastActivityAt = now;

    return this.toPublicState(room);
  }

  updateMemberProgress(params: {
    roomCode: string;
    memberId: string;
    memberToken: string;
    currentDay: number;
    completedDays: number;
    quizAverage: number;
    now?: number;
  }): RoomPublicState {
    const now = params.now ?? Date.now();
    this.authenticateMember(params.roomCode, params.memberId, params.memberToken, now);
    const room = this.getRoomOrThrow(params.roomCode, now);
    const actor = room.members.find((m) => m.id === params.memberId)!;

    actor.currentDay = Math.max(
      1,
      Math.min(room.modules.length, Math.round(Number(params.currentDay) || actor.currentDay))
    );
    actor.completedDays = Math.max(
      0,
      Math.min(room.modules.length, Math.round(Number(params.completedDays) || 0))
    );
    actor.quizAverage = Math.max(
      0,
      Math.min(100, Math.round(Number(params.quizAverage) || 0))
    );
    room.lastActivityAt = now;

    return this.toPublicState(room);
  }

  addChatMessage(params: {
    roomCode: string;
    memberId: string;
    memberToken: string;
    text: string;
    now?: number;
  }): { message: RoomChatMessage; room: RoomPublicState } {
    const now = params.now ?? Date.now();
    this.authenticateMember(params.roomCode, params.memberId, params.memberToken, now);
    const room = this.getRoomOrThrow(params.roomCode, now);
    const actor = room.members.find((m) => m.id === params.memberId)!;

    const cleanText = sanitizeText(params.text, 400);
    if (!cleanText) {
      throw new StudyRoomError('INVALID_INPUT', 400, 'Message cannot be empty.');
    }

    const msg = this.appendMessage(room, {
      memberId: actor.id,
      memberName: actor.name,
      kind: 'chat',
      text: cleanText,
      createdAt: now,
    });
    room.lastActivityAt = now;

    return {
      message: msg,
      room: this.toPublicState(room),
    };
  }

  sendCheer(params: {
    roomCode: string;
    memberId: string;
    memberToken: string;
    cheerType: CheerKind;
    now?: number;
  }): { message: RoomChatMessage; room: RoomPublicState } {
    const now = params.now ?? Date.now();
    this.authenticateMember(params.roomCode, params.memberId, params.memberToken, now);
    const room = this.getRoomOrThrow(params.roomCode, now);
    const actor = room.members.find((m) => m.id === params.memberId)!;

    const labelMap: Record<CheerKind, string> = {
      fire: 'sent a Streak Spark to the room!',
      clap: 'cheered everyone on!',
      focus: 'started Deep Focus mode.',
    };
    const cheerKind: CheerKind =
      params.cheerType === 'fire' || params.cheerType === 'clap' || params.cheerType === 'focus'
        ? params.cheerType
        : 'clap';

    const msg = this.appendMessage(room, {
      memberId: actor.id,
      memberName: actor.name,
      kind: 'cheer',
      cheerType: cheerKind,
      text: labelMap[cheerKind],
      createdAt: now,
    });
    room.lastActivityAt = now;

    return {
      message: msg,
      room: this.toPublicState(room),
    };
  }

  sendTimestampReaction(params: {
    roomCode: string;
    memberId: string;
    memberToken: string;
    reactionType: RoomReactionKind;
    dayNumber: number;
    videoSeconds: number;
    now?: number;
  }): { reaction: RoomTimestampReaction; room: RoomPublicState } {
    const now = params.now ?? Date.now();
    this.authenticateMember(params.roomCode, params.memberId, params.memberToken, now);
    const room = this.getRoomOrThrow(params.roomCode, now);
    const actor = room.members.find((m) => m.id === params.memberId)!;

    const allowed: RoomReactionKind[] = ['fire', 'lightbulb', 'mindblown', 'clap'];
    const safeKind: RoomReactionKind = allowed.includes(params.reactionType)
      ? params.reactionType
      : 'fire';
    const clampedDay = Math.max(
      1,
      Math.min(room.modules.length, Math.round(Number(params.dayNumber) || room.playback.dayNumber))
    );
    const clampedSec = Math.max(
      0,
      Math.min(MAX_VIDEO_MINUTES * 60, Math.round(Number(params.videoSeconds) || 0))
    );

    const reaction: RoomTimestampReaction = {
      id: `rx_${now.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
      memberId: actor.id,
      memberName: actor.name,
      reactionType: safeKind,
      dayNumber: clampedDay,
      videoSeconds: clampedSec,
      createdAt: now,
    };

    room.reactions.push(reaction);
    if (room.reactions.length > 30) {
      room.reactions = room.reactions.slice(-30);
    }
    room.lastActivityAt = now;

    return {
      reaction,
      room: this.toPublicState(room),
    };
  }
}
