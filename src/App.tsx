import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useScroll } from 'motion/react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import type { Course, CourseModule, StudyLog, UserProfile } from './types/course';
import { getSampleCourses, getSampleStudyLogs, SAMPLE_THUMBNAIL_FALLBACKS } from './data/sampleCourses';
import {
  computeCourseProgress,
  computeStudyStreak,
  computeWeeklyGoalAndMilestones,
  getLocalDateIso,
  getWeeklyShieldStatus,
  pruneOrphanedStudyLogs,
  rebalanceCourseSchedule,
  removeCourseArtifacts,
  resolveSafeThumbnailUrl,
  sanitizeId,
  shiftIsoDate,
} from './utils/courseMath';
import {
  buildAchievementSnapshot,
  detectAchievementEvents,
  type AchievementSnapshot,
  type CelebrationEvent,
} from './utils/celebration';
import {
  computePublicFingerprint,
  createPassphraseVaultRecord,
  createSecurityCodeRecord,
  decryptText,
  encryptText,
  generateDeviceKey,
  importDeviceKey,
  isEncryptedPayload,
  unlockPassphraseVault,
  verifySecurityCode,
  type SecurityCodeRecord,
  type VaultConfigRecord,
  type VaultMode,
} from './utils/e2ee';
import {
  addStudyLogToCloud,
  batchRotateEncryptedNotesInCloud,
  deleteCloudVaultConfig,
  deleteCourseFromCloud,
  deleteStudyLogFromCloud,
  ensureUserProfile,
  fetchCloudVaultConfig,
  fetchCourseModules,
  fetchStudyLogs,
  fetchUserCourses,
  rebalanceCourseScheduleInCloud,
  saveCloudVaultConfig,
  saveCourseWithModules,
  updateCoursePaceInCloud,
  updateCourseProgressInCloud,
  updateCourseSummaryInCloud,
  updateDailyGoalInCloud,
  updateModuleFields,
} from './services/courseStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header, MobileBottomNav, type ActiveRoute } from './components/Header';
import { AnimatedBackdrop } from './components/AnimatedBackdrop';
import {
  AppearanceSettingsDrawer,
  type StudioTabId,
} from './components/AppearanceSettingsDrawer';
import { LoadingPage } from './components/LoadingPage';
import { CelebrationBurst } from './components/CelebrationBurst';
import { SecurityLockOverlay } from './components/SecurityLockOverlay';
import { CourseLibraryView } from './components/CourseLibraryView';
import { NewCourseView } from './components/NewCourseView';
import { CourseWorkspaceView } from './components/CourseWorkspaceView';
import { TodaysPlanView } from './components/TodaysPlanView';
import { TrackerView } from './components/TrackerView';
import { StudyRoomView } from './components/StudyRoomView';
import type { ActiveRoomCredentials, RoomPublicState } from './types/studyRoom';
import {
  ACCENT_OPTIONS,
  DEFAULT_STYLE_PREFERENCES,
  TEXT_TONE_OPTIONS,
  isDarkTheme,
  parseStoredPreferences,
  type StylePreferences,
} from './utils/theme';

const GUEST_STORAGE_KEY = 'coursepace_guest_state_v1';
const STYLE_PREFS_KEY = 'coursepace_style_prefs_v1';
const DEVICE_KEY_STORAGE_KEY = 'coursepace_device_key_v1';
const LOCAL_VAULT_CONFIG_KEY = 'coursepace_vault_config_v1';
const SECURITY_CODE_KEY = 'coursepace_security_code_v1';

function loadSecurityCodeRecord(): SecurityCodeRecord | null {
  try {
    const raw = localStorage.getItem(SECURITY_CODE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SecurityCodeRecord;
    if (
      parsed &&
      parsed.version === 1 &&
      typeof parsed.saltB64 === 'string' &&
      typeof parsed.hashB64 === 'string' &&
      typeof parsed.codeLength === 'number'
    ) {
      return parsed;
    }
  } catch {
    // ignore malformed code record
  }
  return null;
}

function saveSecurityCodeRecord(record: SecurityCodeRecord | null) {
  try {
    if (!record) {
      localStorage.removeItem(SECURITY_CODE_KEY);
    } else {
      localStorage.setItem(SECURITY_CODE_KEY, JSON.stringify(record));
    }
  } catch {
    // ignore storage errors
  }
}

function noteCacheKey(courseId: string, moduleId: string): string {
  return `${courseId}::${moduleId}`;
}

function loadLocalVaultConfig(): VaultConfigRecord | null {
  try {
    const raw = localStorage.getItem(LOCAL_VAULT_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VaultConfigRecord;
    if (
      parsed &&
      parsed.id === 'vault' &&
      parsed.kdf === 'PBKDF2-SHA256' &&
      typeof parsed.saltB64 === 'string' &&
      typeof parsed.verifierCiphertext === 'string' &&
      typeof parsed.fingerprint === 'string'
    ) {
      return parsed;
    }
  } catch {
    // ignore malformed vault record
  }
  return null;
}

function loadStylePrefs(): StylePreferences {
  try {
    return parseStoredPreferences(localStorage.getItem(STYLE_PREFS_KEY));
  } catch {
    return parseStoredPreferences(null);
  }
}

interface GuestState {
  courses: Course[];
  modulesByCourse: Record<string, CourseModule[]>;
  studyLogs: StudyLog[];
  dailyGoalMinutes: number;
}

function loadGuestState(): GuestState {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as GuestState;
      if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray(parsed.courses) &&
        parsed.modulesByCourse &&
        typeof parsed.modulesByCourse === 'object'
      ) {
        const cleanModules: Record<string, CourseModule[]> = {};
        for (const [k, v] of Object.entries(parsed.modulesByCourse)) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
          if (Array.isArray(v)) cleanModules[k] = v;
        }
        const validCourses = parsed.courses
          .filter(
            (c): c is Course =>
              Boolean(c) &&
              typeof c === 'object' &&
              typeof c.id === 'string' &&
              typeof c.title === 'string' &&
              typeof c.totalDurationMinutes === 'number'
          )
          .map((c) => ({
            ...c,
            thumbnailUrl: resolveSafeThumbnailUrl(
              c.thumbnailUrl || '',
              c.youtubeVideoId,
              SAMPLE_THUMBNAIL_FALLBACKS
            ),
          }));
        const rawLogs = Array.isArray(parsed.studyLogs) ? parsed.studyLogs : [];
        return {
          courses: validCourses,
          modulesByCourse: cleanModules,
          studyLogs: pruneOrphanedStudyLogs(validCourses, rawLogs),
          dailyGoalMinutes:
            typeof parsed.dailyGoalMinutes === 'number' && parsed.dailyGoalMinutes >= 15
              ? parsed.dailyGoalMinutes
              : 60,
        };
      }
    }
  } catch {
    // ignore corrupted local storage and re-seed
  }

  const samples = getSampleCourses('guest');
  const modulesByCourse: Record<string, CourseModule[]> = {};
  for (const b of samples) {
    modulesByCourse[b.course.id] = b.modules;
  }
  return {
    courses: samples.map((s) => s.course),
    modulesByCourse,
    studyLogs: getSampleStudyLogs('guest'),
    dailyGoalMinutes: 60,
  };
}

function saveGuestState(state: GuestState) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

const SHIELD_STORAGE_KEY = 'coursepace_streak_shields_v1';

function loadShieldedDates(): string[] {
  try {
    const raw = localStorage.getItem(SHIELD_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
      .slice(-60);
  } catch {
    return [];
  }
}

function saveShieldedDates(dates: string[]) {
  try {
    localStorage.setItem(SHIELD_STORAGE_KEY, JSON.stringify(dates.slice(-60)));
  } catch {
    // ignore storage quota errors
  }
}

function AppContent() {
  const [initialGuest] = useState<GuestState>(() => loadGuestState());
  const [initialLocalVault] = useState<VaultConfigRecord | null>(() => loadLocalVaultConfig());
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [loadingModulesCourseId, setLoadingModulesCourseId] = useState<string>('');

  const [initialInviteCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const raw = new URLSearchParams(window.location.search).get('room') || '';
      const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      return clean.length >= 4 && clean.length <= 8 ? clean : '';
    } catch {
      return '';
    }
  });
  const [activeRoute, setActiveRoute] = useState<ActiveRoute>(() =>
    initialInviteCode ? 'rooms' : 'courses'
  );
  const [activeCourseId, setActiveCourseId] = useState<string>(
    initialGuest.courses[0]?.id || ''
  );
  const [workspaceAutoPlayKey, setWorkspaceAutoPlayKey] = useState<number>(0);
  const [roomJoinCode, setRoomJoinCode] = useState<string>(initialInviteCode);
  const [roomCreateCourseId, setRoomCreateCourseId] = useState<string>('');
  const [activeRoomSession, setActiveRoomSession] = useState<{
    credentials: ActiveRoomCredentials | null;
    room: RoomPublicState | null;
  }>({ credentials: null, room: null });
  const [prefillYoutubeUrl, setPrefillYoutubeUrl] = useState<string>('');
  const [prefillPaceMinutes, setPrefillPaceMinutes] = useState<number>(60);
  const [prefillPlaybackSpeed, setPrefillPlaybackSpeed] = useState<number>(1);
  const [authError, setAuthError] = useState<string>('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<StudioTabId>('themes');

  const [courses, setCourses] = useState<Course[]>(initialGuest.courses);
  const [modulesByCourse, setModulesByCourse] = useState<Record<string, CourseModule[]>>(
    initialGuest.modulesByCourse
  );
  const [studyLogs, setStudyLogs] = useState<StudyLog[]>(initialGuest.studyLogs);
  const [shieldedDates, setShieldedDates] = useState<string[]>(() => loadShieldedDates());
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState<number>(initialGuest.dailyGoalMinutes);
  const [stylePrefs, setStylePrefs] = useState<StylePreferences>(() => loadStylePrefs());
  const [launchReady, setLaunchReady] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) {
      return true;
    }
    return false;
  });

  // End-to-End Encryption Vault State
  const activeCryptoKeyRef = useRef<CryptoKey | null>(null);
  const encryptedNotesCacheRef = useRef<Record<string, string>>({});
  const [vaultMode, setVaultMode] = useState<VaultMode>(() =>
    initialLocalVault ? 'passphrase' : 'device-key'
  );
  const [vaultLocked, setVaultLocked] = useState<boolean>(() => Boolean(initialLocalVault));
  const [vaultConfig, setVaultConfig] = useState<VaultConfigRecord | null>(initialLocalVault);
  const [vaultFingerprint, setVaultFingerprint] = useState<string>(
    initialLocalVault?.fingerprint || ''
  );
  const [initialSecurityCode] = useState<SecurityCodeRecord | null>(() =>
    loadSecurityCodeRecord()
  );
  const [securityCodeRecord, setSecurityCodeRecord] = useState<SecurityCodeRecord | null>(
    initialSecurityCode
  );
  const [appLocked, setAppLocked] = useState<boolean>(() => Boolean(initialSecurityCode?.lockOnOpen));
  const { scrollYProgress } = useScroll();
  const [celebrationEvent, setCelebrationEvent] = useState<CelebrationEvent | null>(null);
  const prevAchievementRef = useRef<AchievementSnapshot | null>(null);
  const skipAchievementCheckRef = useRef<boolean>(false);
  const prevOwnerKeyRef = useRef<string>('guest');

  useEffect(() => {
    if (launchReady) return;
    if (stylePrefs.reduceMotion) {
      setLaunchReady(true);
      return;
    }
    const timer = window.setTimeout(() => setLaunchReady(true), 700);
    return () => window.clearTimeout(timer);
  }, [launchReady, stylePrefs.reduceMotion]);

  const prevPaletteKeyRef = useRef<string>('');

  useEffect(() => {
    const root = document.documentElement;
    const paletteKey = `${stylePrefs.theme}|${stylePrefs.glassMode}|${stylePrefs.textTone}|${stylePrefs.accentColor}`;
    const paletteChanged =
      prevPaletteKeyRef.current !== '' && prevPaletteKeyRef.current !== paletteKey;
    prevPaletteKeyRef.current = paletteKey;

    if (paletteChanged) {
      root.classList.add('cp-theme-switching');
    }

    const dark = isDarkTheme(stylePrefs.theme);
    root.setAttribute('data-theme', stylePrefs.theme);
    root.setAttribute('data-font', stylePrefs.fontStyle);
    root.setAttribute('data-glass', stylePrefs.glassMode);
    root.setAttribute('data-reduce-motion', stylePrefs.reduceMotion ? 'true' : 'false');
    root.setAttribute('data-motion-intensity', stylePrefs.animationIntensity || 'intense');
    root.classList.toggle('dark', dark);

    document.body.setAttribute('data-bg-pattern', stylePrefs.bgPattern);

    // Surface opacity & glass blur/saturation controls
    const alpha = Math.max(0.5, Math.min(1, stylePrefs.surfaceOpacity / 100));
    const glassAlpha =
      stylePrefs.glassMode === 'solid'
        ? alpha
        : stylePrefs.glassMode === 'liquid'
        ? Math.max(0.42, alpha - 0.18)
        : stylePrefs.glassMode === 'prism_edge'
        ? Math.max(0.44, alpha - 0.16)
        : stylePrefs.glassMode === 'crystal'
        ? Math.max(0.45, alpha - 0.14)
        : stylePrefs.glassMode === 'velvet'
        ? Math.max(0.58, alpha - 0.04)
        : stylePrefs.glassMode === 'smoked'
        ? Math.max(0.56, alpha - 0.06)
        : Math.max(0.5, alpha - 0.08);
    const blurPx =
      stylePrefs.glassMode === 'solid'
        ? '0px'
        : stylePrefs.glassMode === 'crystal'
        ? '34px'
        : stylePrefs.glassMode === 'velvet'
        ? '36px'
        : stylePrefs.glassMode === 'liquid'
        ? '28px'
        : stylePrefs.glassMode === 'prism_edge'
        ? '30px'
        : stylePrefs.glassMode === 'smoked'
        ? '26px'
        : '22px';
    const satPct =
      stylePrefs.glassMode === 'solid'
        ? '100%'
        : stylePrefs.glassMode === 'liquid'
        ? '210%'
        : stylePrefs.glassMode === 'prism_edge'
        ? '225%'
        : stylePrefs.glassMode === 'crystal'
        ? '185%'
        : stylePrefs.glassMode === 'velvet'
        ? '145%'
        : stylePrefs.glassMode === 'smoked'
        ? '155%'
        : '165%';
    const rimColor =
      stylePrefs.glassMode === 'liquid' || stylePrefs.glassMode === 'prism_edge'
        ? dark
          ? 'rgba(255, 255, 255, 0.26)'
          : 'rgba(255, 255, 255, 0.96)'
        : dark
        ? 'rgba(255, 255, 255, 0.1)'
        : 'rgba(255, 255, 255, 0.75)';

    root.style.setProperty('--cp-card-alpha', alpha.toFixed(2));
    root.style.setProperty('--cp-glass-alpha', glassAlpha.toFixed(2));
    root.style.setProperty('--cp-glass-blur', blurPx);
    root.style.setProperty('--cp-glass-sat', satPct);
    root.style.setProperty('--cp-glass-rim', rimColor);

    const radiusPx =
      stylePrefs.cardRadius === 'compact'
        ? '12px'
        : stylePrefs.cardRadius === 'soft'
        ? '28px'
        : '20px';
    root.style.setProperty('--cp-card-radius', radiusPx);

    // Optional Text Tone Override
    const toneCfg = TEXT_TONE_OPTIONS.find((t) => t.id === stylePrefs.textTone);
    if (toneCfg && toneCfg.id !== 'auto') {
      root.style.setProperty('--cp-text', dark ? toneCfg.darkPrimary : toneCfg.lightPrimary);
      root.style.setProperty('--cp-text-muted', dark ? toneCfg.darkMuted : toneCfg.lightMuted);
    } else {
      root.style.removeProperty('--cp-text');
      root.style.removeProperty('--cp-text-muted');
    }

    // Optional Accent Color & Multi-Color Blend Override
    const accentCfg = ACCENT_OPTIONS.find((a) => a.id === stylePrefs.accentColor);
    if (accentCfg && accentCfg.id !== 'theme') {
      root.style.setProperty('--cp-accent', dark ? accentCfg.darkAccent : accentCfg.lightAccent);
      root.style.setProperty('--cp-accent-hover', dark ? accentCfg.darkHover : accentCfg.lightHover);
      root.style.setProperty('--cp-accent-text', dark ? accentCfg.darkText : accentCfg.lightText);
      root.style.setProperty('--cp-accent-soft', `rgba(${accentCfg.softRgb}, ${dark ? 0.16 : 0.1})`);
      root.style.setProperty('--cp-accent-grad', dark ? accentCfg.darkGrad : accentCfg.lightGrad);
      root.style.setProperty('--cp-accent-rgb-1', accentCfg.softRgb);
      root.style.setProperty('--cp-accent-rgb-2', accentCfg.secondaryRgb);
      root.style.setProperty('--cp-accent-rgb-3', accentCfg.tertiaryRgb);
    } else {
      root.style.removeProperty('--cp-accent');
      root.style.removeProperty('--cp-accent-hover');
      root.style.removeProperty('--cp-accent-text');
      root.style.removeProperty('--cp-accent-soft');
      root.style.removeProperty('--cp-accent-grad');
      root.style.removeProperty('--cp-accent-rgb-1');
      root.style.removeProperty('--cp-accent-rgb-2');
      root.style.removeProperty('--cp-accent-rgb-3');
    }

    if (paletteChanged) {
      void root.offsetWidth;
      requestAnimationFrame(() => {
        root.classList.remove('cp-theme-switching');
      });
    }

    try {
      localStorage.setItem(STYLE_PREFS_KEY, JSON.stringify(stylePrefs));
    } catch {
      // ignore storage quota errors
    }
  }, [stylePrefs]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeRoute, activeCourseId]);

  const ensureDeviceKey = useCallback(async (): Promise<{ key: CryptoKey; fingerprint: string }> => {
    let rawB64 = '';
    try {
      rawB64 = localStorage.getItem(DEVICE_KEY_STORAGE_KEY) || '';
    } catch {
      rawB64 = '';
    }
    if (rawB64) {
      try {
        const key = await importDeviceKey(rawB64);
        const fingerprint = await computePublicFingerprint(`device:${rawB64.slice(0, 24)}`);
        return { key, fingerprint };
      } catch {
        // regenerate if corrupted
      }
    }
    const created = await generateDeviceKey();
    try {
      localStorage.setItem(DEVICE_KEY_STORAGE_KEY, created.rawB64);
    } catch {
      // ignore storage quota errors
    }
    const fingerprint = await computePublicFingerprint(`device:${created.rawB64.slice(0, 24)}`);
    return { key: created.key, fingerprint };
  }, []);

  const decryptModuleList = useCallback(
    async (
      courseId: string,
      mods: CourseModule[],
      key: CryptoKey | null
    ): Promise<CourseModule[]> => {
      return Promise.all(
        mods.map(async (m) => {
          const k = noteCacheKey(courseId, m.id);
          const rawNote = m.personalNotes || '';
          if (isEncryptedPayload(rawNote)) {
            encryptedNotesCacheRef.current[k] = rawNote;
            if (!key) return m;
            try {
              const plain = await decryptText(rawNote, key);
              return { ...m, personalNotes: plain };
            } catch {
              return m;
            }
          }
          return m;
        })
      );
    },
    []
  );

  const loadGuestIntoState = useCallback(async () => {
    const guest = loadGuestState();
    const localVault = loadLocalVaultConfig();

    if (localVault) {
      activeCryptoKeyRef.current = null;
      setVaultMode('passphrase');
      setVaultConfig(localVault);
      setVaultFingerprint(localVault.fingerprint);
      setVaultLocked(true);
      for (const [cId, mods] of Object.entries(guest.modulesByCourse)) {
        for (const m of mods) {
          if (isEncryptedPayload(m.personalNotes)) {
            encryptedNotesCacheRef.current[noteCacheKey(cId, m.id)] = m.personalNotes;
          }
        }
      }
      setCourses(guest.courses);
      setModulesByCourse(guest.modulesByCourse);
    } else {
      const dev = await ensureDeviceKey();
      activeCryptoKeyRef.current = dev.key;
      setVaultMode('device-key');
      setVaultConfig(null);
      setVaultFingerprint(dev.fingerprint);
      setVaultLocked(false);
      const decryptedMap: Record<string, CourseModule[]> = {};
      for (const [cId, mods] of Object.entries(guest.modulesByCourse)) {
        decryptedMap[cId] = await decryptModuleList(cId, mods, dev.key);
      }
      setCourses(guest.courses);
      setModulesByCourse(decryptedMap);
    }

    setStudyLogs(guest.studyLogs);
    setDailyGoalMinutes(guest.dailyGoalMinutes);
    setActiveCourseId((curr) => curr || guest.courses[0]?.id || '');
  }, [decryptModuleList, ensureDeviceKey]);

  // Persist encrypted guest state to localStorage (personalNotes always stored as E2EE:v1:...)
  useEffect(() => {
    if (authLoading || user) return;
    let cancelled = false;

    async function persistEncryptedGuest() {
      const key = activeCryptoKeyRef.current;
      const saltTag = vaultConfig?.saltB64 || 'dev';
      const encryptedModulesByCourse: Record<string, CourseModule[]> = {};

      for (const [cId, mods] of Object.entries(modulesByCourse)) {
        encryptedModulesByCourse[cId] = await Promise.all(
          mods.map(async (m) => {
            const k = noteCacheKey(cId, m.id);
            const raw = m.personalNotes || '';
            if (!raw) {
              delete encryptedNotesCacheRef.current[k];
              return m;
            }
            if (isEncryptedPayload(raw)) {
              encryptedNotesCacheRef.current[k] = raw;
              return m;
            }
            if (encryptedNotesCacheRef.current[k] && vaultLocked) {
              return { ...m, personalNotes: encryptedNotesCacheRef.current[k] };
            }
            if (key) {
              const cipher = await encryptText(raw, key, saltTag);
              encryptedNotesCacheRef.current[k] = cipher;
              return { ...m, personalNotes: cipher };
            }
            return m;
          })
        );
      }

      if (!cancelled) {
        saveGuestState({
          courses,
          modulesByCourse: encryptedModulesByCourse,
          studyLogs,
          dailyGoalMinutes,
        });
      }
    }

    void persistEncryptedGuest();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, courses, modulesByCourse, studyLogs, dailyGoalMinutes, vaultConfig, vaultLocked]);

  useEffect(() => {
    let activeSyncRun = 0;
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      const runId = ++activeSyncRun;
      setUser(firebaseUser);
      setAuthLoading(false);

      if (!firebaseUser) {
        setUserProfile(null);
        await loadGuestIntoState();
        return;
      }

      if (!firebaseUser.emailVerified) {
        setAuthError(
          'Your Google account email must be verified before syncing courses to the cloud.'
        );
        return;
      }

      setCloudLoading(true);
      try {
        const [profile, cloudCourses, cloudLogs, cloudVault] = await Promise.all([
          ensureUserProfile(
            firebaseUser.uid,
            firebaseUser.displayName || 'Student',
            firebaseUser.email || ''
          ),
          fetchUserCourses(firebaseUser.uid),
          fetchStudyLogs(firebaseUser.uid),
          fetchCloudVaultConfig(firebaseUser.uid),
        ]);
        if (runId !== activeSyncRun) return;

        setUserProfile(profile);
        setDailyGoalMinutes(profile.dailyGoalMinutes || 60);

        let activeKey: CryptoKey | null = null;
        if (cloudVault) {
          activeCryptoKeyRef.current = null;
          setVaultMode('passphrase');
          setVaultConfig(cloudVault);
          setVaultFingerprint(cloudVault.fingerprint);
          setVaultLocked(true);
        } else {
          const dev = await ensureDeviceKey();
          if (runId !== activeSyncRun) return;
          activeKey = dev.key;
          activeCryptoKeyRef.current = dev.key;
          setVaultMode('device-key');
          setVaultConfig(null);
          setVaultFingerprint(dev.fingerprint);
          setVaultLocked(false);
        }

        const modMap: Record<string, CourseModule[]> = {};
        await Promise.all(
          cloudCourses.slice(0, 6).map(async (c) => {
            const rawMods = await fetchCourseModules(firebaseUser.uid, c.id);
            modMap[c.id] = await decryptModuleList(c.id, rawMods, activeKey);
          })
        );
        if (runId !== activeSyncRun) return;

        const normalizedCloudCourses = cloudCourses.map((c) => ({
          ...c,
          thumbnailUrl: resolveSafeThumbnailUrl(
            c.thumbnailUrl || '',
            c.youtubeVideoId,
            SAMPLE_THUMBNAIL_FALLBACKS
          ),
        }));
        const activeLogs = pruneOrphanedStudyLogs(normalizedCloudCourses, cloudLogs);
        const orphanedLogIds = cloudLogs
          .filter((l) => !activeLogs.some((a) => a.id === l.id))
          .map((l) => l.id);
        if (orphanedLogIds.length > 0) {
          void Promise.all(
            orphanedLogIds.map((id) => deleteStudyLogFromCloud(firebaseUser.uid, id).catch(() => undefined))
          );
        }

        setCourses(normalizedCloudCourses);
        setStudyLogs(activeLogs);
        setModulesByCourse(modMap);
        setActiveCourseId(normalizedCloudCourses[0]?.id || '');
      } catch (err) {
        console.error('Failed loading cloud workspace:', err);
      } finally {
        if (runId === activeSyncRun) {
          setCloudLoading(false);
        }
      }
    });

    return () => {
      activeSyncRun++;
      unsub();
    };
  }, [decryptModuleList, ensureDeviceKey, loadGuestIntoState]);

  async function handleSignIn() {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      if (msg.includes('popup-blocked')) {
        setAuthError(
          'Your browser blocked the sign-in window. Please allow popups for this site and click Sign In again.'
        );
      } else if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Google Sign-In could not be completed. Please try again.');
      }
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setActiveRoute('courses');
  }

  async function handleOpenCourse(courseId: string) {
    setActiveCourseId(courseId);
    setWorkspaceAutoPlayKey((n) => n + 1);
    setActiveRoute('workspace');
    if (user && !modulesByCourse[courseId]) {
      setLoadingModulesCourseId(courseId);
      try {
        const rawMods = await fetchCourseModules(user.uid, courseId);
        const decryptedMods = await decryptModuleList(
          courseId,
          rawMods,
          activeCryptoKeyRef.current
        );
        setModulesByCourse((prev) => ({ ...prev, [courseId]: decryptedMods }));
      } catch (err) {
        console.error('Failed loading course modules:', err);
        setAuthError('Could not load modules for that course. Please try again.');
      } finally {
        setLoadingModulesCourseId((curr) => (curr === courseId ? '' : curr));
      }
    }
  }

  async function handleCreateCourse(course: Course, modules: CourseModule[]) {
    const ownerId = user ? user.uid : 'guest';
    const ownedCourse: Course = { ...course, ownerId };
    const ownedModules: CourseModule[] = modules.map((m) => ({
      ...m,
      ownerId,
      courseId: ownedCourse.id,
    }));

    if (user) {
      await saveCourseWithModules(user.uid, ownedCourse, ownedModules);
    }

    setCourses((prev) => [ownedCourse, ...prev]);
    setModulesByCourse((prev) => ({ ...prev, [ownedCourse.id]: ownedModules }));
    setActiveCourseId(ownedCourse.id);
    setWorkspaceAutoPlayKey((n) => n + 1);
    setPrefillYoutubeUrl('');
    setActiveRoute('workspace');
  }

  async function handleSaveSharedCourseToLibrary(
    sharedCourse: Course,
    sharedModules: CourseModule[]
  ) {
    const ownerId = user ? user.uid : 'guest';
    const uniqueCourseId = sanitizeId(
      `${sharedCourse.id}_shared_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`
    );
    const ownedModules: CourseModule[] = sharedModules.map((m, idx) => ({
      ...m,
      id: sanitizeId(`${uniqueCourseId}_d${m.dayNumber || idx + 1}`),
      courseId: uniqueCourseId,
      ownerId,
      personalNotes: '',
      completed: false,
      tasks: (m.tasks || []).map((t, tIdx) => ({
        ...t,
        id: `${uniqueCourseId}_d${m.dayNumber || idx + 1}_t${tIdx + 1}`,
        done: false,
      })),
      quizScore: -1,
      quizAttempts: 0,
    }));
    const totalTasks = ownedModules.reduce((sum, m) => sum + m.tasks.length, 0);
    const ownedCourse: Course = {
      ...sharedCourse,
      id: uniqueCourseId,
      ownerId,
      completedDays: 0,
      completedTasks: 0,
      totalDays: ownedModules.length || sharedCourse.totalDays,
      totalTasks,
      quizAverage: 0,
      quizzesTaken: 0,
      status: 'active',
    };

    if (user) {
      await saveCourseWithModules(user.uid, ownedCourse, ownedModules);
    }

    setCourses((prev) => [ownedCourse, ...prev]);
    setModulesByCourse((prev) => ({ ...prev, [ownedCourse.id]: ownedModules }));
  }

  async function handleImportSamplesToCloud() {
    if (!user) {
      const samples = getSampleCourses('guest');
      const nextModules: Record<string, CourseModule[]> = {};
      for (const bundle of samples) {
        nextModules[bundle.course.id] = bundle.modules;
      }
      const nextCourses = samples.map((s) => s.course);
      const nextLogs = getSampleStudyLogs('guest');
      setCourses(nextCourses);
      setModulesByCourse(nextModules);
      setStudyLogs(nextLogs);
      if (nextCourses[0]) {
        setActiveCourseId(nextCourses[0].id);
      }
      return;
    }
    setCloudLoading(true);
    try {
      const samples = getSampleCourses(user.uid);
      const importedCourses: Course[] = [];
      const importedMods: Record<string, CourseModule[]> = {};
      for (const [idx, bundle] of samples.entries()) {
        const uniqueCourseId = sanitizeId(
          `${bundle.course.id}_${Date.now().toString(36)}_${idx}`
        );
        const course: Course = {
          ...bundle.course,
          id: uniqueCourseId,
          ownerId: user.uid,
        };
        const mods = bundle.modules.map((m) => ({
          ...m,
          courseId: uniqueCourseId,
          ownerId: user.uid,
        }));
        await saveCourseWithModules(user.uid, course, mods);
        importedCourses.push(course);
        importedMods[uniqueCourseId] = mods;
      }
      setCourses((prev) => [...importedCourses, ...prev]);
      setModulesByCourse((prev) => ({ ...prev, ...importedMods }));
      if (importedCourses[0]) {
        setActiveCourseId(importedCourses[0].id);
      }
    } finally {
      setCloudLoading(false);
    }
  }

  async function handleUpdateModule(
    courseId: string,
    moduleId: string,
    updates: Partial<CourseModule>
  ) {
    const currentMods = modulesByCourse[courseId] || [];
    const nextMods = currentMods.map((m) =>
      m.id === moduleId ? { ...m, ...updates } : m
    );
    const stats = computeCourseProgress(nextMods);

    setModulesByCourse((prev) => ({ ...prev, [courseId]: nextMods }));
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? {
              ...c,
              completedDays: stats.completedDays,
              completedTasks: stats.completedTasks,
              totalTasks: stats.totalTasks,
              quizAverage: stats.quizAverage,
              quizzesTaken: stats.quizzesTaken,
            }
          : c
      )
    );

    let cloudUpdates: Partial<CourseModule> = updates;
    if (updates.personalNotes !== undefined) {
      const plain = updates.personalNotes.slice(0, 5000);
      const k = noteCacheKey(courseId, moduleId);
      if (!plain) {
        delete encryptedNotesCacheRef.current[k];
        cloudUpdates = { ...updates, personalNotes: '' };
      } else {
        const activeKey = activeCryptoKeyRef.current;
        if (!activeKey || vaultLocked) {
          throw new Error('Unlock your encryption vault before saving personal notes.');
        }
        const cipher = await encryptText(plain, activeKey, vaultConfig?.saltB64 || 'dev');
        encryptedNotesCacheRef.current[k] = cipher;
        cloudUpdates = { ...updates, personalNotes: cipher };
      }
    }

    if (user) {
      await updateModuleFields(user.uid, courseId, moduleId, cloudUpdates);
      await updateCourseProgressInCloud(user.uid, courseId, {
        completedDays: stats.completedDays,
        completedTasks: stats.completedTasks,
        totalTasks: stats.totalTasks,
        quizAverage: stats.quizAverage,
        quizzesTaken: stats.quizzesTaken,
      });
    }
  }

  async function handleSetupPassphrase(passphrase: string) {
    if (vaultLocked) {
      throw new Error('Unlock your current vault before changing passphrase.');
    }
    const { key: newKey, record } = await createPassphraseVaultRecord(
      passphrase,
      user ? user.uid : 'guest'
    );

    const cloudUpdates: Array<{ courseId: string; moduleId: string; encryptedPersonalNotes: string }> =
      [];
    const nextEncryptedCache: Record<string, string> = {};

    for (const [cId, mods] of Object.entries(modulesByCourse)) {
      for (const m of mods) {
        const raw = m.personalNotes || '';
        if (!raw) continue;
        let plain = raw;
        if (isEncryptedPayload(raw) && activeCryptoKeyRef.current) {
          plain = await decryptText(raw, activeCryptoKeyRef.current);
        }
        const cipher = await encryptText(plain, newKey, record.saltB64);
        const k = noteCacheKey(cId, m.id);
        nextEncryptedCache[k] = cipher;
        if (user) {
          cloudUpdates.push({ courseId: cId, moduleId: m.id, encryptedPersonalNotes: cipher });
        }
      }
    }

    if (user) {
      await saveCloudVaultConfig(user.uid, record);
      await batchRotateEncryptedNotesInCloud(user.uid, cloudUpdates);
    } else {
      try {
        localStorage.setItem(LOCAL_VAULT_CONFIG_KEY, JSON.stringify(record));
      } catch {
        // ignore storage quota errors
      }
    }

    try {
      localStorage.removeItem(DEVICE_KEY_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }

    encryptedNotesCacheRef.current = { ...encryptedNotesCacheRef.current, ...nextEncryptedCache };
    activeCryptoKeyRef.current = newKey;
    setVaultMode('passphrase');
    setVaultConfig(record);
    setVaultFingerprint(record.fingerprint);
    setVaultLocked(false);
  }

  async function handleUnlockVault(passphrase: string) {
    if (!vaultConfig) {
      throw new Error('No passphrase vault configured.');
    }
    const unlockedKey = await unlockPassphraseVault(passphrase, vaultConfig);
    activeCryptoKeyRef.current = unlockedKey;

    const decryptedMap: Record<string, CourseModule[]> = {};
    for (const [cId, mods] of Object.entries(modulesByCourse)) {
      decryptedMap[cId] = await decryptModuleList(
        cId,
        mods.map((m) => {
          const cachedCipher = encryptedNotesCacheRef.current[noteCacheKey(cId, m.id)];
          return cachedCipher && !m.personalNotes ? { ...m, personalNotes: cachedCipher } : m;
        }),
        unlockedKey
      );
    }

    setModulesByCourse(decryptedMap);
    setVaultLocked(false);
  }

  async function handleLockVault() {
    const activeKey = activeCryptoKeyRef.current;
    const saltTag = vaultConfig?.saltB64 || 'vault';
    const sealedMap: Record<string, CourseModule[]> = {};

    for (const [cId, mods] of Object.entries(modulesByCourse)) {
      sealedMap[cId] = await Promise.all(
        mods.map(async (m) => {
          const k = noteCacheKey(cId, m.id);
          const raw = m.personalNotes || '';
          if (!raw) return m;
          if (isEncryptedPayload(raw)) {
            encryptedNotesCacheRef.current[k] = raw;
            return m;
          }
          const existingCipher = encryptedNotesCacheRef.current[k];
          if (existingCipher && !activeKey) {
            return { ...m, personalNotes: existingCipher };
          }
          if (activeKey) {
            const cipher = await encryptText(raw, activeKey, saltTag);
            encryptedNotesCacheRef.current[k] = cipher;
            return { ...m, personalNotes: cipher };
          }
          return m;
        })
      );
    }

    activeCryptoKeyRef.current = null;
    setModulesByCourse(sealedMap);
    setVaultLocked(true);
  }

  async function handleDisablePassphrase() {
    if (vaultLocked) {
      throw new Error('Unlock your vault first before switching encryption mode.');
    }
    const dev = await ensureDeviceKey();
    const cloudUpdates: Array<{ courseId: string; moduleId: string; encryptedPersonalNotes: string }> =
      [];

    for (const [cId, mods] of Object.entries(modulesByCourse)) {
      for (const m of mods) {
        const plain = m.personalNotes || '';
        if (!plain || isEncryptedPayload(plain)) continue;
        const cipher = await encryptText(plain, dev.key, 'dev');
        encryptedNotesCacheRef.current[noteCacheKey(cId, m.id)] = cipher;
        if (user) {
          cloudUpdates.push({ courseId: cId, moduleId: m.id, encryptedPersonalNotes: cipher });
        }
      }
    }

    if (user) {
      await batchRotateEncryptedNotesInCloud(user.uid, cloudUpdates);
      await deleteCloudVaultConfig(user.uid);
    }
    try {
      localStorage.removeItem(LOCAL_VAULT_CONFIG_KEY);
    } catch {
      // ignore storage errors
    }

    activeCryptoKeyRef.current = dev.key;
    setVaultMode('device-key');
    setVaultConfig(null);
    setVaultFingerprint(dev.fingerprint);
    setVaultLocked(false);
  }

  async function handleUpdateCoursePace(courseId: string, newPaceMinutes: number) {
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId ? { ...c, dailyPaceMinutes: newPaceMinutes } : c
      )
    );
    if (user) {
      await updateCoursePaceInCloud(user.uid, courseId, newPaceMinutes);
    }
  }

  async function handleUpdateCourseSummary(
    courseId: string,
    summaryData: { videoSummary: string; masterStudyNotes: string; nextSteps: string[] }
  ) {
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? {
              ...c,
              videoSummary: summaryData.videoSummary,
              masterStudyNotes: summaryData.masterStudyNotes,
              nextSteps: summaryData.nextSteps,
            }
          : c
      )
    );
    if (user) {
      await updateCourseSummaryInCloud(user.uid, courseId, summaryData);
    }
  }

  async function handleRebalanceCourse(
    courseId: string,
    newPaceMinutes: number,
    shiftMissedOnly = false
  ) {
    const currentMods = modulesByCourse[courseId] || [];
    if (currentMods.length === 0) return;
    const previousIds = currentMods.map((m) => m.id);
    const rebalanced = rebalanceCourseSchedule(currentMods, newPaceMinutes, { shiftMissedOnly });
    const stats = computeCourseProgress(rebalanced);
    const effectivePace = shiftMissedOnly
      ? Math.max(15, Math.round(newPaceMinutes * 0.85))
      : newPaceMinutes;

    setModulesByCourse((prev) => ({ ...prev, [courseId]: rebalanced }));
    setCourses((prev) =>
      prev.map((c) =>
        c.id === courseId
          ? {
              ...c,
              dailyPaceMinutes: effectivePace,
              totalDays: rebalanced.length,
              completedDays: stats.completedDays,
              completedTasks: stats.completedTasks,
              totalTasks: stats.totalTasks,
              quizAverage: stats.quizAverage,
              quizzesTaken: stats.quizzesTaken,
            }
          : c
      )
    );

    if (user) {
      await rebalanceCourseScheduleInCloud(
        user.uid,
        courseId,
        effectivePace,
        rebalanced,
        previousIds,
        stats.totalTasks
      );
    }
  }

  async function handleDeleteCourse(courseId: string) {
    const modIds = (modulesByCourse[courseId] || []).map((m) => m.id);
    const cleaned = removeCourseArtifacts(courses, modulesByCourse, studyLogs, courseId);
    setCourses(cleaned.courses);
    setModulesByCourse(cleaned.modulesByCourse);
    setStudyLogs(cleaned.studyLogs);
    if (activeCourseId === courseId) {
      setActiveCourseId(cleaned.courses[0]?.id || '');
      setActiveRoute('courses');
    }
    if (user) {
      await deleteCourseFromCloud(user.uid, courseId, modIds, cleaned.removedLogIds);
    } else {
      const guest = loadGuestState();
      const guestCleaned = removeCourseArtifacts(
        guest.courses,
        guest.modulesByCourse,
        guest.studyLogs,
        courseId
      );
      saveGuestState({
        ...guest,
        courses: guestCleaned.courses,
        modulesByCourse: guestCleaned.modulesByCourse,
        studyLogs: guestCleaned.studyLogs,
      });
    }
  }

  async function handleLogStudySession(
    courseId: string,
    courseTitle: string,
    minutes: number,
    tasksCompleted: number
  ) {
    const ownerId = user ? user.uid : 'guest';
    const newLog: StudyLog = {
      id: sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
      ownerId,
      date: getLocalDateIso(),
      courseId,
      courseTitle: courseTitle.slice(0, 180),
      minutesStudied: Math.max(1, Math.min(600, Math.round(minutes))),
      tasksCompleted: Math.max(0, Math.min(50, Math.round(tasksCompleted))),
    };

    setStudyLogs((prev) => [newLog, ...prev]);

    if (user) {
      await addStudyLogToCloud(user.uid, newLog);
    }
  }

  async function handleDeleteLog(logId: string) {
    setStudyLogs((prev) => prev.filter((l) => l.id !== logId));
    if (user) {
      await deleteStudyLogFromCloud(user.uid, logId);
    }
  }

  async function handleChangeDailyGoal(minutes: number) {
    setDailyGoalMinutes(minutes);
    if (user && userProfile) {
      const nextProfile = { ...userProfile, dailyGoalMinutes: minutes };
      setUserProfile(nextProfile);
      await updateDailyGoalInCloud(user.uid, nextProfile, minutes);
    }
  }

  function handleToggleStreakShield(isoDate: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return;
    setShieldedDates((prev) => {
      const exists = prev.includes(isoDate);
      if (exists) {
        const next = prev.filter((d) => d !== isoDate);
        saveShieldedDates(next);
        return next;
      }
      const status = getWeeklyShieldStatus(prev, todayIso, 2);
      if (status.remainingThisWeek <= 0) return prev;
      const cutoff = shiftIsoDate(todayIso, -60);
      const next = [...prev.filter((d) => d >= cutoff), isoDate];
      saveShieldedDates(next);
      return next;
    });
  }

  const todayIso = getLocalDateIso();
  const streakInfo = computeStudyStreak(studyLogs, todayIso, shieldedDates);
  const weeklyAndMilestones = computeWeeklyGoalAndMilestones(
    courses,
    modulesByCourse,
    studyLogs,
    dailyGoalMinutes,
    todayIso
  );
  const currentAchievementSnapshot = buildAchievementSnapshot(
    streakInfo.todayMinutes,
    dailyGoalMinutes,
    streakInfo.streakDays,
    weeklyAndMilestones.milestones
  );

  useEffect(() => {
    const ownerKey = user?.uid || 'guest';
    if (authLoading || cloudLoading || prevOwnerKeyRef.current !== ownerKey) {
      prevOwnerKeyRef.current = ownerKey;
      prevAchievementRef.current = currentAchievementSnapshot;
      skipAchievementCheckRef.current = true;
      return;
    }

    if (skipAchievementCheckRef.current || !prevAchievementRef.current) {
      skipAchievementCheckRef.current = false;
      prevAchievementRef.current = currentAchievementSnapshot;
      return;
    }

    const prev = prevAchievementRef.current;
    // Avoid firing daily-goal confetti simply from lowering the daily goal target dropdown
    const goalAdjustedDownOnly =
      currentAchievementSnapshot.dailyGoalMinutes < prev.dailyGoalMinutes &&
      currentAchievementSnapshot.todayMinutes === prev.todayMinutes;

    const detected = detectAchievementEvents(
      goalAdjustedDownOnly
        ? { ...prev, todayMinutes: currentAchievementSnapshot.dailyGoalMinutes }
        : prev,
      currentAchievementSnapshot
    );
    prevAchievementRef.current = currentAchievementSnapshot;
    if (detected) {
      setCelebrationEvent(detected);
    }
  }, [authLoading, cloudLoading, user?.uid, currentAchievementSnapshot]);

  const handleDismissCelebration = useCallback(() => {
    setCelebrationEvent(null);
  }, []);

  async function handleSetSecurityCode(code: string, lockOnOpen: boolean) {
    const nextRecord = await createSecurityCodeRecord(code, lockOnOpen);
    saveSecurityCodeRecord(nextRecord);
    setSecurityCodeRecord(nextRecord);
  }

  function handleToggleSecurityCodeLaunch(lockOnOpen: boolean) {
    if (!securityCodeRecord) return;
    const nextRecord: SecurityCodeRecord = { ...securityCodeRecord, lockOnOpen };
    saveSecurityCodeRecord(nextRecord);
    setSecurityCodeRecord(nextRecord);
  }

  function handleRemoveSecurityCode() {
    saveSecurityCodeRecord(null);
    setSecurityCodeRecord(null);
    setAppLocked(false);
  }

  async function handleVerifySecurityCodeUnlock(code: string): Promise<boolean> {
    if (!securityCodeRecord) {
      setAppLocked(false);
      return true;
    }
    const valid = await verifySecurityCode(code, securityCodeRecord);
    if (valid) {
      setAppLocked(false);
    }
    return valid;
  }

  const activeCourse = courses.find((c) => c.id === activeCourseId) || courses[0];
  const animationsActive = stylePrefs.animatedBackground && !stylePrefs.reduceMotion;
  const encryptedNotesCount = Object.values(modulesByCourse)
    .flat()
    .filter((m) => (m.personalNotes || '').trim().length > 0).length;

  return (
    <MotionConfig reducedMotion={stylePrefs.reduceMotion ? 'always' : 'user'}>
      <div className="min-h-screen flex flex-col bg-transparent text-[var(--cp-text)] transition-colors duration-150 relative pb-20 md:pb-0">
        <motion.div
          aria-hidden="true"
          className="pointer-events-none fixed top-0 inset-x-0 z-40 h-[2.5px] origin-left"
          style={{
            scaleX: scrollYProgress,
            background: 'var(--cp-accent-grad, var(--cp-accent))',
          }}
        />

        <SecurityLockOverlay
          open={appLocked && Boolean(securityCodeRecord)}
          codeLengthHint={securityCodeRecord?.codeLength || 4}
          onVerify={handleVerifySecurityCodeUnlock}
        />

        <CelebrationBurst
          event={celebrationEvent}
          reduceMotion={stylePrefs.reduceMotion}
          onDismiss={handleDismissCelebration}
        />

        <AnimatePresence>
          {(!launchReady || cloudLoading) && (
            <LoadingPage
              key={!launchReady ? 'launch-loader' : 'sync-loader'}
              mode={!launchReady ? 'launch' : 'sync'}
              animatedBackground={animationsActive}
              animatedBgStyle={stylePrefs.animatedBgStyle}
              onSkip={!launchReady ? () => setLaunchReady(true) : undefined}
            />
          )}
        </AnimatePresence>

        <AnimatedBackdrop
          enabled={animationsActive}
          styleVariant={stylePrefs.animatedBgStyle}
          variant="page"
        />

        <Header
          activeRoute={activeRoute}
          onNavigate={(route) => {
            if (route === 'new') setPrefillYoutubeUrl('');
            setActiveRoute(route);
          }}
          onOpenCourse={(id) => void handleOpenCourse(id)}
          onQuickStartNewPace={(pace) => {
            setPrefillYoutubeUrl('');
            setPrefillPaceMinutes(pace);
            setActiveRoute('new');
          }}
          courses={courses}
          modulesByCourse={modulesByCourse}
          studyLogs={studyLogs}
          dailyGoalMinutes={dailyGoalMinutes}
          activeRoom={activeRoomSession.room}
          user={user}
          authLoading={authLoading}
          onSignIn={() => void handleSignIn()}
          onOpenSettings={() => {
            setSettingsTab('themes');
            setSettingsOpen(true);
          }}
          onOpenSecurity={() => {
            setSettingsTab('security');
            setSettingsOpen(true);
          }}
          onQuickUpdatePrefs={(patch) => setStylePrefs((prev) => ({ ...prev, ...patch }))}
          currentPrefs={stylePrefs}
          vaultMode={vaultMode}
          vaultLocked={vaultLocked}
          hasSecurityCode={Boolean(securityCodeRecord)}
          onLockStudioNow={() => {
            if (securityCodeRecord) {
              setSettingsOpen(false);
              setAppLocked(true);
            }
          }}
        />

        <AppearanceSettingsDrawer
          open={settingsOpen}
          initialTab={settingsTab}
          onClose={() => setSettingsOpen(false)}
          prefs={stylePrefs}
          onUpdatePrefs={(patch) => setStylePrefs((prev) => ({ ...prev, ...patch }))}
          onResetPrefs={() => setStylePrefs(DEFAULT_STYLE_PREFERENCES)}
          user={user}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          vaultMode={vaultMode}
          vaultLocked={vaultLocked}
          vaultFingerprint={vaultFingerprint}
          encryptedNotesCount={encryptedNotesCount}
          onSetupPassphrase={handleSetupPassphrase}
          onUnlockVault={handleUnlockVault}
          onLockVault={handleLockVault}
          onDisablePassphrase={handleDisablePassphrase}
          securityCodeRecord={securityCodeRecord}
          onSetSecurityCode={handleSetSecurityCode}
          onToggleSecurityCodeLaunch={handleToggleSecurityCodeLaunch}
          onRemoveSecurityCode={handleRemoveSecurityCode}
          onLockAppNow={() => {
            if (securityCodeRecord) {
              setSettingsOpen(false);
              setAppLocked(true);
            }
          }}
        />

        {authError && (
          <div className="max-w-[1200px] mx-auto w-full px-4 sm:px-6 pt-4">
            <div
              role="alert"
              className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 dark:bg-red-950/45 dark:border-red-800 dark:text-red-300 flex items-center justify-between"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError('')}
                className="text-xs font-semibold underline ml-4"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="flex-1">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={activeRoute === 'workspace' ? `workspace-${activeCourseId}` : activeRoute}
              initial={{ opacity: 0, y: 12, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.994 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {activeRoute === 'courses' && (
                <CourseLibraryView
                  courses={courses}
                  modulesByCourse={modulesByCourse}
                  studyLogs={studyLogs}
                  shieldedDates={shieldedDates}
                  dailyGoalMinutes={dailyGoalMinutes}
                  isSignedIn={Boolean(user)}
                  isLoadingCloud={cloudLoading}
                  animatedBackground={animationsActive}
                  animatedBgStyle={stylePrefs.animatedBgStyle}
                  onQuickCreateUrl={(url, paceMinutes, playbackSpeed) => {
                    setPrefillYoutubeUrl(url);
                    if (paceMinutes) setPrefillPaceMinutes(paceMinutes);
                    setPrefillPlaybackSpeed(playbackSpeed || 1);
                    setActiveRoute('new');
                  }}
                  onOpenCourse={(id) => void handleOpenCourse(id)}
                  onDeleteCourse={(id) => void handleDeleteCourse(id)}
                  onImportSamplesToCloud={() => void handleImportSamplesToCloud()}
                  onNavigateNew={() => {
                    setPrefillYoutubeUrl('');
                    setPrefillPaceMinutes(60);
                    setPrefillPlaybackSpeed(1);
                    setActiveRoute('new');
                  }}
                  onOpenStudyRoom={(id) => {
                    setRoomCreateCourseId(id);
                    setRoomJoinCode('');
                    setActiveRoute('rooms');
                  }}
                  onOpenCustomize={() => {
                    setSettingsTab('themes');
                    setSettingsOpen(true);
                  }}
                  onOpenSecurity={() => {
                    setSettingsTab('security');
                    setSettingsOpen(true);
                  }}
                />
              )}

              {activeRoute === 'new' && (
                <NewCourseView
                  initialUrl={prefillYoutubeUrl}
                  initialPaceMinutes={prefillPaceMinutes}
                  initialPlaybackSpeed={prefillPlaybackSpeed}
                  animatedBackground={animationsActive}
                  animatedBgStyle={stylePrefs.animatedBgStyle}
                  onCancel={() => setActiveRoute('courses')}
                  onCreateCourse={handleCreateCourse}
                />
              )}

              {activeRoute === 'workspace' && activeCourse && (
                <CourseWorkspaceView
                  course={activeCourse}
                  modules={modulesByCourse[activeCourse.id] || []}
                  dailyGoalMinutes={dailyGoalMinutes}
                  autoPlayTrigger={workspaceAutoPlayKey}
                  isLoadingModules={loadingModulesCourseId === activeCourse.id}
                  vaultLocked={vaultLocked}
                  onOpenSecurity={() => {
                    setSettingsTab('security');
                    setSettingsOpen(true);
                  }}
                  onBack={() => setActiveRoute('courses')}
                  onUpdateModule={handleUpdateModule}
                  onUpdateCoursePace={handleUpdateCoursePace}
                  onUpdateCourseSummary={handleUpdateCourseSummary}
                  onRebalanceCourse={handleRebalanceCourse}
                  onLogStudySession={handleLogStudySession}
                  onDeleteCourse={handleDeleteCourse}
                />
              )}

              {activeRoute === 'today' && (
                <TodaysPlanView
                  courses={courses}
                  modulesByCourse={modulesByCourse}
                  studyLogs={studyLogs}
                  dailyGoalMinutes={dailyGoalMinutes}
                  todayMinutes={streakInfo.todayMinutes}
                  streakDays={streakInfo.streakDays}
                  onOpenCourse={(id) => void handleOpenCourse(id)}
                  onLogStudySession={handleLogStudySession}
                />
              )}

              {activeRoute === 'tracker' && (
                <TrackerView
                  courses={courses}
                  modulesByCourse={modulesByCourse}
                  studyLogs={studyLogs}
                  shieldedDates={shieldedDates}
                  dailyGoalMinutes={dailyGoalMinutes}
                  onChangeDailyGoal={handleChangeDailyGoal}
                  onLogStudySession={handleLogStudySession}
                  onDeleteLog={handleDeleteLog}
                  onToggleStreakShield={handleToggleStreakShield}
                  onOpenCourse={(id) => void handleOpenCourse(id)}
                  onTriggerBadgeCelebration={setCelebrationEvent}
                />
              )}

              {activeRoute === 'rooms' && (
                <StudyRoomView
                  courses={courses}
                  modulesByCourse={modulesByCourse}
                  defaultDisplayName={user?.displayName || userProfile?.displayName || 'Host Learner'}
                  initialJoinCode={roomJoinCode}
                  initialCreateCourseId={roomCreateCourseId}
                  activeSession={activeRoomSession}
                  onSessionChange={(credentials, room) =>
                    setActiveRoomSession({ credentials, room })
                  }
                  onSaveSharedCourseToLibrary={handleSaveSharedCourseToLibrary}
                  onLogStudySession={handleLogStudySession}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="border-t border-[var(--cp-border-subtle)] bg-transparent mt-12">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--cp-text-subtle)]">
            <span>CoursePace · Structured daily study from long-form video</span>
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setActiveRoute('courses')}
                className="hover:text-[var(--cp-text)] transition-colors"
              >
                Courses
              </button>
              <button
                type="button"
                onClick={() => setActiveRoute('today')}
                className="hover:text-[var(--cp-text)] transition-colors"
              >
                Today&apos;s Plan
              </button>
              <button
                type="button"
                onClick={() => setActiveRoute('tracker')}
                className="hover:text-[var(--cp-text)] transition-colors"
              >
                Tracker
              </button>
              <button
                type="button"
                onClick={() => setActiveRoute('rooms')}
                className="hover:text-[var(--cp-text)] transition-colors"
              >
                Study Room
              </button>
            </div>
          </div>
        </footer>

        <MobileBottomNav
          activeRoute={activeRoute}
          onNavigate={(route) => {
            if (route === 'new') setPrefillYoutubeUrl('');
            setActiveRoute(route);
          }}
          activeRoom={activeRoomSession.room}
        />
      </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
