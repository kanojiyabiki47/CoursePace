import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ROOM_MEMBERS,
  StudyRoomError,
  StudyRoomStore,
  sanitizeSharedCoursePayload,
} from './serverRooms.ts';
import type { Course, CourseModule } from './src/types/course.ts';

function makeSampleCourse(): { course: Course; modules: CourseModule[] } {
  const course: Course = {
    id: 'crs_demo_1',
    ownerId: 'user_abc',
    title: 'System Design 20-Hour Bootcamp',
    channelName: 'Tech Academy',
    youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    youtubeVideoId: 'dQw4w9WgXcQ',
    category: 'Systems',
    thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    totalDurationMinutes: 120,
    dailyPaceMinutes: 60,
    totalDays: 2,
    completedDays: 1,
    totalTasks: 2,
    completedTasks: 1,
    quizAverage: 100,
    quizzesTaken: 1,
    status: 'active',
    videoSummary: 'Comprehensive systems overview.',
    masterStudyNotes: '### Notes\n- Load balancing',
    nextSteps: ['Build a mini cache'],
  };
  const modules: CourseModule[] = [
    {
      id: 'day_1',
      courseId: 'crs_demo_1',
      ownerId: 'user_abc',
      dayNumber: 1,
      title: 'Day 1: Caching & CDNs',
      summary: 'Learn edge caching',
      startSeconds: 0,
      endSeconds: 3600,
      durationMinutes: 60,
      completed: true,
      tasks: [{ id: 't1', label: 'Watch segment', done: true }],
      keyConcepts: ['CDN', 'TTL'],
      studyNotes: 'Public curriculum notes',
      personalNotes: 'E2EE:v1:SECRET_PRIVATE_NOTE_DO_NOT_SHARE',
      quizQuestions: [],
      quizScore: 95,
      quizAttempts: 1,
    },
    {
      id: 'day_2',
      courseId: 'crs_demo_1',
      ownerId: 'user_abc',
      dayNumber: 2,
      title: 'Day 2: Sharding',
      summary: 'Partitioning basics',
      startSeconds: 3600,
      endSeconds: 7200,
      durationMinutes: 60,
      completed: false,
      tasks: [{ id: 't2', label: 'Watch part 2', done: false }],
      keyConcepts: ['Consistent Hashing'],
      studyNotes: 'Public day 2 notes',
      personalNotes: 'Plain private diary note',
      quizQuestions: [],
      quizScore: -1,
      quizAttempts: 0,
    },
  ];
  return { course, modules };
}

test('sanitizeSharedCoursePayload strictly strips personalNotes and resets personal progress', () => {
  const { course, modules } = makeSampleCourse();
  const sanitized = sanitizeSharedCoursePayload(course, modules);

  assert.equal(sanitized.course.title, 'System Design 20-Hour Bootcamp');
  assert.equal(sanitized.course.completedDays, 0);
  assert.equal(sanitized.modules.length, 2);
  for (const mod of sanitized.modules) {
    assert.equal(mod.personalNotes, '');
    assert.equal(mod.completed, false);
    assert.equal(mod.quizScore, -1);
    assert.ok(mod.tasks.every((t) => t.done === false));
  }
});

test('StudyRoomStore enforces strict maximum of 5 members per room', () => {
  const store = new StudyRoomStore();
  const { course, modules } = makeSampleCourse();

  const created = store.createRoom({
    hostName: 'Alice',
    course,
    modules,
  });
  assert.equal(created.room.maxMembers, MAX_ROOM_MEMBERS);
  assert.equal(created.room.members.length, 1);

  // Seats 2..5 succeed
  for (let i = 2; i <= MAX_ROOM_MEMBERS; i++) {
    const joined = store.joinRoom({
      roomCode: created.roomCode,
      memberName: `Friend ${i}`,
    });
    assert.equal(joined.room.members.length, i);
  }

  // Seat 6 MUST be rejected with ROOM_FULL
  assert.throws(
    () =>
      store.joinRoom({
        roomCode: created.roomCode,
        memberName: 'Sixth Person',
      }),
    (err: unknown) => err instanceof StudyRoomError && err.code === 'ROOM_FULL' && err.status === 403
  );
});

test('StudyRoomStore verifies optional passcode and authenticates member tokens cleanly', () => {
  const store = new StudyRoomStore();
  const { course, modules } = makeSampleCourse();

  const created = store.createRoom({
    hostName: 'Host',
    passcode: 'study42',
    course,
    modules,
  });

  const preview = store.getRoomPreview(created.roomCode);
  assert.equal(preview.requiresPasscode, true);
  assert.equal(preview.memberCount, 1);

  assert.throws(
    () =>
      store.joinRoom({
        roomCode: created.roomCode,
        memberName: 'Bob',
        passcode: 'wrong',
      }),
    (err: unknown) => err instanceof StudyRoomError && err.code === 'INVALID_PASSCODE'
  );

  const bob = store.joinRoom({
    roomCode: created.roomCode,
    memberName: 'Bob',
    passcode: 'study42',
  });
  assert.equal(bob.room.members.length, 2);

  // Playback sync with wrong token fails
  assert.throws(
    () =>
      store.updatePlayback({
        roomCode: created.roomCode,
        memberId: bob.memberId,
        memberToken: 'forged-token',
        dayNumber: 2,
        videoSeconds: 3615,
        isPlaying: true,
      }),
    (err: unknown) => err instanceof StudyRoomError && err.code === 'UNAUTHORIZED'
  );

  // Valid token updates shared playback and chat
  const synced = store.updatePlayback({
    roomCode: created.roomCode,
    memberId: bob.memberId,
    memberToken: bob.memberToken,
    dayNumber: 2,
    videoSeconds: 3640,
    isPlaying: true,
  });
  assert.equal(synced.playback.dayNumber, 2);
  assert.equal(synced.playback.videoSeconds, 3640);
  assert.equal(synced.playback.isPlaying, true);

  const cheer = store.sendCheer({
    roomCode: created.roomCode,
    memberId: bob.memberId,
    memberToken: bob.memberToken,
    cheerType: 'fire',
  });
  assert.equal(cheer.message.kind, 'cheer');
  assert.equal(cheer.message.cheerType, 'fire');
});

test('StudyRoomStore frees seat on leave and promotes new host when host leaves', () => {
  const store = new StudyRoomStore();
  const { course, modules } = makeSampleCourse();

  const host = store.createRoom({ hostName: 'Host', course, modules });
  const friend = store.joinRoom({ roomCode: host.roomCode, memberName: 'Peer' });

  const afterLeave = store.leaveRoom(host.roomCode, host.memberId, host.memberToken);
  assert.equal(afterLeave.roomDeleted, false);
  assert.equal(afterLeave.room?.members.length, 1);
  assert.equal(afterLeave.room?.members[0].id, friend.memberId);
  assert.equal(afterLeave.room?.members[0].isHost, true);

  const lastLeave = store.leaveRoom(host.roomCode, friend.memberId, friend.memberToken);
  assert.equal(lastLeave.roomDeleted, true);
  assert.equal(lastLeave.room, null);
});

test('StudyRoomStore syncs playbackRate/action and stores bounded timestamp reactions', () => {
  const store = new StudyRoomStore();
  const { course, modules } = makeSampleCourse();

  const host = store.createRoom({ hostName: 'Alex', course, modules });
  const peer = store.joinRoom({ roomCode: host.roomCode, memberName: 'Sam' });

  const speedSynced = store.updatePlayback({
    roomCode: host.roomCode,
    memberId: peer.memberId,
    memberToken: peer.memberToken,
    dayNumber: 1,
    videoSeconds: 185,
    isPlaying: true,
    playbackRate: 1.5,
    action: 'speed',
  });
  assert.equal(speedSynced.playback.playbackRate, 1.5);
  assert.equal(speedSynced.playback.lastAction, 'speed');
  assert.equal(speedSynced.playback.updatedByName, 'Sam');

  const reactionRes = store.sendTimestampReaction({
    roomCode: host.roomCode,
    memberId: peer.memberId,
    memberToken: peer.memberToken,
    reactionType: 'lightbulb',
    dayNumber: 1,
    videoSeconds: 192,
  });
  assert.equal(reactionRes.reaction.reactionType, 'lightbulb');
  assert.equal(reactionRes.reaction.videoSeconds, 192);
  assert.equal(reactionRes.room.reactions.length, 1);
  assert.equal(reactionRes.room.reactions[0].memberName, 'Sam');
});
