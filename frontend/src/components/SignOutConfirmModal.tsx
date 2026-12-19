import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { SignOut, WarningCircle, X } from '@phosphor-icons/react';

interface SignOutConfirmModalProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

/**
 * Centered confirmation modal before permanently signing out and clearing
 * the user's backend record and any unallocated bed hold.
 */
export function SignOutConfirmModal({
  isOpen,
  onCancel,
  onConfirm,
}: SignOutConfirmModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIsSigningOut(false);
      setErrorMessage(null);
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSigningOut) {
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSigningOut, onCancel]);

  const handleConfirmClick = async () => {
    if (isSigningOut) {
      return;
    }
    setErrorMessage(null);
    setIsSigningOut(true);
    try {
      await onConfirm();
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to sign out right now. Please try again.';
      setErrorMessage(message);
      setIsSigningOut(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sign-out-modal-title"
          aria-describedby="sign-out-modal-description"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
            onClick={() => {
              if (!isSigningOut) {
                onCancel();
              }
            }}
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            aria-hidden="true"
          />

          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.96, y: 8 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, y: 6 }
            }
            transition={{
              duration: prefersReducedMotion ? 0 : 0.22,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative z-10 w-full max-w-md rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-modal)] sm:p-7"
          >
            <button
              type="button"
              onClick={onCancel}
              disabled={isSigningOut}
              aria-label="Close sign out confirmation"
              className="absolute top-5 right-5 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F8A7E] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X weight="bold" className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="flex flex-col items-start">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-600 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300">
                <SignOut weight="fill" className="h-5 w-5" aria-hidden="true" />
              </div>

              <h2
                id="sign-out-modal-title"
                className="font-[Poppins,sans-serif] text-xl font-bold tracking-tight text-[var(--text-primary)]"
              >
                Confirm to sign out
              </h2>

              <p
                id="sign-out-modal-description"
                className="mt-2.5 text-sm leading-relaxed text-[var(--text-muted)]"
              >
                Your account details will be permanently removed from our
                database for your privacy, and any unallocated bed hold will be
                released.
              </p>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-4 flex w-full items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300"
                >
                  <WarningCircle
                    weight="fill"
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="mt-6 flex w-full flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={isSigningOut}
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--text-body)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F8A7E] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmClick()}
                  disabled={isSigningOut}
                  className="inline-flex h-11 items-center justify-center rounded-xl bg-red-600 px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isSigningOut ? 'Signing out...' : 'Confirm'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
