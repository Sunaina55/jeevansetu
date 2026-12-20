import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Ambulance,
  ArrowLeft,
  ArrowRight,
  Bed,
  Check,
  CheckCircle,
  ClipboardText,
  Copy,
  FirstAidKit,
  MapPin,
  Phone,
  PhoneCall,
  ShareNetwork,
} from '@phosphor-icons/react';
import type { ActiveBedHold, Hospital, UserLocation } from '../types';
import { fetchHospitals } from '../services/hospitalService';
import { sortHospitals } from '../utils/hospitalSort';

interface AmbulanceAssistanceScreenProps {
  location: UserLocation;
  activeHold: ActiveBedHold | null;
  refreshTrigger?: number;
  onBack: () => void;
  onFindHospital: () => void;
  onOpenHospital: (hospital: Hospital) => void;
}

export function AmbulanceAssistanceScreen({
  location,
  activeHold,
  refreshTrigger = 0,
  onBack,
  onFindHospital,
  onOpenHospital,
}: AmbulanceAssistanceScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [copiedCoords, setCopiedCoords] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      try {
        const res = await fetchHospitals({
          lat: location.lat,
          lng: location.lng,
          city: location.city || location.label,
        });
        if (!cancelled) {
          setHospitals(res.hospitals);
        }
      } catch {
        // Ignore gracefully
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [location.lat, location.lng, location.city, location.label, location.updatedAt, refreshTrigger]);

  const gpsText = useMemo(() => {
    if (typeof location.lat === 'number' && typeof location.lng === 'number') {
      return `${location.label} (${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}) — Maps: https://maps.google.com/?q=${location.lat},${location.lng}`;
    }
    return `Location: ${location.label}`;
  }, [location.label, location.lat, location.lng]);

  const nearestEmergencyHospitals = useMemo(() => {
    const ready = hospitals.filter(
      (h) =>
        (h.specialties?.trauma?.bedsAvailable ?? 0) > 0 ||
        (h.specialties?.cardiac?.bedsAvailable ?? 0) > 0
    );
    return sortHospitals(ready, 'all', 'smart').slice(0, 4);
  }, [hospitals]);

  const handleCopyCoords = async () => {
    try {
      await navigator.clipboard.writeText(gpsText);
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 2200);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleShareCoords = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'JeevanSetu Emergency GPS Location',
          text: gpsText,
        });
        return;
      } catch {
        // Fall through to copy
      }
    }
    await handleCopyCoords();
  };

  return (
    <div className="bg-jeevan-atmosphere min-h-full">
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-tint)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeft weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-700/60">
            <span className="h-2 w-2 animate-pulse rounded-full bg-red-600 dark:bg-red-400" aria-hidden="true" />
            Rapid Dispatch Desk
          </span>
        </div>

        {/* Emergency Dispatch Header */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="rounded-[28px] bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.45)] sm:p-8"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
                <Ambulance weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                Ambulance Assistance
              </span>
              <h1 className="font-garamond mt-3 text-[1.95rem] text-white sm:text-[2.35rem] lg:text-[2.5rem]">
                Immediate Emergency Dispatch &amp; Pre-Alert
              </h1>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-white/80">
                Call national ambulance helplines directly, share your exact GPS coordinates, and
                coordinate arrival with the nearest trauma or cardiac center.
              </p>
            </div>
          </div>
        </motion.section>

        {/* Prominent 108 & 102 Dispatch Buttons */}
        <section className="grid gap-4 sm:grid-cols-2" aria-label="Emergency ambulance numbers">
          <a
            href="tel:108"
            className="group flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-red-200 bg-[#FEF2F2] p-5 shadow-[0_8px_28px_-12px_rgba(153,27,27,0.14)] transition hover:border-red-300 hover:bg-red-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 dark:border-red-800/70 dark:bg-red-950/45 dark:hover:border-red-700 dark:hover:bg-red-950/65"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-600 text-white shadow-xs">
                <Ambulance weight="fill" className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="font-garamond-semibold text-[1.25rem] text-red-800 dark:text-red-200 sm:text-[1.35rem]">
                  Call 108 (Toll-Free)
                </p>
                <p className="mt-0.5 text-xs text-red-700/85 dark:text-red-300/85">
                  Critical trauma, cardiac &amp; emergency ALS dispatch
                </p>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white transition group-hover:bg-red-700">
              <PhoneCall weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dial 108</span>
            </span>
          </a>

          <a
            href="tel:102"
            className="ocean-card ocean-card-interactive group flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] transition hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]"
          >
            <div className="flex items-center gap-4">
              <div className="ocean-well flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#134074]/10 text-[var(--text-secondary)] dark:text-[#7CE0D3]">
                <Phone weight="fill" className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="font-garamond-semibold text-[1.25rem] text-[var(--text-primary)] sm:text-[1.35rem]">
                  Call 102 (Patient Transport)
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Maternal, inter-hospital &amp; non-critical patient transfer
                </p>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white transition group-hover:bg-[#134074] dark:bg-[#1F8A7E] dark:text-[#07111E] dark:group-hover:bg-[#2DD4BF]">
              <PhoneCall weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dial 102</span>
            </span>
          </a>
        </section>

        {/* One-Tap Copy / Share Live GPS Coordinates Card */}
        <section className="ocean-card rounded-[28px] border border-[var(--border-modal)] bg-[var(--bg-modal)] p-5 shadow-[var(--shadow-card)] sm:p-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent-teal-strong)]">
                <MapPin weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                Live GPS Coordinates for Dispatcher
              </span>
              <p className="font-display text-base font-bold text-[var(--text-primary)] sm:text-lg">
                {location.label}
              </p>
              <p className="font-mono text-xs text-[var(--text-muted)]">
                {typeof location.lat === 'number' && typeof location.lng === 'number'
                  ? `Lat: ${location.lat.toFixed(5)} • Lng: ${location.lng.toFixed(5)}`
                  : 'Manual area mode (enable GPS in location settings for exact coordinates)'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopyCoords()}
                className="ocean-well ocean-well-interactive inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-active)] cursor-pointer"
              >
                {copiedCoords ? (
                  <>
                    <Check weight="bold" className="h-4 w-4 text-[var(--accent-teal)]" aria-hidden="true" />
                    <span>Coordinates Copied</span>
                  </>
                ) : (
                  <>
                    <Copy weight="fill" className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                    <span>Copy GPS Coordinates</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleShareCoords()}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 cursor-pointer"
              >
                <ShareNetwork weight="fill" className="h-4 w-4" aria-hidden="true" />
                <span>Share Location</span>
              </button>
            </div>
          </div>
        </section>

        {/* Emergency Pre-Alert Checklist */}
        <section className="ocean-card rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ClipboardText weight="fill" className="h-5 w-5 text-[var(--accent-teal)]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Emergency Pre-Alert Checklist
              </h2>
            </div>

            <button
              type="button"
              onClick={onFindHospital}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-teal)] hover:underline cursor-pointer"
            >
              <span>Browse all hospitals</span>
              <ArrowRight weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Active Bed Hold Link inside Checklist */}
          <div className="ocean-well mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-4">
            {activeHold ? (
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  <CheckCircle weight="fill" className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-teal)]" />
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      Bed Hold Active: {activeHold.bedId} at {activeHold.hospitalName}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Share Bed ID <strong>{activeHold.bedId}</strong> with the ambulance crew and
                      receptionist upon arrival.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const match = hospitals.find((h) => h.hospitalId === activeHold.hospitalId);
                    if (match) onOpenHospital(match);
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#0B2545] px-4 py-2 text-xs font-semibold text-white hover:bg-[#134074] dark:bg-[#1F8A7E] dark:text-[#07111E] dark:hover:bg-[#2DD4BF] cursor-pointer"
                >
                  <span>Open Hold Details</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-2.5">
                  <FirstAidKit weight="fill" className="mt-0.5 h-5 w-5 shrink-0 text-[var(--text-secondary)]" />
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      No emergency bed locked yet
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Lock a bed at a nearby Trauma or Cardiac center before departure so the ward
                      prepares for arrival.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onFindHospital}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1F8A7E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F766E] cursor-pointer"
                >
                  <span>Lock a Bed Now</span>
                </button>
              </div>
            )}
          </div>

          {/* Nearest Trauma / Cardiac Quick-Call List */}
          <div className="mt-4">
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
              Nearest Trauma &amp; Cardiac Ready Hospitals
            </p>
            {isLoading ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {[1, 2].map((s) => (
                  <div key={s} className="h-24 animate-pulse rounded-2xl bg-[var(--bg-surface-muted)]" />
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {nearestEmergencyHospitals.map((hospital) => (
                  <div
                    key={hospital.hospitalId}
                    className="ocean-well ocean-well-interactive flex min-w-0 items-center justify-between gap-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenHospital(hospital)}
                        title={hospital.name}
                        className="font-garamond-semibold block w-full truncate text-left text-[1.3rem] text-[var(--text-primary)] hover:text-[var(--accent-teal)] sm:text-[1.4rem] cursor-pointer"
                      >
                        {hospital.name}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                        {typeof hospital.distanceKm === 'number' && (
                          <span className="font-semibold text-[var(--accent-teal)]">
                            {hospital.distanceKm} km
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Bed weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                          Trauma {hospital.specialties?.trauma?.bedsAvailable ?? 0} &bull; Cardiac{' '}
                          {hospital.specialties?.cardiac?.bedsAvailable ?? 0}
                        </span>
                      </div>
                    </div>

                    <a
                      href={`tel:${hospital.receptionPhone || hospital.phone}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1F8A7E]/15 px-3 py-1.5 text-xs font-semibold text-[var(--accent-teal-strong)] hover:bg-[#1F8A7E]/25"
                    >
                      <Phone weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Pre-Alert</span>
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
