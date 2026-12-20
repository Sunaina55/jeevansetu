import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Ambulance, Building2, MapPin, ShieldCheck } from 'lucide-react';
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
          className="w-full rounded-[28px] border border-[#DCE7F2] bg-white/90 p-6 text-center shadow-[0_16px_45px_-16px_rgba(11,37,69,0.14)] backdrop-blur-sm sm:p-8"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B2545]/8 to-[#1F8A7E]/15 text-[#1F8A7E]">
            <MapPin className="h-7 w-7" aria-hidden="true" />
          </div>

          <h2 className="font-display mt-4 text-xl font-bold text-[#0B2545] sm:text-2xl">
            Ready to connect you with nearby care
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#486581]">
            Confirm your location preference so JeevanSetu can prioritize emergency hospitals with
            live bed and specialist availability closest to you.
          </p>

          <div className="mt-6 grid gap-3 text-left sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E6EFF6] bg-[#F8FBFE] p-3.5">
              <Building2 className="h-4 w-4 text-[#134074]" aria-hidden="true" />
              <p className="mt-2 text-xs font-semibold text-[#0B2545]">Live Bed Counts</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#627D98]">
                Cardiac, neuro, trauma &amp; respiratory readiness.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6EFF6] bg-[#F8FBFE] p-3.5">
              <Ambulance className="h-4 w-4 text-[#1F8A7E]" aria-hidden="true" />
              <p className="mt-2 text-xs font-semibold text-[#0B2545]">Fastest Routing</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#627D98]">
                Distance-sorted hospitals when every minute counts.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E6EFF6] bg-[#F8FBFE] p-3.5">
              <ShieldCheck className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
              <p className="mt-2 text-xs font-semibold text-[#0B2545]">Privacy First</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#627D98]">
                Use GPS or enter your area manually anytime.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsLocationModalOpen(true)}
            className="mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-7 py-3 text-sm font-semibold text-white shadow-md transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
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
