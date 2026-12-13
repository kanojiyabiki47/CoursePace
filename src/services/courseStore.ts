import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Course, CourseModule, StudyLog, UserProfile } from '../types/course';
import { MAX_COURSE_DAYS, MAX_VIDEO_MINUTES, sanitizeId, sanitizeText } from '../utils/courseMath';
import { MAX_ENCRYPTED_NOTES_CHARS, type VaultConfigRecord } from '../utils/e2ee';

type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;

async function commitBatchOperations(ops: BatchOp[]): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    for (const apply of slice) {
      apply(batch);
    }
    await batch.commit();
  }
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email: string
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: sanitizeId(uid),
      displayName: sanitizeText(displayName || 'Student', 120),
      email: sanitizeText(email || '', 200),
      dailyGoalMinutes: 60,
      streakDays: 0,
      lastStudyDate: '',
    };
    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateDailyGoalInCloud(uid: string, profile: UserProfile, dailyGoalMinutes: number) {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    await updateDoc(ref, {
      displayName: sanitizeText(profile.displayName || 'Student', 120),
      dailyGoalMinutes: Math.max(15, Math.min(360, Math.round(dailyGoalMinutes))),
      streakDays: profile.streakDays || 0,
      lastStudyDate: sanitizeText(profile.lastStudyDate || '', 20),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserCourses(uid: string): Promise<Course[]> {
  const path = `users/${uid}/courses`;
  try {
    const q = query(
      collection(db, 'users', uid, 'courses'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Course);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCourseModules(uid: string, courseId: string): Promise<CourseModule[]> {
  const path = `users/${uid}/courses/${courseId}/modules`;
  try {
    const q = query(
      collection(db, 'users', uid, 'courses', courseId, 'modules'),
      where('ownerId', '==', uid),
      where('courseId', '==', courseId),
      orderBy('dayNumber', 'asc'),
      limit(750)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CourseModule);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCourseWithModules(
  uid: string,
  course: Course,
  modules: CourseModule[]
): Promise<void> {
  const path = `users/${uid}/courses/${course.id}`;
  try {
    const courseRef = doc(db, 'users', uid, 'courses', course.id);
    const cleanCourse: Course = {
      id: sanitizeId(course.id),
      ownerId: uid,
      title: sanitizeText(course.title, 180) || 'YouTube Skill Mastery Course',
      channelName: sanitizeText(course.channelName, 120) || 'YouTube Creator',
      youtubeUrl: sanitizeText(course.youtubeUrl, 500) || 'https://www.youtube.com',
      youtubeVideoId: sanitizeText(course.youtubeVideoId, 32) || 'video',
      category: sanitizeText(course.category, 60) || 'Self-Paced Study',
      thumbnailUrl: sanitizeText(course.thumbnailUrl, 500),
      totalDurationMinutes: Math.max(
        10,
        Math.min(MAX_VIDEO_MINUTES, Math.round(course.totalDurationMinutes))
      ),
      dailyPaceMinutes: Math.max(15, Math.min(360, Math.round(course.dailyPaceMinutes))),
      totalDays: Math.max(1, Math.min(MAX_COURSE_DAYS, Math.round(modules.length))),
      completedDays: Math.max(0, Math.round(course.completedDays)),
      totalTasks: Math.max(1, Math.round(course.totalTasks)),
      completedTasks: Math.max(0, Math.round(course.completedTasks)),
      quizAverage: Math.max(0, Math.min(100, Math.round(course.quizAverage))),
      quizzesTaken: Math.max(0, Math.round(course.quizzesTaken)),
      status: 'active',
      ...(course.videoSummary
        ? { videoSummary: sanitizeText(course.videoSummary, 5000) }
        : {}),
      ...(course.masterStudyNotes
        ? { masterStudyNotes: sanitizeText(course.masterStudyNotes, 10000) }
        : {}),
      ...(Array.isArray(course.nextSteps) && course.nextSteps.length > 0
        ? {
            nextSteps: course.nextSteps
              .slice(0, 8)
              .map((s) => sanitizeText(s, 300))
              .filter(Boolean),
          }
        : {}),
    };

    const ops: BatchOp[] = [
      (batch) =>
        batch.set(courseRef, {
          ...cleanCourse,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
    ];

    for (const mod of modules) {
      const modId = sanitizeId(mod.id);
      const modRef = doc(db, 'users', uid, 'courses', cleanCourse.id, 'modules', modId);
      const cleanTasks = mod.tasks.slice(0, 10);
      ops.push((batch) =>
        batch.set(modRef, {
          id: modId,
          courseId: cleanCourse.id,
          ownerId: uid,
          dayNumber: mod.dayNumber,
          title: sanitizeText(mod.title, 180) || `Day ${mod.dayNumber}: Core Lesson`,
          summary: sanitizeText(mod.summary, 800) || `Focused ${mod.durationMinutes}-minute study segment.`,
          startSeconds: Math.max(0, Math.round(mod.startSeconds)),
          endSeconds: Math.max(1, Math.round(mod.endSeconds)),
          durationMinutes: Math.max(5, Math.min(360, Math.round(mod.durationMinutes))),
          completed: Boolean(mod.completed),
          tasks:
            cleanTasks.length > 0
              ? cleanTasks
              : [{ id: `t_${mod.dayNumber}_1`, label: 'Watch daily video segment', done: false }],
          keyConcepts: mod.keyConcepts.slice(0, 10).filter(Boolean),
          studyNotes: sanitizeText(mod.studyNotes, 5000),
          personalNotes: sanitizeText(mod.personalNotes, MAX_ENCRYPTED_NOTES_CHARS),
          quizQuestions: mod.quizQuestions.slice(0, 8),
          quizScore: Math.max(-1, Math.min(100, Math.round(mod.quizScore))),
          quizAttempts: Math.max(0, Math.round(mod.quizAttempts)),
          updatedAt: serverTimestamp(),
        })
      );
    }

    await commitBatchOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateModuleFields(
  uid: string,
  courseId: string,
  moduleId: string,
  fields: Partial<
    Pick<
      CourseModule,
      'tasks' | 'completed' | 'personalNotes' | 'quizScore' | 'quizAttempts' | 'studyNotes' | 'keyConcepts' | 'quizQuestions'
    >
  >
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}/modules/${moduleId}`;
  try {
    const ref = doc(db, 'users', uid, 'courses', courseId, 'modules', moduleId);
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (fields.tasks !== undefined) payload.tasks = fields.tasks.slice(0, 10);
    if (fields.completed !== undefined) payload.completed = fields.completed;
    if (fields.personalNotes !== undefined) {
      payload.personalNotes = sanitizeText(fields.personalNotes, MAX_ENCRYPTED_NOTES_CHARS);
    }
    if (fields.quizScore !== undefined) payload.quizScore = fields.quizScore;
    if (fields.quizAttempts !== undefined) payload.quizAttempts = fields.quizAttempts;
    if (fields.studyNotes !== undefined) payload.studyNotes = sanitizeText(fields.studyNotes, 5000);
    if (fields.keyConcepts !== undefined) payload.keyConcepts = fields.keyConcepts.slice(0, 10);
    if (fields.quizQuestions !== undefined) payload.quizQuestions = fields.quizQuestions.slice(0, 8);

    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCourseProgressInCloud(
  uid: string,
  courseId: string,
  stats: {
    completedDays: number;
    completedTasks: number;
    totalTasks?: number;
    quizAverage: number;
    quizzesTaken: number;
  }
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  try {
    const ref = doc(db, 'users', uid, 'courses', courseId);
    const payload: Record<string, unknown> = {
      completedDays: stats.completedDays,
      completedTasks: stats.completedTasks,
      quizAverage: stats.quizAverage,
      quizzesTaken: stats.quizzesTaken,
      updatedAt: serverTimestamp(),
    };
    if (typeof stats.totalTasks === 'number' && stats.totalTasks >= 1) {
      payload.totalTasks = Math.round(stats.totalTasks);
    }
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCoursePaceInCloud(
  uid: string,
  courseId: string,
  dailyPaceMinutes: number
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  try {
    const ref = doc(db, 'users', uid, 'courses', courseId);
    await updateDoc(ref, {
      dailyPaceMinutes: Math.max(15, Math.min(360, Math.round(dailyPaceMinutes))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCourseSummaryInCloud(
  uid: string,
  courseId: string,
  summaryData: {
    videoSummary: string;
    masterStudyNotes: string;
    nextSteps: string[];
  }
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  try {
    const ref = doc(db, 'users', uid, 'courses', courseId);
    await updateDoc(ref, {
      videoSummary: sanitizeText(summaryData.videoSummary, 5000),
      masterStudyNotes: sanitizeText(summaryData.masterStudyNotes, 10000),
      nextSteps: summaryData.nextSteps
        .slice(0, 8)
        .map((s) => sanitizeText(s, 300))
        .filter(Boolean),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rebalanceCourseScheduleInCloud(
  uid: string,
  courseId: string,
  dailyPaceMinutes: number,
  nextModules: CourseModule[],
  previousModuleIds: string[],
  totalTasks: number
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  try {
    const courseRef = doc(db, 'users', uid, 'courses', courseId);
    const ops: BatchOp[] = [
      (batch) =>
        batch.update(courseRef, {
          dailyPaceMinutes: Math.max(15, Math.min(360, Math.round(dailyPaceMinutes))),
          totalDays: Math.max(1, Math.min(MAX_COURSE_DAYS, nextModules.length)),
          totalTasks: Math.max(1, totalTasks),
          updatedAt: serverTimestamp(),
        }),
    ];

    const nextIds = new Set(nextModules.map((m) => sanitizeId(m.id)));
    for (const prevId of previousModuleIds) {
      const cleanPrevId = sanitizeId(prevId);
      if (!nextIds.has(cleanPrevId)) {
        ops.push((batch) =>
          batch.delete(doc(db, 'users', uid, 'courses', courseId, 'modules', cleanPrevId))
        );
      }
    }

    const prevIdSet = new Set(previousModuleIds.map((id) => sanitizeId(id)));
    for (const mod of nextModules) {
      const modId = sanitizeId(mod.id);
      const modRef = doc(db, 'users', uid, 'courses', courseId, 'modules', modId);
      if (prevIdSet.has(modId)) {
        if (!mod.completed) {
          ops.push((batch) =>
            batch.update(modRef, {
              dayNumber: mod.dayNumber,
              title: sanitizeText(mod.title, 180) || `Day ${mod.dayNumber}: Core Lesson`,
              summary: sanitizeText(mod.summary, 800) || 'Focused segment.',
              startSeconds: Math.max(0, Math.round(mod.startSeconds)),
              endSeconds: Math.max(1, Math.round(mod.endSeconds)),
              durationMinutes: Math.max(5, Math.min(360, Math.round(mod.durationMinutes))),
              tasks: mod.tasks.slice(0, 10),
              completed: Boolean(mod.completed),
              updatedAt: serverTimestamp(),
            })
          );
        }
      } else {
        ops.push((batch) =>
          batch.set(modRef, {
            id: modId,
            courseId: sanitizeId(courseId),
            ownerId: uid,
            dayNumber: mod.dayNumber,
            title: sanitizeText(mod.title, 180) || `Day ${mod.dayNumber}: Core Lesson`,
            summary: sanitizeText(mod.summary, 800) || 'Focused segment.',
            startSeconds: Math.max(0, Math.round(mod.startSeconds)),
            endSeconds: Math.max(1, Math.round(mod.endSeconds)),
            durationMinutes: Math.max(5, Math.min(360, Math.round(mod.durationMinutes))),
            completed: Boolean(mod.completed),
            tasks: mod.tasks.slice(0, 10),
            keyConcepts: mod.keyConcepts.slice(0, 10),
            studyNotes: sanitizeText(mod.studyNotes, 5000),
            personalNotes: sanitizeText(mod.personalNotes, MAX_ENCRYPTED_NOTES_CHARS),
            quizQuestions: mod.quizQuestions.slice(0, 8),
            quizScore: Math.max(-1, Math.min(100, Math.round(mod.quizScore))),
            quizAttempts: Math.max(0, Math.round(mod.quizAttempts)),
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    await commitBatchOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCourseFromCloud(
  uid: string,
  courseId: string,
  moduleIds: string[],
  logIds: string[] = []
): Promise<void> {
  const path = `users/${uid}/courses/${courseId}`;
  try {
    const ops: BatchOp[] = moduleIds.map(
      (modId) => (batch) =>
        batch.delete(doc(db, 'users', uid, 'courses', courseId, 'modules', modId))
    );
    for (const logId of logIds) {
      ops.push((batch) => batch.delete(doc(db, 'users', uid, 'studyLogs', logId)));
    }
    ops.push((batch) => batch.delete(doc(db, 'users', uid, 'courses', courseId)));
    await commitBatchOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchStudyLogs(uid: string): Promise<StudyLog[]> {
  const path = `users/${uid}/studyLogs`;
  try {
    const q = query(
      collection(db, 'users', uid, 'studyLogs'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StudyLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addStudyLogToCloud(uid: string, log: StudyLog): Promise<void> {
  const path = `users/${uid}/studyLogs/${log.id}`;
  try {
    const ref = doc(db, 'users', uid, 'studyLogs', log.id);
    await setDoc(ref, {
      id: sanitizeId(log.id),
      ownerId: uid,
      date: log.date,
      courseId: sanitizeId(log.courseId),
      courseTitle: sanitizeText(log.courseTitle, 180),
      minutesStudied: Math.max(1, Math.min(600, Math.round(log.minutesStudied))),
      tasksCompleted: Math.max(0, Math.min(50, Math.round(log.tasksCompleted))),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStudyLogFromCloud(uid: string, logId: string): Promise<void> {
  const path = `users/${uid}/studyLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'studyLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudVaultConfig(uid: string): Promise<VaultConfigRecord | null> {
  const path = `users/${uid}/security/vault`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'security', 'vault'));
    return snap.exists() ? (snap.data() as VaultConfigRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudVaultConfig(
  uid: string,
  record: VaultConfigRecord
): Promise<void> {
  const path = `users/${uid}/security/vault`;
  try {
    const ref = doc(db, 'users', uid, 'security', 'vault');
    await setDoc(ref, {
      id: 'vault',
      ownerId: uid,
      version: 1,
      kdf: 'PBKDF2-SHA256',
      iterations: Math.max(100_000, Math.min(1_000_000, Math.round(record.iterations))),
      saltB64: sanitizeText(record.saltB64, 128),
      verifierCiphertext: sanitizeText(record.verifierCiphertext, 512),
      fingerprint: sanitizeText(record.fingerprint, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudVaultConfig(uid: string): Promise<void> {
  const path = `users/${uid}/security/vault`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'security', 'vault'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchRotateEncryptedNotesInCloud(
  uid: string,
  updates: Array<{ courseId: string; moduleId: string; encryptedPersonalNotes: string }>
): Promise<void> {
  if (updates.length === 0) return;
  const path = `users/${uid}/courses`;
  try {
    const ops: BatchOp[] = updates.map((item) => (batch) => {
      const ref = doc(
        db,
        'users',
        uid,
        'courses',
        sanitizeId(item.courseId),
        'modules',
        sanitizeId(item.moduleId)
      );
      batch.update(ref, {
        personalNotes: sanitizeText(item.encryptedPersonalNotes, MAX_ENCRYPTED_NOTES_CHARS),
        updatedAt: serverTimestamp(),
      });
    });
    await commitBatchOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

