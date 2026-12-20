import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowSquareOut, CircleNotch, Clock, NavigationArrow, X } from '@phosphor-icons/react';
import type { ActiveBedHold } from '../types';

interface ActiveBedHoldBannerProps {
  activeHold: ActiveBedHold | null;
  expiredNotice: string | null;
  onDismissExpiredNotice: () => void;
  onReleaseHold: (isExpiry?: boolean) => Promise<void>;
  onOpenHospital?: (hospitalId: string) => void;
}

function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ActiveBedHoldBanner({
  activeHold,
  expiredNotice,
  onDismissExpiredNotice,
  onReleaseHold,
  onOpenHospital,
}: ActiveBedHoldBannerProps) {
  const prefersReducedMotion = useReducedMotion();
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    activeHold ? Math.max(0, Date.parse(activeHold.expiresAt) - Date.now()) : 0
  );
  const [isReleasing, setIsReleasing] = useState(false);
  const [isMapsConfirmOpen, setIsMapsConfirmOpen] = useState(false);
  const autoReleaseTriggeredRef = useRef(false);

  useEffect(() => {
    if (!activeHold) {
      setRemainingMs(0);
      autoReleaseTriggeredRef.current = false;
      return;
    }

    autoReleaseTriggeredRef.current = false;
    const tick = () => {
      const diff = Date.parse(activeHold.expiresAt) - Date.now();
      if (diff <= 0) {
        setRemainingMs(0);
        if (!autoReleaseTriggeredRef.current) {
          autoReleaseTriggeredRef.current = true;
          void onReleaseHold(true);
        }
      } else {
        setRemainingMs(diff);
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [activeHold, onReleaseHold]);

  useEffect(() => {
    if (!isMapsConfirmOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMapsConfirmOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMapsConfirmOpen]);

  const handleManualRelease = async () => {
    if (isReleasing) return;
    setIsReleasing(true);
    try {
      await onReleaseHold(false);
    } finally {
      setIsReleasing(false);
    }
  };

  const handleConfirmDirections = () => {
    if (!activeHold) return;
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      `${activeHold.lat},${activeHold.lng}`
    )}&travelmode=driving&dir_action=navigate`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setIsMapsConfirmOpen(false);
  };

  if (!activeHold && !expiredNotice) {
    return null;
  }

  return (
    <>
      {activeHold ? (
        <div
          role="region"
          aria-label="Active emergency bed hold"
          className="sticky top-0 z-40 w-full border-b border-red-900/40 bg-gradient-to-r from-red-800 via-red-700 to-rose-700 text-white shadow-md"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-2.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            {/* Left: Pulsing light-red/white status dot + Hospital Name + Bed ID */}
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-200 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 animate-pulse rounded-full bg-red-200" />
              </span>

              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {onOpenHospital ? (
                  <button
                    type="button"
                    onClick={() => onOpenHospital(activeHold.hospitalId)}
                    className="truncate text-left text-xs font-bold text-white underline-offset-2 hover:underline sm:text-sm cursor-pointer"
                  >
                    {activeHold.hospitalName}
                  </button>
                ) : (
                  <span className="truncate text-xs font-bold text-white sm:text-sm">
                    {activeHold.hospitalName}
                  </span>
                )}

                <span className="inline-flex shrink-0 items-center rounded-full bg-white px-2.5 py-0.5 font-display text-[11px] font-extrabold tracking-wide text-red-800">
                  {activeHold.bedId}
                </span>

                <span className="hidden text-[11px] text-red-100 md:inline">
                  ({activeHold.label})
                </span>
              </div>
            </div>

            {/* Center: Live 20-min Countdown Timer */}
            <div className="flex items-center justify-between gap-2 sm:justify-center">
              <div
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-red-300/40 bg-red-950/50 px-3 py-1 text-xs font-semibold tabular-nums text-white"
              >
                <Clock weight="fill" className="h-3.5 w-3.5 shrink-0 text-red-200" aria-hidden="true" />
                <span>Hold: {formatCountdown(remainingMs)}</span>
              </div>
            </div>

            {/* Right: Open Directions + Release Bed */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsMapsConfirmOpen(true)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3.5 py-1 text-xs font-semibold text-red-800 shadow-xs transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
              >
                <NavigationArrow weight="fill" className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                <span>Open Directions</span>
              </button>

              <button
                type="button"
                disabled={isReleasing}
                onClick={() => void handleManualRelease()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-red-200/40 bg-red-950/35 px-3.5 py-1 text-xs font-semibold text-white transition hover:bg-red-950/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60 cursor-pointer"
              >
                {isReleasing ? (
                  <>
                    <CircleNotch weight="bold" className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Releasing...</span>
                  </>
                ) : (
                  <span>Release Bed</span>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : expiredNotice ? (
        <div
          role="status"
          className="sticky top-0 z-40 w-full border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-amber-900 shadow-xs dark:border-amber-700/70 dark:bg-amber-950/90 dark:text-amber-100 sm:px-6"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 text-xs font-semibold sm:text-sm">
            <span className="flex items-center gap-2">
              <Clock weight="fill" className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>{expiredNotice}</span>
            </span>
            <button
              type="button"
              onClick={onDismissExpiredNotice}
              aria-label="Dismiss expired hold notice"
              className="rounded-full p-1 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/60 cursor-pointer"
            >
              <X weight="bold" className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Directions Confirmation Modal */}
      <AnimatePresence>
        {isMapsConfirmOpen && activeHold && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="banner-maps-confirm-title"
          >
            <motion.div
              aria-hidden="true"
              className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMapsConfirmOpen(false)}
            />

            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-full max-w-md rounded-[28px] border border-[var(--border-modal)] bg-[var(--bg-modal)] p-6 shadow-[var(--shadow-modal)]"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1F8A7E]/15 text-[var(--accent-teal)]">
                <NavigationArrow weight="fill" className="h-6 w-6" aria-hidden="true" />
              </div>

              <h3
                id="banner-maps-confirm-title"
                className="font-display mt-3 text-center text-lg font-bold text-[var(--text-primary)]"
              >
                Open Google Maps to navigate to {activeHold.hospitalName}?
              </h3>
              <p className="mt-1.5 text-center text-xs leading-relaxed text-[var(--text-muted)]">
                Directions will open in a new tab with your locked Bed ID{' '}
                <strong className="text-[var(--text-primary)]">{activeHold.bedId}</strong> ready for arrival.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setIsMapsConfirmOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDirections}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-4 py-2.5 text-sm font-semibold text-white shadow-md transition hover:brightness-105 cursor-pointer"
                >
                  <span>Allow &amp; Open Maps</span>
                  <ArrowSquareOut weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

// holds bed