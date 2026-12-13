import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Check, ChevronLeft, ChevronRight, RotateCw, Shuffle } from 'lucide-react';
import type { CourseModule } from '../types/course';
import { buildModuleFlashcards } from '../utils/courseMath';

interface FlashcardsDeckProps {
  courseId: string;
  module: CourseModule;
}

const MASTERY_STORAGE_KEY = 'coursepace_flashcard_mastery_v1';

function loadMasteredIds(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(MASTERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    return Array.isArray(parsed[storageKey]) ? parsed[storageKey] : [];
  } catch {
    return [];
  }
}

function saveMasteredIds(storageKey: string, ids: string[]) {
  try {
    const raw = localStorage.getItem(MASTERY_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    parsed[storageKey] = ids;
    localStorage.setItem(MASTERY_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

export function FlashcardsDeck({ courseId, module }: FlashcardsDeckProps) {
  const storageKey = `${courseId}_${module.id}`;
  const baseCards = useMemo(() => buildModuleFlashcards(module), [module]);

  const [masteredIds, setMasteredIds] = useState<string[]>(() => loadMasteredIds(storageKey));
  const [filterMode, setFilterMode] = useState<'all' | 'review'>('all');
  const [orderSeed, setOrderSeed] = useState<string[]>(() => baseCards.map((c) => c.id));
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  useEffect(() => {
    setMasteredIds(loadMasteredIds(storageKey));
    setOrderSeed(baseCards.map((c) => c.id));
    setCurrentIndex(0);
    setIsFlipped(false);
    setFilterMode('all');
  }, [storageKey, baseCards]);

  const orderedCards = useMemo(() => {
    const byId = new Map(baseCards.map((c) => [c.id, c]));
    const list = orderSeed.map((id) => byId.get(id)).filter((c): c is NonNullable<typeof c> => Boolean(c));
    for (const c of baseCards) {
      if (!orderSeed.includes(c.id)) list.push(c);
    }
    if (filterMode === 'review') {
      return list.filter((c) => !masteredIds.includes(c.id));
    }
    return list;
  }, [baseCards, orderSeed, filterMode, masteredIds]);

  const safeIndex = orderedCards.length > 0 ? Math.min(currentIndex, orderedCards.length - 1) : 0;
  const currentCard = orderedCards[safeIndex];
  const masteredCount = baseCards.filter((c) => masteredIds.includes(c.id)).length;
  const masteryPct = baseCards.length > 0 ? Math.round((masteredCount / baseCards.length) * 100) : 0;

  function handleMark(mastered: boolean) {
    if (!currentCard) return;
    const next = mastered
      ? Array.from(new Set([...masteredIds, currentCard.id]))
      : masteredIds.filter((id) => id !== currentCard.id);
    setMasteredIds(next);
    saveMasteredIds(storageKey, next);
    setIsFlipped(false);
    if (orderedCards.length > 1) {
      setCurrentIndex((prev) => (prev + 1) % orderedCards.length);
    }
  }

  function handleShuffle() {
    const copy = [...orderSeed];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setOrderSeed(copy);
    setCurrentIndex(0);
    setIsFlipped(false);
  }

  return (
    <div className="space-y-5">
      {/* Header & Deck Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[var(--cp-text)]">
            Day {module.dayNumber} Recall Flashcards
          </h3>
          <p className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
            {masteredCount} of {baseCards.length} concepts mastered ({masteryPct}%)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-[var(--cp-surface-alt)] rounded-lg">
            {(
              [
                { id: 'all', label: `All (${baseCards.length})` },
                { id: 'review', label: `To Review (${Math.max(0, baseCards.length - masteredCount)})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setFilterMode(opt.id);
                  setCurrentIndex(0);
                  setIsFlipped(false);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterMode === opt.id
                    ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] shadow-2xs'
                    : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleShuffle}
            aria-label="Shuffle flashcards"
            className="p-1.5 text-[var(--cp-text-muted)] hover:text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-lg transition-colors"
          >
            <Shuffle className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Progress Line */}
      <div className="w-full h-1 bg-[var(--cp-surface-alt)] rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${masteryPct}%`,
            backgroundColor: masteryPct === 100 ? 'var(--cp-success)' : 'var(--cp-accent)',
          }}
        />
      </div>

      {orderedCards.length === 0 ? (
        <div className="py-10 px-6 text-center bg-[var(--cp-surface-alt)] rounded-2xl space-y-3">
          <p className="text-sm font-semibold text-[var(--cp-text)]">
            All cards for Day {module.dayNumber} are marked Mastered!
          </p>
          <p className="text-xs text-[var(--cp-text-muted)]">
            Switch back to "All" anytime to review the full deck again.
          </p>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="px-4 py-2 text-xs font-semibold bg-[var(--cp-surface)] border border-[var(--cp-border)] rounded-xl text-[var(--cp-text)] hover:bg-[var(--cp-surface-hover)] transition-colors"
          >
            Review Full Deck
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Interactive 3D Flip Card */}
          <div style={{ perspective: 1200 }}>
            <motion.button
              type="button"
              whileTap={{ scale: 0.985 }}
              onClick={() => setIsFlipped((f) => !f)}
              aria-label={isFlipped ? 'Show concept prompt' : 'Reveal flashcard answer'}
              animate={{ rotateY: isFlipped ? 180 : 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28, mass: 0.9 }}
              style={{ transformStyle: 'preserve-3d' }}
              className="relative w-full min-h-[220px] rounded-2xl text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--cp-accent)]"
            >
              {/* Front Face */}
              <div
                aria-hidden={isFlipped}
                style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
                className="w-full min-h-[220px] p-6 sm:p-8 rounded-2xl border bg-[var(--cp-surface-alt)] border-[var(--cp-border)] hover:border-[var(--cp-accent)]/40 flex flex-col justify-between transition-colors shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-medium text-[var(--cp-accent-text)]">
                    {currentCard.category}
                  </span>
                  <span className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
                    Card {safeIndex + 1} / {orderedCards.length}
                  </span>
                </div>

                <div className="py-5">
                  <p className="text-base sm:text-lg font-semibold text-[var(--cp-text)] leading-relaxed">
                    {currentCard.front}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs text-[var(--cp-text-subtle)] w-full">
                  <span className="inline-flex items-center gap-1.5">
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Click card to reveal answer</span>
                  </span>
                  {masteredIds.includes(currentCard.id) && (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mastered</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Back Face */}
              <div
                aria-hidden={!isFlipped}
                style={{
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)',
                }}
                className="absolute inset-0 w-full min-h-[220px] p-6 sm:p-8 rounded-2xl border bg-[var(--cp-accent-soft)] border-[var(--cp-accent)]/35 flex flex-col justify-between shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-medium text-[var(--cp-accent-text)]">
                    Answer &amp; Takeaway
                  </span>
                  <span className="text-xs text-[var(--cp-text-subtle)] tabular-nums">
                    Card {safeIndex + 1} / {orderedCards.length}
                  </span>
                </div>

                <div className="py-5">
                  <p className="text-sm sm:text-base text-[var(--cp-text)] leading-relaxed">
                    {currentCard.back}
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs text-[var(--cp-text-subtle)] w-full">
                  <span className="inline-flex items-center gap-1.5">
                    <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Click card to flip back</span>
                  </span>
                  {masteredIds.includes(currentCard.id) && (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mastered</span>
                    </span>
                  )}
                </div>
              </div>
            </motion.button>
          </div>

          {/* Navigation & Mastery Rating Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsFlipped(false);
                  setCurrentIndex((prev) => (prev - 1 + orderedCards.length) % orderedCards.length);
                }}
                aria-label="Previous flashcard"
                className="px-3 py-2 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-xl hover:opacity-90 transition-colors inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsFlipped(false);
                  setCurrentIndex((prev) => (prev + 1) % orderedCards.length);
                }}
                aria-label="Next flashcard"
                className="px-3 py-2 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] rounded-xl hover:opacity-90 transition-colors inline-flex items-center gap-1"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleMark(false)}
                className="px-3.5 py-2 text-xs font-medium text-[var(--cp-text)] bg-[var(--cp-surface-alt)] border border-[var(--cp-border)] rounded-xl hover:bg-[var(--cp-surface-hover)] transition-colors whitespace-nowrap"
              >
                Review Again
              </button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={() => handleMark(true)}
                className="px-4 py-2 text-xs font-semibold text-[var(--cp-accent-fg)] bg-[var(--cp-accent)] rounded-xl hover:bg-[var(--cp-accent-hover)] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Got It</span>
              </motion.button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
