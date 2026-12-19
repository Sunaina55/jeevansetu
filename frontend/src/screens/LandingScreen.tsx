import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ShieldCheck, WarningCircle, X } from '@phosphor-icons/react';
import { JeevanSetuLogo } from '../components/JeevanSetuLogo';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { ThemeToggleButton } from '../components/ThemeToggleButton';

interface LandingScreenProps {
  hasPlayedIntro: boolean;
  onIntroComplete: () => void;
  onGoogleLogin: () => void;
  isAuthLoading: boolean;
  authError: string | null;
  onDismissError: () => void;
  googleConfigured: boolean | null;
}

export function LandingScreen({
  hasPlayedIntro,
  onIntroComplete,
  onGoogleLogin,
  isAuthLoading,
  authError,
  onDismissError,
  googleConfigured,
}: LandingScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [contentVisible, setContentVisible] = useState(hasPlayedIntro || Boolean(prefersReducedMotion));

  useEffect(() => {
    if (hasPlayedIntro || prefersReducedMotion) {
      setContentVisible(true);
      return;
    }
    const fallbackTimer = window.setTimeout(() => {
      setContentVisible(true);
      onIntroComplete();
    }, 1550);
    return () => window.clearTimeout(fallbackTimer);
  }, [hasPlayedIntro, prefersReducedMotion, onIntroComplete]);

  const handleLogoDone = () => {
    setContentVisible(true);
    onIntroComplete();
  };

  const revealInitial = hasPlayedIntro || prefersReducedMotion ? false : { opacity: 0, y: 14 };
  const revealAnimate = contentVisible ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 };

  return (
    <main className="bg-jeevan-atmosphere relative flex min-h-dvh flex-col items-center justify-between overflow-hidden px-4 py-8 sm:px-6 sm:py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-[36rem] -translate-x-1/2 rounded-full bg-gradient-to-b from-[#3A9685]/10 to-transparent blur-3xl"
      />

      <div className="relative z-10 flex w-full max-w-5xl items-center justify-end">
        <ThemeToggleButton />
      </div>

      <section className="relative z-10 mx-auto flex w-full max-w-lg flex-col items-center text-center">
        {/* Highlight: Animated JeevanSetu Logo Entrance */}
        <JeevanSetuLogo
          animated={!hasPlayedIntro}
          size="hero"
          onEntranceComplete={handleLogoDone}
        />

        {/* Staggered Post-Logo Reveal */}
        <motion.div
          className="mt-7 flex w-full flex-col items-center"
          initial={revealInitial}
          animate={revealAnimate}
          transition={{ duration: prefersReducedMotion ? 0 : 0.55, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1F8A7E]/25 bg-[var(--bg-surface-translucent)] px-3.5 py-1 text-xs font-semibold tracking-wide text-[var(--accent-teal-strong)] shadow-2xs backdrop-blur-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-[#1F8A7E]" aria-hidden="true" />
            Emergency Healthcare Coordination
          </span>

          <h1 className="font-display mt-4 text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            JeevanSetu
          </h1>

          <p className="font-display mt-2.5 text-base font-semibold tracking-tight text-[var(--text-secondary)] sm:text-lg">
            &ldquo;Sahi Hospital. Sahi Waqt. Har Jeevan Ke Liye.&rdquo;
          </p>

          <p className="mt-3 max-w-md text-sm leading-relaxed text-[var(--text-muted)] sm:text-[15px]">
            Connecting emergency patients, ambulances and hospitals through real-time healthcare
            availability.
          </p>
        </motion.div>

        {/* Auth Card & CTA */}
        <motion.div
          className="mt-8 w-full max-w-sm"
          initial={revealInitial}
          animate={revealAnimate}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.55,
            delay: hasPlayedIntro || prefersReducedMotion ? 0 : 0.14,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          {authError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-[var(--bg-surface)] px-4 py-3 text-left text-xs leading-relaxed text-red-800 shadow-sm dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200"
            >
              <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
              <span className="flex-1">{authError}</span>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error message"
                className="rounded-full p-0.5 text-red-500 transition hover:bg-red-50 hover:text-red-700 dark:text-red-300 dark:hover:bg-red-900/40 cursor-pointer"
              >
                <X weight="bold" className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {googleConfigured === false && !authError && (
            <div
              role="status"
              className="mb-4 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-left text-xs leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/45 dark:text-amber-200"
            >
              Google OAuth is not yet configured on the backend. Add{' '}
              <code className="font-mono font-semibold">GOOGLE_CLIENT_ID</code> and{' '}
              <code className="font-mono font-semibold">GOOGLE_CLIENT_SECRET</code> in{' '}
              <code className="font-mono font-semibold">backend/.env</code> to sign in.
            </div>
          )}

          <GoogleSignInButton onClick={onGoogleLogin} isLoading={isAuthLoading} />

          <p className="mt-3.5 flex items-center justify-center gap-1.5 text-xs font-medium text-[var(--text-muted)]">
            <ShieldCheck weight="fill" className="h-4 w-4 text-[var(--accent-teal)]" aria-hidden="true" />
            <span>Your connection to timely emergency care.</span>
          </p>
        </motion.div>
      </section>

      <footer className="relative z-10 mt-8 text-center text-xs text-[var(--text-subtle)]">
        <span>Real-time beds &bull; Verified specialists &bull; Rapid hospital routing</span>
      </footer>
    </main>
  );
}
