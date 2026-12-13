import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Contrast,
  Droplets,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Minus,
  Palette,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Type,
  Unlock,
  User as UserIcon,
  Wand2,
  X,
} from 'lucide-react';
import {
  ACCENT_OPTIONS,
  ANIMATED_BG_OPTIONS,
  ANIMATION_INTENSITY_OPTIONS,
  BG_PATTERN_OPTIONS,
  CARD_RADIUS_OPTIONS,
  DEFAULT_STYLE_PREFERENCES,
  FONT_STYLE_OPTIONS,
  GLASS_MODE_OPTIONS,
  STUDIO_PRESETS,
  TEXT_TONE_OPTIONS,
  THEME_OPTIONS,
  type AccentColorId,
  type AnimatedBgStyleId,
  type AnimationIntensityId,
  type BgPatternId,
  type CardRadiusId,
  type FontStyleId,
  type GlassModeId,
  type StylePreferences,
  type TextToneId,
  type ThemeId,
} from '../utils/theme';
import {
  evaluatePassphraseStrength,
  validateSecurityCodeFormat,
  type SecurityCodeRecord,
  type VaultMode,
} from '../utils/e2ee';
import { SmoothSlider } from './SmoothSlider';

export type StudioTabId = 'themes' | 'glass' | 'typography' | 'security';

interface AppearanceSettingsDrawerProps {
  open: boolean;
  initialTab?: StudioTabId;
  onClose: () => void;
  prefs: StylePreferences;
  onUpdatePrefs: (patch: Partial<StylePreferences>) => void;
  onResetPrefs: () => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  vaultMode: VaultMode;
  vaultLocked: boolean;
  vaultFingerprint: string;
  encryptedNotesCount: number;
  onSetupPassphrase: (passphrase: string) => Promise<void>;
  onUnlockVault: (passphrase: string) => Promise<void>;
  onLockVault: () => Promise<void>;
  onDisablePassphrase: () => Promise<void>;
  securityCodeRecord: SecurityCodeRecord | null;
  onSetSecurityCode: (code: string, lockOnOpen: boolean) => Promise<void>;
  onToggleSecurityCodeLaunch: (lockOnOpen: boolean) => void;
  onRemoveSecurityCode: () => void;
  onLockAppNow: () => void;
}

export function AppearanceSettingsDrawer({
  open,
  initialTab = 'themes',
  onClose,
  prefs,
  onUpdatePrefs,
  onResetPrefs,
  user,
  onSignIn,
  onSignOut,
  vaultMode,
  vaultLocked,
  vaultFingerprint,
  encryptedNotesCount,
  onSetupPassphrase,
  onUnlockVault,
  onLockVault,
  onDisablePassphrase,
  securityCodeRecord,
  onSetSecurityCode,
  onToggleSecurityCodeLaunch,
  onRemoveSecurityCode,
  onLockAppNow,
}: AppearanceSettingsDrawerProps) {
  const [studioTab, setStudioTab] = useState<StudioTabId>(initialTab);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevInitialTab, setPrevInitialTab] = useState(initialTab);
  if (open !== prevOpen || (open && initialTab !== prevInitialTab)) {
    setPrevOpen(open);
    setPrevInitialTab(initialTab);
    if (open) {
      setStudioTab(initialTab);
    }
  }
  const [passphraseInput, setPassphraseInput] = useState('');
  const [confirmPassphraseInput, setConfirmPassphraseInput] = useState('');
  const [unlockInput, setUnlockInput] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultError, setVaultError] = useState('');
  const [vaultNotice, setVaultNotice] = useState('');
  const [securityCodeInput, setSecurityCodeInput] = useState('');
  const [securityCodeConfirm, setSecurityCodeConfirm] = useState('');
  const [securityCodeLaunchLock, setSecurityCodeLaunchLock] = useState(
    () => securityCodeRecord?.lockOnOpen ?? true
  );
  const [securityCodeBusy, setSecurityCodeBusy] = useState(false);
  const [securityCodeError, setSecurityCodeError] = useState('');
  const [securityCodeNotice, setSecurityCodeNotice] = useState('');

  useEffect(() => {
    if (open) {
      setVaultError('');
      setVaultNotice('');
      setSecurityCodeError('');
      setSecurityCodeNotice('');
      setSecurityCodeLaunchLock(securityCodeRecord?.lockOnOpen ?? true);
    }
  }, [open, initialTab, securityCodeRecord?.lockOnOpen]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const strength = evaluatePassphraseStrength(passphraseInput);

  async function handleEnableOrRotatePassphrase(e: React.FormEvent) {
    e.preventDefault();
    setVaultError('');
    setVaultNotice('');
    if (!strength.valid) {
      setVaultError(strength.hint);
      return;
    }
    if (passphraseInput !== confirmPassphraseInput) {
      setVaultError('Passphrases do not match.');
      return;
    }
    setVaultBusy(true);
    try {
      await onSetupPassphrase(passphraseInput);
      setPassphraseInput('');
      setConfirmPassphraseInput('');
      setVaultNotice(
        vaultMode === 'passphrase'
          ? 'Vault passphrase rotated and all private notes re-encrypted.'
          : 'Zero-knowledge passphrase enabled. All personal notes are now encrypted with your key.'
      );
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Unable to update vault passphrase.');
    } finally {
      setVaultBusy(false);
    }
  }

  async function handleUnlockSubmit(e: React.FormEvent) {
    e.preventDefault();
    setVaultError('');
    setVaultNotice('');
    if (!unlockInput) {
      setVaultError('Enter your encryption passphrase.');
      return;
    }
    setVaultBusy(true);
    try {
      await onUnlockVault(unlockInput);
      setUnlockInput('');
      setVaultNotice('Vault unlocked in memory. Private notes are decrypted.');
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Incorrect encryption passphrase.');
    } finally {
      setVaultBusy(false);
    }
  }

  async function handleLockClick() {
    setVaultError('');
    setVaultNotice('');
    setVaultBusy(true);
    try {
      await onLockVault();
      setVaultNotice('Vault locked and memory keys cleared.');
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Could not lock vault.');
    } finally {
      setVaultBusy(false);
    }
  }

  async function handleRevertDeviceKey() {
    setVaultError('');
    setVaultNotice('');
    setVaultBusy(true);
    try {
      await onDisablePassphrase();
      setVaultNotice('Switched back to automatic AES-256 device encryption.');
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Unlock your vault before changing mode.');
    } finally {
      setVaultBusy(false);
    }
  }

  const userInitial =
    (user?.displayName || user?.email || 'S').trim().charAt(0).toUpperCase();

  const blendAccents = ACCENT_OPTIONS.filter(
    (a) => a.mixTag === '2-Color' || a.mixTag === '3-Color'
  );
  const solidAccents = ACCENT_OPTIONS.filter((a) => a.mixTag === 'Solid');

  const activeThemeObj = THEME_OPTIONS.find((t) => t.id === prefs.theme);
  const activeGlassObj = GLASS_MODE_OPTIONS.find((g) => g.id === prefs.glassMode);
  const activeAnimObj = ANIMATED_BG_OPTIONS.find((a) => a.id === prefs.animatedBgStyle);
  const activePatternObj = BG_PATTERN_OPTIONS.find((p) => p.id === prefs.bgPattern);
  const activeFontObj = FONT_STYLE_OPTIONS.find((f) => f.id === prefs.fontStyle);

  const fontSpecimenFamily: Record<FontStyleId, string> = {
    modern: 'var(--font-display)',
    editorial: 'var(--font-serif-display)',
    geometric: 'var(--font-geo-display)',
    grotesk: 'var(--font-grotesk-display)',
    athletic: 'var(--font-swiss-display)',
    atelier: 'var(--font-atelier-display)',
    studio_mono: 'var(--font-studio-mono-display)',
  };

  async function handleSaveSecurityCode(e: React.FormEvent) {
    e.preventDefault();
    setSecurityCodeError('');
    setSecurityCodeNotice('');
    const check = validateSecurityCodeFormat(securityCodeInput);
    if (!check.valid) {
      setSecurityCodeError(check.error);
      return;
    }
    if (check.normalized !== securityCodeConfirm.trim()) {
      setSecurityCodeError('Security codes do not match.');
      return;
    }
    setSecurityCodeBusy(true);
    try {
      await onSetSecurityCode(check.normalized, securityCodeLaunchLock);
      setSecurityCodeInput('');
      setSecurityCodeConfirm('');
      setSecurityCodeNotice('Studio Security Code saved securely (PBKDF2-SHA256 salted hash).');
    } catch (err) {
      setSecurityCodeError(
        err instanceof Error ? err.message : 'Unable to save Security Code.'
      );
    } finally {
      setSecurityCodeBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/40"
            aria-hidden="true"
          />

          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Profile and Appearance Settings"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 340, damping: 34 }}
            className="relative z-10 w-full max-w-[440px] h-full bg-[var(--cp-surface)] border-l border-[var(--cp-border)] shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--cp-border-subtle)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl flex items-center justify-center bg-[var(--cp-accent-soft)] border border-[var(--cp-border)]">
                  <Wand2 className="w-4 h-4 text-[var(--cp-accent-text)]" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-[var(--cp-text)] font-display leading-tight">
                    Studio &amp; Profile
                  </h2>
                  <p className="text-[11px] text-[var(--cp-text-subtle)]">
                    {activeThemeObj?.label} · {activeGlassObj?.label} · {prefs.surfaceOpacity}%
                  </p>
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={onClose}
                aria-label="Close settings"
                className="min-w-[40px] min-h-[40px] p-2 rounded-xl text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] hover:bg-[var(--cp-surface-alt)] transition-colors inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </motion.button>
            </div>

            {/* Account Bar + Structured Studio Section Tabs */}
            <div className="px-4 sm:px-6 pt-3.5 sm:pt-4 pb-3 border-b border-[var(--cp-border-subtle)] space-y-3 bg-[var(--cp-surface-alt)]/25">
              {/* Account Row */}
              <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--cp-surface)] border border-[var(--cp-border)] shadow-2xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-full cp-accent-btn flex items-center justify-center font-bold text-xs shrink-0">
                    {user ? userInitial : <UserIcon className="w-4 h-4" aria-hidden="true" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--cp-text)] truncate">
                      {user ? user.displayName || 'CoursePace Student' : 'Guest Workspace'}
                    </p>
                    <p className="text-[11px] text-[var(--cp-text-subtle)] truncate">
                      {user ? user.email || 'Synced across devices' : 'Sign in to sync progress'}
                    </p>
                  </div>
                </div>

                {user ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={onSignOut}
                    className="px-3 py-1.5 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-xl hover:opacity-85 transition-opacity inline-flex items-center gap-1.5 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    onClick={onSignIn}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-xl cp-accent-btn shrink-0"
                  >
                    Sign In
                  </motion.button>
                )}
              </div>

              {/* Structured Category Tabs with Sliding Spring Indicator */}
              <div
                role="tablist"
                aria-label="Studio appearance and security categories"
                className="grid grid-cols-4 gap-1 p-1 bg-[var(--cp-surface-alt)] rounded-xl border border-[var(--cp-border-subtle)]"
              >
                {(
                  [
                    { id: 'themes', label: 'Themes' },
                    { id: 'glass', label: 'Glass' },
                    { id: 'typography', label: 'Type' },
                    { id: 'security', label: 'Security' },
                  ] as const
                ).map((tab) => {
                  const active = studioTab === tab.id;
                  return (
                    <motion.button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setStudioTab(tab.id)}
                      className={`relative isolate py-2 px-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'text-[var(--cp-text)] font-semibold'
                          : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="studioDrawerTabBg"
                          transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                          className="absolute inset-0 -z-10 pointer-events-none rounded-lg bg-[var(--cp-surface)] shadow-2xs border border-[var(--cp-border-subtle)]"
                        />
                      )}
                      <span className="relative z-20">{tab.label}</span>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                {studioTab === 'themes' && (
                  <motion.div
                    key="tab-themes"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-6"
                  >
                    {/* 1-Click Quick Studio Presets */}
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[var(--cp-text-subtle)] tracking-wide">
                          Quick Studio Presets
                        </h3>
                        <span className="text-[11px] text-[var(--cp-text-subtle)]">One-click mixes</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {STUDIO_PRESETS.map((preset) => {
                          const isMatch =
                            prefs.theme === preset.patch.theme &&
                            prefs.glassMode === preset.patch.glassMode &&
                            prefs.accentColor === preset.patch.accentColor;
                          return (
                            <motion.button
                              key={preset.id}
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              onClick={() => onUpdatePrefs(preset.patch)}
                              aria-pressed={isMatch}
                              className={`cp-btn-tactile p-2 sm:p-2.5 min-h-[48px] rounded-xl border text-left flex items-center gap-2 ${
                                isMatch
                                  ? 'border-[var(--cp-accent)] bg-[var(--cp-accent-soft)] shadow-2xs'
                                  : 'border-[var(--cp-border)] bg-[var(--cp-surface-alt)]/45 hover:bg-[var(--cp-surface-hover)]'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg border border-black/15 shrink-0 shadow-2xs"
                                style={{ background: preset.swatch }}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] sm:text-xs font-semibold text-[var(--cp-text)] leading-tight">
                                  {preset.label}
                                </p>
                                <p className="text-[10px] text-[var(--cp-text-subtle)] truncate">
                                  {preset.subtitle}
                                </p>
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Background Themes (8 Curated Themes with descriptive words) */}
                    <section className="space-y-3 pt-4 border-t border-[var(--cp-border-subtle)]">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[var(--cp-text-subtle)] tracking-wide inline-flex items-center gap-1.5">
                          <Palette className="w-3.5 h-3.5 text-[var(--cp-accent-text)]" aria-hidden="true" />
                          <span>Canvas Theme</span>
                        </h3>
                        <span className="text-xs font-medium text-[var(--cp-text-muted)]">
                          {activeThemeObj?.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {THEME_OPTIONS.map((opt) => {
                          const active = prefs.theme === opt.id;
                          return (
                            <motion.button
                              key={opt.id}
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              onClick={() => onUpdatePrefs({ theme: opt.id as ThemeId })}
                              aria-pressed={active}
                              className={`cp-btn-tactile p-2 sm:p-2.5 min-h-[48px] rounded-xl border text-left flex items-center gap-2 ${
                                active
                                  ? 'border-[var(--cp-accent)] bg-[var(--cp-accent-soft)] shadow-2xs'
                                  : 'border-[var(--cp-border)] bg-[var(--cp-surface-alt)]/45 hover:bg-[var(--cp-surface-hover)]'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className="w-6 h-6 rounded-full border border-black/15 shrink-0 relative flex items-center justify-center overflow-hidden"
                                style={{ background: opt.swatchBg }}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full border border-white/60"
                                  style={{ background: opt.swatchAccent }}
                                />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] sm:text-xs font-semibold text-[var(--cp-text)] leading-tight">
                                  {opt.label}
                                </p>
                                <p className="text-[10px] text-[var(--cp-text-subtle)] truncate">
                                  {opt.isDark ? 'Dark palette' : 'Light palette'}
                                </p>
                              </div>
                              {active && (
                                <Check
                                  className="w-3.5 h-3.5 text-[var(--cp-accent-text)] shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                            </motion.button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Animated Background & Backdrop Pattern */}
                    <section className="space-y-4 pt-4 border-t border-[var(--cp-border-subtle)]">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-[var(--cp-text)] inline-flex items-center gap-1.5">
                            <Sparkles
                              className="w-3.5 h-3.5 text-[var(--cp-accent-text)]"
                              aria-hidden="true"
                            />
                            <span>Animated Backdrop</span>
                          </h3>
                          <p className="text-xs text-[var(--cp-text-subtle)]">
                            {prefs.animatedBackground
                              ? `${activeAnimObj?.label} · ${activeAnimObj?.detail}`
                              : 'Ambient motion paused'}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={prefs.animatedBackground}
                          aria-label="Toggle animated background"
                          onClick={() =>
                            onUpdatePrefs({ animatedBackground: !prefs.animatedBackground })
                          }
                          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                            prefs.animatedBackground
                              ? 'bg-[var(--cp-accent)]'
                              : 'bg-[var(--cp-surface-alt)]'
                          }`}
                        >
                          <span
                            className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                              prefs.animatedBackground ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>

                      {prefs.animatedBackground && (
                        <div className="grid grid-cols-2 gap-1.5 p-1.5 bg-[var(--cp-surface-alt)] rounded-xl">
                          {ANIMATED_BG_OPTIONS.map((item, idx) => {
                            const active = prefs.animatedBgStyle === item.id;
                            const spanLast =
                              idx === ANIMATED_BG_OPTIONS.length - 1 &&
                              ANIMATED_BG_OPTIONS.length % 2 === 1;
                            return (
                              <motion.button
                                key={item.id}
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                onClick={() =>
                                  onUpdatePrefs({ animatedBgStyle: item.id as AnimatedBgStyleId })
                                }
                                aria-pressed={active}
                                className={`relative isolate py-2 px-2.5 text-left rounded-lg transition-colors ${
                                  spanLast ? 'col-span-2' : ''
                                } ${
                                  active
                                    ? 'text-[var(--cp-text)] font-semibold'
                                    : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                                }`}
                              >
                                {active && (
                                  <motion.span
                                    layoutId="drawerAnimStyleBg"
                                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                    className="absolute inset-0 -z-10 pointer-events-none rounded-lg bg-[var(--cp-surface)] border border-[var(--cp-accent)]/35 shadow-2xs"
                                  />
                                )}
                                <span className="relative z-20 block text-xs leading-tight">
                                  {item.label}
                                </span>
                                <span className="relative z-20 block text-[10px] text-[var(--cp-text-subtle)] truncate">
                                  {item.detail}
                                </span>
                              </motion.button>
                            );
                          })}
                        </div>
                      )}

                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--cp-text)]">
                            Canvas Pattern
                          </span>
                          <span className="text-[11px] text-[var(--cp-text-subtle)]">
                            {activePatternObj?.detail}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--cp-surface-alt)] rounded-xl">
                          {BG_PATTERN_OPTIONS.map((pat) => {
                            const active = prefs.bgPattern === pat.id;
                            return (
                              <motion.button
                                key={pat.id}
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                onClick={() => onUpdatePrefs({ bgPattern: pat.id as BgPatternId })}
                                aria-pressed={active}
                                className={`relative isolate py-1.5 px-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                                  active
                                    ? 'text-[var(--cp-text)] font-semibold'
                                    : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                                }`}
                              >
                                {active && (
                                  <motion.span
                                    layoutId="drawerPatternBg"
                                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                    className="absolute inset-0 -z-10 pointer-events-none rounded-lg bg-[var(--cp-surface)] border border-[var(--cp-accent)]/35 shadow-2xs"
                                  />
                                )}
                                <span className="relative z-20">{pat.label}</span>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    </section>
                  </motion.div>
                )}

                {studioTab === 'glass' && (
                  <motion.div
                    key="tab-glass"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-6"
                  >
                    {/* Glass Effect & Opacity */}
                    <section className="space-y-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-semibold text-[var(--cp-text-subtle)] tracking-wide inline-flex items-center gap-1.5">
                            <Layers
                              className="w-3.5 h-3.5 text-[var(--cp-accent-text)]"
                              aria-hidden="true"
                            />
                            <span>Glass Refraction Mode</span>
                          </h3>
                          <span className="text-[11px] text-[var(--cp-text-muted)]">
                            {activeGlassObj?.detail}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-1.5 bg-[var(--cp-surface-alt)] rounded-xl">
                          {GLASS_MODE_OPTIONS.map((mode, idx) => {
                            const active = prefs.glassMode === mode.id;
                            const spanFull =
                              idx === GLASS_MODE_OPTIONS.length - 1 &&
                              GLASS_MODE_OPTIONS.length % 3 === 1;
                            return (
                              <motion.button
                                key={mode.id}
                                type="button"
                                whileTap={{ scale: 0.95 }}
                                onClick={() => onUpdatePrefs({ glassMode: mode.id as GlassModeId })}
                                aria-pressed={active}
                                className={`relative isolate py-2 px-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                                  spanFull ? 'col-span-2 sm:col-span-3' : ''
                                } ${
                                  active
                                    ? 'text-[var(--cp-text)] font-semibold'
                                    : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                                }`}
                              >
                                {active && (
                                  <motion.span
                                    layoutId="drawerGlassBg"
                                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                    className="absolute inset-0 -z-10 pointer-events-none rounded-lg bg-[var(--cp-surface)] border border-[var(--cp-accent)]/35 shadow-2xs"
                                  />
                                )}
                                <span className="relative z-20">{mode.label}</span>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between text-xs">
                          <label
                            htmlFor="surface-opacity-slider"
                            className="font-semibold text-[var(--cp-text)] inline-flex items-center gap-1.5"
                          >
                            <Droplets
                              className="w-3.5 h-3.5 text-[var(--cp-accent-text)]"
                              aria-hidden="true"
                            />
                            <span>Surface Opacity</span>
                          </label>
                          <span className="font-mono tabular-nums text-[var(--cp-accent-text)] font-semibold">
                            {prefs.surfaceOpacity}%
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.9 }}
                            onClick={() =>
                              onUpdatePrefs({
                                surfaceOpacity: Math.max(50, prefs.surfaceOpacity - 5),
                              })
                            }
                            aria-label="Decrease surface opacity"
                            className="p-2 rounded-lg bg-[var(--cp-surface-alt)] text-[var(--cp-text)] hover:opacity-85 transition-opacity shrink-0"
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          </motion.button>
                          <SmoothSlider
                            id="surface-opacity-slider"
                            min={50}
                            max={100}
                            step={1}
                            value={prefs.surfaceOpacity}
                            onChange={(val) => onUpdatePrefs({ surfaceOpacity: val })}
                            ariaLabel="Surface Opacity"
                            unit="%"
                            ticks={[50, 75, 100]}
                            className="flex-1"
                          />
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.9 }}
                            onClick={() =>
                              onUpdatePrefs({
                                surfaceOpacity: Math.min(100, prefs.surfaceOpacity + 5),
                              })
                            }
                            aria-label="Increase surface opacity"
                            className="p-2 rounded-lg bg-[var(--cp-surface-alt)] text-[var(--cp-text)] hover:opacity-85 transition-opacity shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </motion.button>
                        </div>
                      </div>
                    </section>

                    {/* 2- & 3-Color Accent Mixes + Solids */}
                    <section className="space-y-3 pt-4 border-t border-[var(--cp-border-subtle)]">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[var(--cp-text-subtle)] tracking-wide">
                          Multi-Color Accent Blends
                        </h3>
                        <span className="text-[11px] font-medium text-[var(--cp-text-muted)]">
                          {ACCENT_OPTIONS.find((a) => a.id === prefs.accentColor)?.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {blendAccents.map((acc) => {
                          const active = prefs.accentColor === acc.id;
                          return (
                            <motion.button
                              key={acc.id}
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              onClick={() =>
                                onUpdatePrefs({ accentColor: acc.id as AccentColorId })
                              }
                              aria-pressed={active}
                              aria-label={`Accent color ${acc.label}`}
                              className={`cp-btn-tactile p-2 rounded-xl border text-left flex items-center gap-2 ${
                                active
                                  ? 'border-[var(--cp-accent)] bg-[var(--cp-accent-soft)] shadow-2xs'
                                  : 'border-[var(--cp-border)] bg-[var(--cp-surface-alt)]/45 hover:bg-[var(--cp-surface-hover)]'
                              }`}
                            >
                              <span
                                className="w-5 h-5 rounded-full border border-white/30 shrink-0 shadow-2xs"
                                style={{ background: acc.swatch }}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-semibold text-[var(--cp-text)] truncate">
                                  {acc.label}
                                </p>
                                <p className="text-[10px] text-[var(--cp-text-subtle)]">
                                  {acc.mixTag}
                                </p>
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] text-[var(--cp-text-subtle)] mr-1">
                          Solids:
                        </span>
                        {solidAccents.map((acc) => {
                          const active = prefs.accentColor === acc.id;
                          return (
                            <motion.button
                              key={acc.id}
                              type="button"
                              whileTap={{ scale: 0.9 }}
                              whileHover={{ scale: 1.08 }}
                              onClick={() =>
                                onUpdatePrefs({ accentColor: acc.id as AccentColorId })
                              }
                              aria-pressed={active}
                              aria-label={`Accent color ${acc.label}`}
                              title={acc.label}
                              className={`w-7 h-7 rounded-full border-2 transition-colors flex items-center justify-center ${
                                active ? 'border-[var(--cp-text)]' : 'border-transparent'
                              }`}
                            >
                              <span
                                className="w-5 h-5 rounded-full border border-black/15"
                                style={{ background: acc.swatch }}
                              />
                            </motion.button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Text Color Tone */}
                    <section className="space-y-2.5 pt-4 border-t border-[var(--cp-border-subtle)]">
                      <h3 className="text-xs font-semibold text-[var(--cp-text-subtle)] tracking-wide inline-flex items-center gap-1.5">
                        <Contrast
                          className="w-3.5 h-3.5 text-[var(--cp-accent-text)]"
                          aria-hidden="true"
                        />
                        <span>Text Contrast Tone</span>
                      </h3>
                      <div className="grid grid-cols-2 gap-2">
                        {TEXT_TONE_OPTIONS.map((tone) => {
                          const active = prefs.textTone === tone.id;
                          return (
                            <motion.button
                              key={tone.id}
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              onClick={() => onUpdatePrefs({ textTone: tone.id as TextToneId })}
                              aria-pressed={active}
                              className={`cp-btn-tactile px-3 py-2 text-xs font-medium rounded-xl border text-left ${
                                active
                                  ? 'border-[var(--cp-accent)] bg-[var(--cp-accent-soft)] text-[var(--cp-text)] font-semibold'
                                  : 'border-[var(--cp-border)] bg-[var(--cp-surface-alt)]/45 text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                              }`}
                            >
                              {tone.label}
                            </motion.button>
                          );
                        })}
                      </div>
                    </section>
                  </motion.div>
                )}

                {studioTab === 'typography' && (
                  <motion.div
                    key="tab-typography"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-6"
                  >
                    {/* Fonts & Typography with Specimen */}
                    <section className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[var(--cp-text-subtle)] tracking-wide inline-flex items-center gap-1.5">
                          <Type
                            className="w-3.5 h-3.5 text-[var(--cp-accent-text)]"
                            aria-hidden="true"
                          />
                          <span>Font Pairing</span>
                        </h3>
                        <span className="text-[11px] text-[var(--cp-text-muted)]">
                          {activeFontObj?.pairing}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {FONT_STYLE_OPTIONS.map((f, idx) => {
                          const active = prefs.fontStyle === f.id;
                          const spanLast =
                            idx === FONT_STYLE_OPTIONS.length - 1 &&
                            FONT_STYLE_OPTIONS.length % 2 === 1;
                          return (
                            <motion.button
                              key={f.id}
                              type="button"
                              whileTap={{ scale: 0.95 }}
                              onClick={() => onUpdatePrefs({ fontStyle: f.id as FontStyleId })}
                              aria-pressed={active}
                              className={`relative p-3 rounded-xl border text-left transition-colors ${
                                spanLast ? 'col-span-2' : ''
                              } ${
                                active
                                  ? 'border-[var(--cp-accent)] bg-[var(--cp-accent-soft)]'
                                  : 'border-[var(--cp-border)] bg-[var(--cp-surface-alt)]/45 hover:bg-[var(--cp-surface-hover)]'
                              }`}
                            >
                              <div className="flex items-baseline justify-between gap-2 mb-1">
                                <span
                                  className="text-xl font-bold text-[var(--cp-text)] leading-none"
                                  style={{ fontFamily: fontSpecimenFamily[f.id] }}
                                >
                                  {f.specimen}
                                </span>
                                <span className="text-[11px] font-semibold text-[var(--cp-text)]">
                                  {f.label}
                                </span>
                              </div>
                              <p className="text-[10px] text-[var(--cp-text-subtle)] truncate">
                                {f.pairing}
                              </p>
                            </motion.button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Corner Style */}
                    <section className="space-y-2.5 pt-4 border-t border-[var(--cp-border-subtle)]">
                      <h3 className="text-xs font-semibold text-[var(--cp-text-subtle)] tracking-wide">
                        Card Corner Geometry
                      </h3>
                      <div className="grid grid-cols-3 gap-1.5 p-1 bg-[var(--cp-surface-alt)] rounded-xl">
                        {CARD_RADIUS_OPTIONS.map((r) => {
                          const active = prefs.cardRadius === r.id;
                          return (
                            <motion.button
                              key={r.id}
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              onClick={() => onUpdatePrefs({ cardRadius: r.id as CardRadiusId })}
                              aria-pressed={active}
                              className={`relative isolate py-2 text-xs font-medium rounded-lg transition-colors ${
                                active
                                  ? 'text-[var(--cp-text)] font-semibold'
                                  : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="drawerRadiusBg"
                                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                  className="absolute inset-0 -z-10 pointer-events-none rounded-lg bg-[var(--cp-surface)] border border-[var(--cp-accent)]/35 shadow-2xs"
                                />
                              )}
                              <span className="relative z-20">
                                {r.label} · {r.detail}
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Animation Intensity */}
                    <section className="space-y-2.5 pt-4 border-t border-[var(--cp-border-subtle)]">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-[var(--cp-text-subtle)] tracking-wide">
                          Kinetic Motion &amp; 3D Tilt
                        </h3>
                        <span className="text-[11px] font-medium text-[var(--cp-accent-text)]">
                          {ANIMATION_INTENSITY_OPTIONS.find((m) => m.id === prefs.animationIntensity)?.label || 'Intense'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 p-1 bg-[var(--cp-surface-alt)] rounded-xl">
                        {ANIMATION_INTENSITY_OPTIONS.map((m) => {
                          const active = prefs.animationIntensity === m.id;
                          return (
                            <motion.button
                              key={m.id}
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              onClick={() =>
                                onUpdatePrefs({ animationIntensity: m.id as AnimationIntensityId })
                              }
                              aria-pressed={active}
                              className={`relative isolate py-2 px-1.5 text-center rounded-lg transition-colors ${
                                active
                                  ? 'text-[var(--cp-text)] font-semibold'
                                  : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="drawerMotionIntensityBg"
                                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                  className="absolute inset-0 -z-10 pointer-events-none rounded-lg bg-[var(--cp-surface)] border border-[var(--cp-accent)]/35 shadow-2xs"
                                />
                              )}
                              <span className="relative z-20 block text-xs leading-tight">
                                {m.label}
                              </span>
                              <span className="relative z-20 block text-[9px] text-[var(--cp-text-subtle)] leading-tight mt-0.5 truncate">
                                {m.detail}
                              </span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Reduce Motion */}
                    <section className="pt-4 border-t border-[var(--cp-border-subtle)]">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-[var(--cp-text)]">
                            Reduce Motion
                          </p>
                          <p className="text-[11px] text-[var(--cp-text-subtle)]">
                            Calm UI with minimal transitions and no ambient drift
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={prefs.reduceMotion}
                          aria-label="Toggle reduced motion"
                          onClick={() => onUpdatePrefs({ reduceMotion: !prefs.reduceMotion })}
                          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                            prefs.reduceMotion
                              ? 'bg-[var(--cp-accent)]'
                              : 'bg-[var(--cp-surface-alt)]'
                          }`}
                        >
                          <span
                            className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                              prefs.reduceMotion ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </section>
                  </motion.div>
                )}

                {studioTab === 'security' && (
                  <motion.div
                    key="tab-security"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-5"
                  >
                    {/* Active E2EE Vault Status Card */}
                    <section className="p-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-alt)]/45 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              vaultLocked
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {vaultLocked ? (
                              <Lock className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                            )}
                          </span>
                          <div>
                            <h3 className="text-sm font-semibold text-[var(--cp-text)]">
                              {vaultLocked
                                ? 'Zero-Knowledge Vault Locked'
                                : vaultMode === 'passphrase'
                                ? 'Zero-Knowledge E2EE Unlocked'
                                : 'Automatic E2EE Active'}
                            </h3>
                            <p className="text-[11px] text-[var(--cp-text-subtle)]">
                              AES-256-GCM · {encryptedNotesCount} encrypted note{' '}
                              {encryptedNotesCount === 1 ? 'record' : 'records'}
                            </p>
                          </div>
                        </div>
                      </div>

                      {vaultFingerprint && (
                        <div className="pt-2 border-t border-[var(--cp-border-subtle)] flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[var(--cp-text-subtle)]">Key Fingerprint</span>
                          <span
                            data-testid="vault-fingerprint"
                            className="font-mono font-semibold text-[var(--cp-text)] tabular-nums"
                          >
                            {vaultFingerprint}
                          </span>
                        </div>
                      )}
                    </section>

                    {vaultError && (
                      <div
                        role="alert"
                        className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 font-medium"
                      >
                        {vaultError}
                      </div>
                    )}

                    {vaultNotice && (
                      <div
                        role="status"
                        className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-medium"
                      >
                        {vaultNotice}
                      </div>
                    )}

                    {/* Unlock UI when locked */}
                    {vaultMode === 'passphrase' && vaultLocked && (
                      <form
                        onSubmit={(e) => void handleUnlockSubmit(e)}
                        className="p-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] space-y-3"
                      >
                        <div className="space-y-1">
                          <label
                            htmlFor="vault-unlock-input"
                            className="block text-xs font-semibold text-[var(--cp-text)]"
                          >
                            Unlock Private Notes
                          </label>
                          <p className="text-[11px] text-[var(--cp-text-subtle)]">
                            Enter your encryption passphrase. Your key stays strictly in memory.
                          </p>
                        </div>
                        <input
                          id="vault-unlock-input"
                          type="password"
                          autoComplete="current-password"
                          value={unlockInput}
                          onChange={(e) => setUnlockInput(e.target.value)}
                          placeholder="Enter vault passphrase"
                          className="w-full px-3.5 py-2 text-xs bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                        />
                        <button
                          type="submit"
                          disabled={vaultBusy}
                          className="w-full py-2.5 text-xs font-semibold rounded-xl cp-accent-btn inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{vaultBusy ? 'Deriving Key...' : 'Unlock Vault'}</span>
                        </button>
                      </form>
                    )}

                    {/* Lock / Mode Actions when Passphrase Vault is Unlocked */}
                    {vaultMode === 'passphrase' && !vaultLocked && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={vaultBusy}
                          onClick={() => void handleLockClick()}
                          className="py-2.5 px-3 text-xs font-semibold rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)] inline-flex items-center justify-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                          <span>Lock Vault</span>
                        </button>
                        <button
                          type="button"
                          disabled={vaultBusy}
                          onClick={() => void handleRevertDeviceKey()}
                          className="py-2.5 px-3 text-xs font-medium rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-alt)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] inline-flex items-center justify-center gap-1.5"
                        >
                          <span>Use Auto Key</span>
                        </button>
                      </div>
                    )}

                    {/* Set or Rotate Zero-Knowledge Passphrase */}
                    {!vaultLocked && (
                      <form
                        onSubmit={(e) => void handleEnableOrRotatePassphrase(e)}
                        className="p-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] space-y-3"
                      >
                        <div className="flex items-center gap-2">
                          <KeyRound
                            className="w-4 h-4 text-[var(--cp-accent-text)]"
                            aria-hidden="true"
                          />
                          <h4 className="text-xs font-semibold text-[var(--cp-text)]">
                            {vaultMode === 'passphrase'
                              ? 'Rotate Vault Passphrase'
                              : 'Set Zero-Knowledge Passphrase'}
                          </h4>
                        </div>
                        <p className="text-[11px] text-[var(--cp-text-subtle)] leading-relaxed">
                          Derives a non-exportable AES-256 key via PBKDF2-SHA256 (210,000 rounds).
                          Not stored in any database or server.
                        </p>

                        <div className="space-y-2">
                          <input
                            id="vault-new-passphrase"
                            type="password"
                            autoComplete="new-password"
                            value={passphraseInput}
                            onChange={(e) => setPassphraseInput(e.target.value)}
                            placeholder="New passphrase (min 8 chars)"
                            aria-label="New vault passphrase"
                            className="w-full px-3.5 py-2 text-xs bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                          />
                          <input
                            id="vault-confirm-passphrase"
                            type="password"
                            autoComplete="new-password"
                            value={confirmPassphraseInput}
                            onChange={(e) => setConfirmPassphraseInput(e.target.value)}
                            placeholder="Confirm passphrase"
                            aria-label="Confirm vault passphrase"
                            className="w-full px-3.5 py-2 text-xs bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                          />
                        </div>

                        {passphraseInput.length > 0 && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[var(--cp-text-subtle)]">Key Strength</span>
                              <span className="font-semibold text-[var(--cp-accent-text)]">
                                {strength.label}
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--cp-surface-alt)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${Math.max(15, strength.score * 25)}%`,
                                  background: 'var(--cp-accent-grad)',
                                }}
                              />
                            </div>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={vaultBusy}
                          className="w-full py-2.5 text-xs font-semibold rounded-xl cp-accent-btn inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {vaultBusy
                              ? 'Re-encrypting Notes...'
                              : vaultMode === 'passphrase'
                              ? 'Rotate Passphrase & Re-Encrypt'
                              : 'Enable Passphrase Vault'}
                          </span>
                        </button>
                      </form>
                    )}

                    {/* Studio Security Code (Quick Lock) */}
                    <section
                      aria-label="Studio Security Code"
                      className="p-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              securityCodeRecord
                                ? 'bg-[var(--cp-accent-soft)] text-[var(--cp-accent-text)]'
                                : 'bg-[var(--cp-surface-alt)] text-[var(--cp-text-subtle)]'
                            }`}
                          >
                            <Lock className="w-4 h-4" aria-hidden="true" />
                          </span>
                          <div>
                            <h4 className="text-xs font-semibold text-[var(--cp-text)]">
                              Studio Security Code
                            </h4>
                            <p className="text-[11px] text-[var(--cp-text-subtle)]">
                              {securityCodeRecord
                                ? `Active (${securityCodeRecord.codeLength}-character PIN/code)`
                                : 'Optional 4–12 char lock screen code'}
                            </p>
                          </div>
                        </div>
                        {securityCodeRecord && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onLockAppNow();
                            }}
                            data-testid="drawer-lock-studio-btn"
                            className="px-3 py-1.5 text-[11px] font-semibold rounded-xl cp-accent-btn inline-flex items-center gap-1.5 shrink-0"
                          >
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            <span>Lock Now</span>
                          </button>
                        )}
                      </div>

                      {securityCodeError && (
                        <div
                          role="alert"
                          className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-[11px] text-red-700 dark:text-red-300 font-medium"
                        >
                          {securityCodeError}
                        </div>
                      )}

                      {securityCodeNotice && (
                        <div
                          role="status"
                          className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-200 font-medium"
                        >
                          {securityCodeNotice}
                        </div>
                      )}

                      {securityCodeRecord && (
                        <div className="flex items-center justify-between gap-2 py-2 px-3 rounded-xl bg-[var(--cp-surface-alt)]/55 border border-[var(--cp-border-subtle)]">
                          <span className="text-[11px] font-medium text-[var(--cp-text)]">
                            Lock workspace on app launch
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={securityCodeRecord.lockOnOpen}
                            aria-label="Require security code on app launch"
                            onClick={() =>
                              onToggleSecurityCodeLaunch(!securityCodeRecord.lockOnOpen)
                            }
                            className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${
                              securityCodeRecord.lockOnOpen
                                ? 'bg-[var(--cp-accent)]'
                                : 'bg-[var(--cp-surface-alt)] border border-[var(--cp-border)]'
                            }`}
                          >
                            <span
                              className={`block w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                                securityCodeRecord.lockOnOpen ? 'translate-x-5.5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      )}

                      <form onSubmit={(e) => void handleSaveSecurityCode(e)} className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            id="studio-security-code-input"
                            data-testid="drawer-security-code-input"
                            type="password"
                            autoComplete="new-password"
                            value={securityCodeInput}
                            onChange={(e) => setSecurityCodeInput(e.target.value)}
                            placeholder={securityCodeRecord ? 'New code (4–12)' : 'Set code (4–12)'}
                            aria-label="Studio security code"
                            className="w-full px-3 py-2 text-xs font-mono bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                          />
                          <input
                            id="studio-security-code-confirm"
                            data-testid="drawer-security-code-confirm"
                            type="password"
                            autoComplete="new-password"
                            value={securityCodeConfirm}
                            onChange={(e) => setSecurityCodeConfirm(e.target.value)}
                            placeholder="Confirm code"
                            aria-label="Confirm studio security code"
                            className="w-full px-3 py-2 text-xs font-mono bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={securityCodeBusy}
                            data-testid="drawer-save-security-code-btn"
                            className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-alt)] text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)] disabled:opacity-60"
                          >
                            {securityCodeBusy
                              ? 'Hashing...'
                              : securityCodeRecord
                              ? 'Update Security Code'
                              : 'Enable Security Code'}
                          </button>
                          {securityCodeRecord && (
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveSecurityCode();
                                setSecurityCodeNotice('Security Code removed.');
                              }}
                              className="py-2 px-3 text-xs font-medium rounded-xl text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </form>
                    </section>

                    {/* Security Guarantees Summary */}
                    <div className="pt-2 border-t border-[var(--cp-border-subtle)] space-y-2 text-[11px] text-[var(--cp-text-muted)]">
                      <p className="font-semibold text-[var(--cp-text)]">Verified App Protections</p>
                      <ul className="space-y-1 list-disc ml-4">
                        <li>Personal notes encrypted client-side with unique 96-bit random IVs</li>
                        <li>Signed-in requests verified with Google RS256 ID tokens &amp; owner rules</li>
                        <li>Privacy-enhanced embeds (youtube-nocookie.com) &amp; HTTPS URL checks</li>
                      </ul>
                    </div>
                  </motion.div>
                )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[var(--cp-border-subtle)] flex items-center justify-between gap-3 bg-[var(--cp-surface-alt)]/40">
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={onResetPrefs}
                disabled={
                  JSON.stringify(prefs) === JSON.stringify(DEFAULT_STYLE_PREFERENCES)
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] disabled:opacity-45 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset Defaults</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={onClose}
                className="px-5 py-2 text-xs font-semibold rounded-xl cp-accent-btn inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Done</span>
              </motion.button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
