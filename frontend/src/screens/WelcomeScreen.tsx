import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Ambulance, Hospital, MapPin, ShieldCheck } from '@phosphor-icons/react';
import type { AuthUser, UserLocation } from '../types';
import { UserProfileHeader } from '../components/UserProfileHeader';
import { LocationPermissionModal } from '../components/LocationPermissionModal';

interface WelcomeScreenProps {
  user: AuthUser;
  onSignOut: () => void;
  onLocationComplete: (location: UserLocation) => void;
}

export function WelcomeScreen({ user, onSignOut, onLocationComplete }: WelcomeScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsLocationModalOpen(true);
    }, prefersReducedMotion ? 0 : 280);
    return () => window.clearTimeout(timer);
  }, [prefersReducedMotion]);

  return (
    <div className="bg-jeevan-atmosphere flex min-h-dvh flex-col">
      <UserProfileHeader user={user} onSignOut={onSignOut} />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-10 sm:px-6">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="w-full rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface-translucent)] p-6 text-center shadow-[var(--shadow-card)] backdrop-blur-sm sm:p-8"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B2545]/10 to-[#1F8A7E]/18 text-[var(--accent-teal)] dark:from-[#1F8A7E]/25 dark:to-[#134074]/30">
            <MapPin weight="fill" className="h-7 w-7" aria-hidden="true" />
          </div>

          <h2 className="font-display mt-4 text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
            Ready to connect you with nearby care
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
            Confirm your location preference so JeevanSetu can prioritize emergency hospitals with
            live bed and specialist availability closest to you.
          </p>

          <div className="mt-6 grid gap-3 text-left sm:grid-cols-3">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-3.5">
              <Hospital weight="fill" className="h-5 w-5 text-[var(--text-secondary)]" aria-hidden="true" />
              <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">Live Bed Counts</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-subtle)]">
                Cardiac, neuro, trauma &amp; respiratory readiness.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-3.5">
              <Ambulance weight="fill" className="h-5 w-5 text-[var(--accent-teal)]" aria-hidden="true" />
              <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">Fastest Routing</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-subtle)]">
                Distance-sorted hospitals when every minute counts.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-3.5">
              <ShieldCheck weight="fill" className="h-5 w-5 text-[var(--accent-teal-strong)]" aria-hidden="true" />
              <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">Privacy First</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-subtle)]">
                Use GPS or enter your area manually anytime.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsLocationModalOpen(true)}
            className="mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-7 py-3 text-sm font-semibold text-white shadow-md transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
          >
            <MapPin weight="fill" className="h-4 w-4" aria-hidden="true" />
            <span>Set Up Location</span>
          </button>
        </motion.div>
      </main>

      <LocationPermissionModal
        isOpen={isLocationModalOpen}
        onComplete={onLocationComplete}
        onClose={() => setIsLocationModalOpen(false)}
        canDismiss={true}
      />
    </div>
  );
}
