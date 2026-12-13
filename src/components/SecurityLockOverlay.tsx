import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, KeyRound, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';

interface SecurityLockOverlayProps {
  open: boolean;
  codeLengthHint?: number;
  onVerify: (code: string) => Promise<boolean>;
}

export function SecurityLockOverlay({
  open,
  codeLengthHint = 4,
  onVerify,
}: SecurityLockOverlayProps) {
  const [codeInput, setCodeInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntilMs, setLockedUntilMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setCodeInput('');
      setError('');
      setBusy(false);
      return;
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!lockedUntilMs || lockedUntilMs <= Date.now()) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [lockedUntilMs]);

  const cooldownRemainingSec = Math.max(0, Math.ceil((lockedUntilMs - nowMs) / 1000));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (cooldownRemainingSec > 0) return;
    if (!codeInput.trim()) {
      setError('Enter your security code to unlock.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ok = await onVerify(codeInput);
      if (ok) {
        setCodeInput('');
        setFailedAttempts(0);
        setLockedUntilMs(0);
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          const until = Date.now() + 15_000;
          setLockedUntilMs(until);
          setNowMs(Date.now());
          setError('Too many incorrect codes. Wait 15 seconds before trying again.');
        } else {
          setError('Incorrect security code. Try again.');
        }
        setCodeInput('');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Studio Security Code Lock"
          data-testid="security-lock-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[70] flex items-center justify-center px-4 bg-[var(--cp-bg)]/96"
        >
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="w-full max-w-sm cp-spatial-stage rounded-[30px] p-7 space-y-6 text-center"
          >
            <div className="mx-auto w-14 h-14 rounded-2xl bg-[var(--cp-accent-soft)] border border-[var(--cp-border)] flex items-center justify-center shadow-sm">
              <Lock className="w-6 h-6 text-[var(--cp-accent-text)]" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--cp-accent-text)]">
                CoursePace Security Lock
              </p>
              <h2 className="text-xl font-bold text-[var(--cp-text)] font-display">
                Enter Security Code
              </h2>
              <p className="text-xs text-[var(--cp-text-muted)]">
                Enter your {codeLengthHint}-character Studio code to resume studying.
              </p>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-left">
              <label htmlFor="studio-lock-code-input" className="sr-only">
                Studio Security Code
              </label>
              <div className="relative">
                <KeyRound
                  className="w-4 h-4 text-[var(--cp-text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={inputRef}
                  id="studio-lock-code-input"
                  data-testid="security-lock-input"
                  type="password"
                  autoComplete="off"
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Enter security code"
                  className="w-full pl-10 pr-4 py-3 text-sm font-mono tracking-widest bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cp-accent)]"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="text-xs font-medium text-red-600 dark:text-red-400 flex items-center gap-1.5"
                >
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}

              <motion.button
                type="submit"
                whileTap={{ scale: 0.97 }}
                disabled={busy || cooldownRemainingSec > 0}
                data-testid="security-lock-submit"
                className="w-full py-3 px-4 text-sm font-semibold rounded-xl cp-accent-btn flex items-center justify-center gap-2 disabled:opacity-55 shadow-sm"
              >
                <span>
                  {cooldownRemainingSec > 0
                    ? `Try again in ${cooldownRemainingSec}s`
                    : busy
                    ? 'Verifying...'
                    : 'Unlock Studio'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </motion.button>
            </form>

            <div className="pt-2 border-t border-[var(--cp-border-subtle)] flex items-center justify-center gap-1.5 text-[11px] text-[var(--cp-text-subtle)]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>PBKDF2-SHA256 verified locally on your device</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
