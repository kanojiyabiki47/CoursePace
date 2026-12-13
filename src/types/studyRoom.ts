import type { Course, CourseModule } from './course';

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

export interface ActiveRoomCredentials {
  roomCode: string;
  memberId: string;
  memberToken: string;
}
