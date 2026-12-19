import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowSquareOut,
  Check,
  Clock,
  Copy,
  House,
  MapPin,
  NavigationArrow,
  Phone,
  X,
} from '@phosphor-icons/react';
import type { EnrichedLodge } from '../utils/shelterHelpers';

interface ShelterDetailModalProps {
  shelter: EnrichedLodge | null;
  onClose: () => void;
}

export function ShelterDetailModal({ shelter, onClose }: ShelterDetailModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const [copiedAddress, setCopiedAddress] = useState(false);

  useEffect(() => {
    setCopiedAddress(false);
    if (!shelter) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shelter, onClose]);

  const handleCopyAddress = async () => {
    if (!shelter) return;
    try {
      await navigator.clipboard.writeText(`${shelter.name}, ${shelter.resolvedAddress}`);
      setCopiedAddress(true);
      window.setTimeout(() => setCopiedAddress(false), 2000);
    } catch {
      // Ignore clipboard permission errors safely
    }
  };

  const isFree = shelter?.pricePerNight === 0;

  return (
    <AnimatePresence>
      {shelter && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shelter-modal-title"
        >
          {/* Translucent Backdrop */}
          <motion.div
            aria-hidden="true"
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
            onClick={onClose}
          />

          {/* Centered Modal Card */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-lg rounded-[28px] border border-[var(--border-modal)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-modal)] sm:p-7"
          >
            {/* Header: Name + Pricing Badge + Close Button */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B2545]/10 to-[#1F8A7E]/15 text-[var(--accent-teal)] dark:from-[#1F8A7E]/25 dark:to-[#134074]/30">
                  <House weight="fill" className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        isFree
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-700/60'
                          : 'bg-[var(--bg-surface-tint)] text-[var(--accent-teal-strong)] ring-1 ring-[#1F8A7E]/30'
                      }`}
                    >
                      {isFree ? 'Free' : `Low-cost • ₹${shelter.pricePerNight}/night`}
                    </span>
                    <span className="rounded-full bg-[#134074]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] dark:bg-blue-950/60">
                      {shelter.type}
                    </span>
                  </div>

                  <h2
                    id="shelter-modal-title"
                    className="font-display mt-2 text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl"
                  >
                    {shelter.name}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close shelter details"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
              >
                <X weight="bold" className="h-4 w-4" />
              </button>
            </div>

            {/* Address & Landmark + Copy Address */}
            <div className="mt-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)]">
                    Address &amp; Landmark
                  </p>
                  <p className="mt-1 text-sm font-medium leading-relaxed text-[var(--text-primary)]">
                    {shelter.resolvedAddress}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyAddress()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-active)] hover:text-[var(--accent-teal-strong)] cursor-pointer"
                >
                  {copiedAddress ? (
                    <>
                      <Check weight="bold" className="h-3.5 w-3.5 text-[var(--accent-teal)]" aria-hidden="true" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy Address</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Distance & Approx Travel Time */}
            <div className="mt-3.5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-modal)] p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <MapPin weight="fill" className="h-3.5 w-3.5 text-[var(--accent-teal)]" aria-hidden="true" />
                  Distance
                </p>
                <p className="font-display mt-1 text-base font-bold text-[var(--text-primary)]">
                  {shelter.distanceLabel} away
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-modal)] p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <Clock weight="fill" className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                  Est. Travel Time
                </p>
                <p className="font-display mt-1 text-base font-bold text-[var(--text-primary)]">
                  ~{shelter.estimatedTravelMins} min by cab/auto
                </p>
              </div>
            </div>

            {/* Directions Summary */}
            <p className="mt-4 rounded-xl bg-[var(--bg-surface-tint)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--accent-teal-strong)] ring-1 ring-[#1F8A7E]/25">
              {shelter.hospitalName
                ? `Located near ${shelter.hospitalName} — open Google Maps for turn-by-turn directions.`
                : 'Open Google Maps for turn-by-turn directions from your current location.'}
            </p>

            {/* Primary Navigation CTA + Call */}
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <a
                href={shelter.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(19,64,116,0.45)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]"
              >
                <NavigationArrow weight="fill" className="h-4 w-4" aria-hidden="true" />
                <span>Navigate on Google Maps</span>
                <ArrowSquareOut weight="fill" className="h-3.5 w-3.5 opacity-85" aria-hidden="true" />
              </a>

              <a
                href={`tel:${shelter.phone}`}
                className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)]"
              >
                <Phone weight="fill" className="h-4 w-4 text-[var(--accent-teal)]" aria-hidden="true" />
                <span>Call</span>
              </a>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
