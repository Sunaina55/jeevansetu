import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Ambulance,
  ArrowLeft,
  ArrowSquareOut,
  Bed,
  Check,
  CheckCircle,
  CircleNotch,
  Clock,
  Hourglass,
  House,
  MapPin,
  NavigationArrow,
  Phone,
  Pulse,
  ShieldCheck,
  SignOut,
  Stethoscope,
  Users,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import type {
  ActiveBedHold,
  AuthUser,
  BedTypeKey,
  Hospital,
  Lodge,
  SelectedHoldLodge,
  SpecialtyKey,
  UserLocation,
} from '../types';
import {
  bookHospitalBed,
  fetchHospitalDetail,
  joinHospitalWaitlist,
} from '../services/hospitalService';
import { SPECIALTY_META } from '../services/symptomTriage';
import { getBedBorderClass, getBedCountTextClass } from '../utils/bedStyles';
import {
  enrichSingleLodge,
  formatShelterDistance,
  type EnrichedLodge,
} from '../utils/shelterHelpers';
import { JeevanSetuLogo } from '../components/JeevanSetuLogo';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { ShelterDetailModal } from '../components/ShelterDetailModal';

interface HospitalDetailScreenProps {
  user: AuthUser;
  location: UserLocation;
  hospitalId: string;
  initialHospital?: Hospital | null;
  initialSpecialty?: SpecialtyKey | 'all';
  activeHold: ActiveBedHold | null;
  onSetActiveHold: (hold: ActiveBedHold) => void;
  onReleaseActiveHold: (isExpiry?: boolean) => Promise<void>;
  refreshTrigger?: number;
  onBackToHospitals: () => void;
  onSignOut: () => void;
}

interface ActiveWaitlistTicket {
  token: string;
  position: number;
  targetLabel: string;
  waitingCount: number;
}

type BookingSelection =
  | { kind: 'bedType'; key: BedTypeKey }
  | { kind: 'specialty'; key: SpecialtyKey };

const SPECIALTY_KEYS: SpecialtyKey[] = ['cardiac', 'neuro', 'trauma', 'respiratory'];
const BED_TYPE_KEYS: BedTypeKey[] = ['emergency', 'icu', 'normal'];
const BED_TYPE_LABELS: Record<BedTypeKey, string> = {
  emergency: 'Emergency',
  icu: 'ICU',
  normal: 'Normal Ward',
};

function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeTotalBeds(hospital: Hospital | null): number {
  if (!hospital) return 0;
  if (typeof hospital.availableBeds === 'number') return hospital.availableBeds;
  return SPECIALTY_KEYS.reduce(
    (sum, key) => sum + Number(hospital.specialties?.[key]?.bedsAvailable ?? 0),
    0
  );
}

function buildLodgeMapsUrl(lodge: Lodge, fallbackAddress?: string): string {
  const hasCoords =
    typeof lodge.lat === 'number' &&
    typeof lodge.lng === 'number' &&
    Number.isFinite(lodge.lat) &&
    Number.isFinite(lodge.lng);
  if (hasCoords) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      `${lodge.lat},${lodge.lng}`
    )}&travelmode=driving&dir_action=navigate`;
  }
  const dest = fallbackAddress ? `${lodge.name}, ${fallbackAddress}` : lodge.name;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    dest
  )}&travelmode=driving&dir_action=navigate`;
}

function formatHospitalShelterTravelTime(distanceMeters: number): string {
  if (distanceMeters <= 1500) {
    const mins = Math.max(2, Math.round(distanceMeters / 75));
    return `~${mins} min walk`;
  }
  const mins = Math.max(5, Math.round((distanceMeters / 1000 / 20) * 60));
  return `~${mins} min by cab/auto`;
}

function toSelectedHoldLodge(lodge: Lodge, hospitalAddress?: string): SelectedHoldLodge {
  return {
    lodgeId: lodge.lodgeId,
    name: lodge.name,
    type: lodge.type,
    address: lodge.address,
    distanceMeters: lodge.distanceMeters,
    pricePerNight: lodge.pricePerNight,
    phone: lodge.phone,
    lat: lodge.lat,
    lng: lodge.lng,
    mapsUrl: buildLodgeMapsUrl(lodge, lodge.address || hospitalAddress),
  };
}

export function HospitalDetailScreen({
  user,
  location,
  hospitalId,
  initialHospital = null,
  initialSpecialty = 'all',
  activeHold,
  onSetActiveHold,
  onReleaseActiveHold,
  refreshTrigger = 0,
  onBackToHospitals,
  onSignOut,
}: HospitalDetailScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hospital, setHospital] = useState<Hospital | null>(initialHospital);
  const [lodges, setLodges] = useState<Lodge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [selection, setSelection] = useState<BookingSelection>(() => {
    if (initialSpecialty !== 'all') {
      return { kind: 'specialty', key: initialSpecialty };
    }
    return { kind: 'bedType', key: 'emergency' };
  });

  const holdForThisHospital = activeHold?.hospitalId === hospitalId ? activeHold : null;
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    holdForThisHospital ? Math.max(0, Date.parse(holdForThisHospital.expiresAt) - Date.now()) : 0
  );
  const [waitlistTicket, setWaitlistTicket] = useState<ActiveWaitlistTicket | null>(null);
  const [isBooking, setIsBooking] = useState(false);
  const [isJoiningWaitlist, setIsJoiningWaitlist] = useState(false);
  const [isReleasing, setIsReleasing] = useState(false);
  const [isMapsModalOpen, setIsMapsModalOpen] = useState(false);
  const [selectedLodgeId, setSelectedLodgeId] = useState<string | null>(
    () => holdForThisHospital?.selectedLodge?.lodgeId ?? null
  );
  const [detailModalShelter, setDetailModalShelter] = useState<EnrichedLodge | null>(null);

  useEffect(() => {
    setSelectedLodgeId(holdForThisHospital?.selectedLodge?.lodgeId ?? null);
  }, [hospitalId, holdForThisHospital?.selectedLodge?.lodgeId]);

  useEffect(() => {
    let cancelled = false;
    async function loadDetail() {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const res = await fetchHospitalDetail(hospitalId, {
          lat: location.lat,
          lng: location.lng,
        });
        if (cancelled) return;
        setHospital(res.hospital);
        setLodges(res.lodges || []);
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to load hospital details.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadDetail();
    return () => {
      cancelled = true;
    };
  }, [hospitalId, location.lat, location.lng, refreshTrigger]);

  // Keep local countdown display synced with lifted activeHold (auto-release is driven by global banner)
  useEffect(() => {
    if (!holdForThisHospital) {
      setRemainingMs(0);
      return;
    }

    const tick = () => {
      setRemainingMs(Math.max(0, Date.parse(holdForThisHospital.expiresAt) - Date.now()));
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [holdForThisHospital]);

  useEffect(() => {
    if (!isMapsModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMapsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMapsModalOpen]);

  const selectionLabel = useMemo(() => {
    if (selection.kind === 'bedType') {
      return hospital?.bedTypes?.[selection.key]?.label || BED_TYPE_LABELS[selection.key];
    }
    return SPECIALTY_META[selection.key].label;
  }, [selection, hospital]);

  const selectedStats = useMemo(() => {
    if (!hospital) return { available: 0, waiting: 0 };
    if (selection.kind === 'bedType') {
      const bt = hospital.bedTypes?.[selection.key];
      return {
        available: Number(bt?.available ?? 0),
        waiting: Number(bt?.waiting ?? 0),
      };
    }
    const spec = hospital.specialties?.[selection.key];
    return {
      available: Number(spec?.bedsAvailable ?? 0),
      waiting: Number(spec?.waiting ?? 0),
    };
  }, [hospital, selection]);

  const selectedLodge = useMemo(() => {
    if (!selectedLodgeId) return null;
    const fromList = lodges.find((l) => l.lodgeId === selectedLodgeId);
    if (fromList) {
      return toSelectedHoldLodge(fromList, hospital?.address);
    }
    if (holdForThisHospital?.selectedLodge?.lodgeId === selectedLodgeId) {
      return holdForThisHospital.selectedLodge;
    }
    return null;
  }, [selectedLodgeId, lodges, hospital?.address, holdForThisHospital]);

  const handleToggleLodgeSelection = (lodge: Lodge) => {
    const nextLodge =
      selectedLodgeId === lodge.lodgeId
        ? null
        : toSelectedHoldLodge(lodge, hospital?.address);

    setSelectedLodgeId(nextLodge?.lodgeId ?? null);
    if (holdForThisHospital) {
      onSetActiveHold({
        ...holdForThisHospital,
        selectedLodge: nextLodge,
      });
    }
  };

  const handleClearSelectedLodge = () => {
    setSelectedLodgeId(null);
    if (holdForThisHospital && holdForThisHospital.selectedLodge) {
      onSetActiveHold({
        ...holdForThisHospital,
        selectedLodge: null,
      });
    }
  };

  const handleBookBed = async () => {
    if (!hospital || isBooking || selectedStats.available <= 0) return;
    if (activeHold && activeHold.hospitalId !== hospital.hospitalId) {
      setErrorMessage(
        `You already have an active hold (${activeHold.bedId}) at ${activeHold.hospitalName}. Release it from the top banner before locking another bed.`
      );
      return;
    }

    setIsBooking(true);
    setErrorMessage(null);
    setWaitlistTicket(null);

    try {
      const payload =
        selection.kind === 'bedType'
          ? { bedType: selection.key }
          : { specialty: selection.key };

      const res = await bookHospitalBed(hospital.hospitalId, payload, {
        lat: location.lat,
        lng: location.lng,
      });

      const hold: ActiveBedHold = {
        hospitalId: hospital.hospitalId,
        hospitalName: res.hospital.name || hospital.name,
        lat: res.hospital.lat ?? hospital.lat,
        lng: res.hospital.lng ?? hospital.lng,
        specialty: selection.kind === 'specialty' ? selection.key : null,
        bedType: selection.kind === 'bedType' ? selection.key : null,
        bedId: res.bedId,
        label: selectionLabel,
        expiresAt: res.expiresAt,
        selectedLodge: selectedLodge ?? null,
      };
      setHospital(res.hospital);
      onSetActiveHold(hold);
      setRemainingMs(Math.max(0, Date.parse(res.expiresAt) - Date.now()));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to lock bed.');
    } finally {
      setIsBooking(false);
    }
  };

  const handleManualReleaseClick = async () => {
    if (isReleasing) return;
    setIsReleasing(true);
    try {
      await onReleaseActiveHold(false);
    } finally {
      setIsReleasing(false);
    }
  };

  const handleJoinWaitlist = async () => {
    if (!hospital || isJoiningWaitlist || selectedStats.available > 0) return;
    setIsJoiningWaitlist(true);
    setErrorMessage(null);

    try {
      const payload =
        selection.kind === 'bedType'
          ? { bedType: selection.key }
          : { specialty: selection.key };

      const res = await joinHospitalWaitlist(hospital.hospitalId, payload, {
        lat: location.lat,
        lng: location.lng,
      });

      setHospital(res.hospital);
      setWaitlistTicket({
        token: res.token,
        position: res.position,
        targetLabel: selectionLabel,
        waitingCount: res.waitingCount,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to join waitlist.');
    } finally {
      setIsJoiningWaitlist(false);
    }
  };

  const handleConfirmMaps = () => {
    if (!hospital) return;
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      `${hospital.lat},${hospital.lng}`
    )}&travelmode=driving&dir_action=navigate`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setIsMapsModalOpen(false);
  };

  const availableBeds = useMemo(() => computeTotalBeds(hospital), [hospital]);
  const receptionPhone = hospital?.receptionPhone || hospital?.phone || '';
  const initials = (user.name || user.email || 'J')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div className="bg-jeevan-atmosphere min-h-dvh">
      {/* Top Bar */}
      <header className="relative z-20 border-b border-[var(--border-header)] bg-[var(--bg-chrome-translucent)] backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToHospitals}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-tint)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
            >
              <ArrowLeft weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Hospitals</span>
            </button>
            <JeevanSetuLogo size="sm" />
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-1.5 rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] sm:inline-flex">
              <MapPin weight="fill" className="h-3.5 w-3.5 text-[var(--accent-teal)]" aria-hidden="true" />
              <span className="max-w-[180px] truncate">{location.label}</span>
            </div>

            <ThemeToggleButton />

            <div className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1 pr-3 pl-1">
              {user.picture && !avatarFailed ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0B2545] text-[11px] font-bold text-white">
                  {initials}
                </div>
              )}
              <span className="hidden text-xs font-semibold text-[var(--text-primary)] sm:inline">
                {user.givenName || user.name}
              </span>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-body)] transition hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
            >
              <SignOut weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-[var(--bg-surface)] px-4 py-3 text-sm text-red-700 shadow-xs dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300"
          >
            <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <span className="flex-1">{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Dismiss error"
              className="rounded-full p-0.5 text-red-500 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/40 cursor-pointer"
            >
              <X weight="bold" className="h-4 w-4" />
            </button>
          </div>
        )}

        {isLoading && !hospital ? (
          <div className="space-y-4">
            <div className="h-44 animate-pulse rounded-[28px] bg-[var(--bg-surface)]" />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-28 animate-pulse rounded-3xl bg-[var(--bg-surface)]" />
              <div className="h-28 animate-pulse rounded-3xl bg-[var(--bg-surface)]" />
            </div>
          </div>
        ) : hospital ? (
          <>
            {/* Hospital Header Banner */}
            <motion.section
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="rounded-[28px] bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.45)] sm:p-8"
            >
              <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {typeof hospital.distanceKm === 'number' && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-semibold text-[#B8F2E6]">
                        <Ambulance weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                        {hospital.distanceKm} km from your location
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-white/90">
                      <Clock weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                      Updated{' '}
                      {new Date(hospital.lastUpdated).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <h1 className="font-garamond-semibold text-[1.95rem] text-white sm:text-[2.4rem]">
                    {hospital.name}
                  </h1>

                  <p className="flex items-start gap-1.5 text-sm text-white/85">
                    <MapPin weight="fill" className="mt-0.5 h-4 w-4 shrink-0 text-[#7CE7D7]" aria-hidden="true" />
                    <span>{hospital.address || 'Kolkata, West Bengal'}</span>
                  </p>
                </div>

                <a
                  href={`tel:${receptionPhone}`}
                  className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-[#0B2545] shadow-md transition hover:bg-[#E7F5F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7CE7D7]"
                >
                  <Phone weight="fill" className="h-4 w-4 text-[#1F8A7E]" aria-hidden="true" />
                  <span>Call Reception</span>
                </a>
              </div>
            </motion.section>

            {/* Live Bed Status Cards (Strict conditional waiting: only show waiting card if selected category has 0 available) */}
            <section className="space-y-3.5">
              <div
                className={`grid gap-4 ${
                  selectedStats.available === 0 ? 'sm:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                <div className="ocean-card rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Available Beds ({selectionLabel})
                    </span>
                    <div className="ocean-well flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1F8A7E]/15 text-[var(--accent-teal)]">
                      <Bed weight="fill" className="h-5 w-5" aria-hidden="true" />
                    </div>
                  </div>
                  <div className="mt-2 flex items-baseline gap-3">
                    <p className="font-garamond-num-semibold text-[2.5rem] text-[var(--text-primary)] sm:text-[2.75rem]">
                      {selectedStats.available}
                    </p>
                    <span className="text-xs font-medium text-[var(--text-subtle)]">
                      ({availableBeds} total hospital capacity)
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-subtle)]">
                    {selectedStats.available > 0
                      ? 'Ready for immediate emergency lock'
                      : '0 beds available in this category'}
                  </p>
                </div>

                {selectedStats.available === 0 && (
                  <div className="rounded-3xl border-2 border-red-400 bg-red-50/40 p-5 shadow-[var(--shadow-card)] dark:border-red-500/75 dark:bg-red-950/45">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-red-700 dark:text-red-300">
                        Current Queue ({selectionLabel})
                      </span>
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-900/60 dark:text-red-300">
                        <Hourglass weight="fill" className="h-5 w-5" aria-hidden="true" />
                      </div>
                    </div>
                    <p className="font-display mt-2 text-2xl font-extrabold text-red-700 dark:text-red-300 sm:text-3xl">
                      Waiting: {selectedStats.waiting} patients
                    </p>
                    <p className="mt-1 text-xs text-red-700/80 dark:text-red-300/85">
                      Join the live waitlist below to reserve the next available bed
                    </p>
                  </div>
                )}
              </div>

              {/* Discharge Banner Pill */}
              <div className="ocean-well inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] px-4 py-2.5 text-center text-xs font-semibold text-[var(--accent-teal-strong)] sm:text-sm">
                <Pulse weight="fill" className="h-4 w-4 shrink-0 text-[var(--accent-teal)]" aria-hidden="true" />
                <span>
                  A patient to be discharged in {hospital.nextDischargeMins ?? 20} mins
                </span>
              </div>
            </section>

            {/* Active Bed Lock State OR Bed Category & Specialty Selector + Book / Waitlist */}
            {holdForThisHospital ? (
              <motion.section
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className="ocean-card rounded-[28px] border-2 border-[#1F8A7E]/45 bg-[var(--bg-surface)] p-6 shadow-[0_16px_45px_-16px_rgba(31,138,126,0.28)] sm:p-8"
              >
                <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
                  <div className="space-y-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1F8A7E]/15 px-3 py-1 text-xs font-semibold text-[var(--accent-teal-strong)]">
                      <CheckCircle weight="fill" className="h-4 w-4" aria-hidden="true" />
                      Bed Locked ({holdForThisHospital.label})
                    </span>

                    <div className="ocean-well rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-modal)] px-5 py-4">
                      <p className="font-display text-2xl font-extrabold tracking-wider text-[var(--text-primary)] sm:text-3xl">
                        BED ID: {holdForThisHospital.bedId}
                      </p>
                      <p className="mt-1.5 text-sm font-medium text-[var(--text-body)]">
                        Show this Bed ID to the hospital receptionist upon arrival.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck weight="fill" className="h-4 w-4 text-[var(--accent-teal)]" aria-hidden="true" />
                        Hold expires automatically if arrival exceeds 20 minutes
                      </span>
                    </div>

                    {holdForThisHospital.selectedLodge && (
                      <div className="rounded-2xl border border-[#1F8A7E]/30 bg-[var(--bg-surface-selected)] p-3.5">
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-teal-strong)]">
                              Selected Attendant Lodge
                            </p>
                            <p className="mt-0.5 truncate text-sm font-bold text-[var(--text-primary)]">
                              {holdForThisHospital.selectedLodge.name}
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                              {formatShelterDistance(holdForThisHospital.selectedLodge.distanceMeters)}{' '}
                              away &bull;{' '}
                              {holdForThisHospital.selectedLodge.pricePerNight === 0
                                ? 'Free Night Shelter'
                                : `Low-cost Lodge (₹${holdForThisHospital.selectedLodge.pricePerNight}/night)`}
                            </p>
                          </div>

                          <a
                            href={holdForThisHospital.selectedLodge.mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-xs transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-active)] hover:text-[var(--accent-teal-strong)]"
                          >
                            <NavigationArrow weight="fill" className="h-3.5 w-3.5 text-[var(--accent-teal)]" aria-hidden="true" />
                            <span>Lodge Directions</span>
                            <ArrowSquareOut weight="fill" className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-stretch gap-3 sm:min-w-[240px]">
                    <div className="ocean-well rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] px-5 py-3 text-center">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Hold Expires In
                      </p>
                      <p
                        aria-live="polite"
                        className="font-display mt-1 text-3xl font-extrabold tabular-nums text-[var(--text-secondary)]"
                      >
                        {formatCountdown(remainingMs)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsMapsModalOpen(true)}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(19,64,116,0.5)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
                    >
                      <NavigationArrow weight="fill" className="h-4 w-4" aria-hidden="true" />
                      <span>Start Navigation</span>
                    </button>

                    <button
                      type="button"
                      disabled={isReleasing}
                      onClick={() => void handleManualReleaseClick()}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-60"
                    >
                      {isReleasing ? 'Releasing hold...' : 'Cancel Hold & Release Bed'}
                    </button>
                  </div>
                </div>
              </motion.section>
            ) : (
              <section className="ocean-card rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-7">
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    Select Bed Type or Department
                  </h2>
                </div>

                {/* Bed Types Row (Emergency, ICU, Normal Ward) */}
                {hospital.bedTypes && (
                  <div className="mt-4">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      Ward &amp; Bed Categories
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {BED_TYPE_KEYS.map((btKey) => {
                        const bt = hospital.bedTypes?.[btKey];
                        if (!bt) return null;
                        const avail = bt.available;
                        const isSelected =
                          selection.kind === 'bedType' && selection.key === btKey;

                        return (
                          <button
                            key={btKey}
                            type="button"
                            onClick={() => {
                              setSelection({ kind: 'bedType', key: btKey });
                              setWaitlistTicket(null);
                              setErrorMessage(null);
                            }}
                            className={`interactive-bed-card flex flex-col rounded-2xl p-4 text-left ${getBedBorderClass(
                              avail
                            )} ${
                              isSelected
                                ? 'bed-option-selected'
                                : 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[var(--text-primary)]">{bt.label}</span>
                              {avail > 0 ? (
                                <span
                                  className={`text-xs font-extrabold ${getBedCountTextClass(
                                    avail
                                  )}`}
                                >
                                  {avail} available
                                </span>
                              ) : (
                                <span className="text-xs font-extrabold text-red-700 dark:text-red-300">
                                  0 beds available
                                </span>
                              )}
                            </div>

                            {avail === 0 && (
                              <p className="mt-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
                                Waiting: {bt.waiting} patients
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Specialties Row */}
                <div className="mt-5">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Medical Specialties
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {SPECIALTY_KEYS.map((key) => {
                      const spec = hospital.specialties?.[key];
                      const beds = spec?.bedsAvailable ?? 0;
                      const docs = spec?.doctorsOnDuty ?? 0;
                      const waiting = spec?.waiting ?? 0;
                      const isSelected =
                        selection.kind === 'specialty' && selection.key === key;

                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setSelection({ kind: 'specialty', key });
                            setWaitlistTicket(null);
                            setErrorMessage(null);
                          }}
                          className={`interactive-bed-card flex flex-col rounded-2xl p-3.5 text-left ${getBedBorderClass(
                            beds
                          )} ${
                            isSelected
                              ? 'bed-option-selected'
                              : 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-sm font-bold text-[var(--text-primary)]">
                              {SPECIALTY_META[key].label}
                            </span>
                            <span
                              className={`text-xs font-extrabold ${getBedCountTextClass(beds)}`}
                            >
                              {beds} bed{beds === 1 ? '' : 's'}
                            </span>
                          </div>
                          {beds > 0 ? (
                            <p className="mt-1 flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                              <Stethoscope weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                              {docs} doctor{docs === 1 ? '' : 's'} on duty
                            </p>
                          ) : (
                            <p className="mt-1 text-[11px] font-semibold text-red-700 dark:text-red-300">
                              0 beds available &bull; Waiting: {waiting} patients
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Waitlist Token Confirmation */}
                {waitlistTicket && (
                  <div className="mt-5 rounded-2xl border-2 border-amber-400 bg-amber-50/70 p-4 dark:border-amber-500/70 dark:bg-amber-950/45">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Added to {waitlistTicket.targetLabel} Waitlist
                        </p>
                        <p className="font-display mt-1 text-lg font-extrabold text-[var(--text-primary)]">
                          Queue Token: {waitlistTicket.token} &bull; Position #
                          {waitlistTicket.position}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-300 dark:text-amber-200 dark:ring-amber-600/60">
                        <Users weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                        Waiting: {waitlistTicket.waitingCount} patients
                      </span>
                    </div>
                  </div>
                )}

                {/* Conditional Primary CTA: Book Your Bed OR Wait in Line */}
                <div className="mt-6 flex flex-col gap-3 border-t border-[var(--border-soft)] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1 text-xs text-[var(--text-muted)]">
                    <div>
                      <span>
                        Selected: <strong className="text-[var(--text-primary)]">{selectionLabel}</strong>
                      </span>
                      {selectedStats.available > 0 ? (
                        <span className="ml-2 font-semibold text-[var(--accent-teal-strong)]">
                          &bull; {selectedStats.available} bed
                          {selectedStats.available === 1 ? '' : 's'} available
                        </span>
                      ) : (
                        <span className="ml-2 font-semibold text-red-700 dark:text-red-300">
                          &bull; 0 beds available &bull; Waiting: {selectedStats.waiting} patients
                        </span>
                      )}
                    </div>
                    {selectedLodge && (
                      <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                        <House weight="fill" className="h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" aria-hidden="true" />
                        <span>
                          Attendant Lodge:{' '}
                          <strong className="font-semibold">{selectedLodge.name}</strong> (
                          {formatShelterDistance(selectedLodge.distanceMeters)} away)
                        </span>
                      </p>
                    )}
                  </div>

                  {selectedStats.available > 0 ? (
                    <button
                      type="button"
                      disabled={isBooking}
                      onClick={() => void handleBookBed()}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-7 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(19,64,116,0.5)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] disabled:pointer-events-none disabled:opacity-50 cursor-pointer"
                    >
                      {isBooking ? (
                        <>
                          <CircleNotch weight="bold" className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Locking Bed...</span>
                        </>
                      ) : (
                        <span>Book Your Bed</span>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isJoiningWaitlist}
                      onClick={() => void handleJoinWaitlist()}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-red-600 to-amber-600 px-7 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(220,38,38,0.45)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:pointer-events-none disabled:opacity-60 cursor-pointer"
                    >
                      {isJoiningWaitlist ? (
                        <>
                          <CircleNotch weight="bold" className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Joining Waitlist...</span>
                        </>
                      ) : (
                        <>
                          <Hourglass weight="fill" className="h-4 w-4" aria-hidden="true" />
                          <span>Wait in Line</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* Nearby Winter Shelters & Attendant Lodges */}
            <section className="ocean-card rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <House weight="fill" className="h-5 w-5 text-[var(--text-secondary)]" aria-hidden="true" />
                  <h2 className="font-garamond-semibold text-[1.45rem] text-[var(--text-primary)] sm:text-[1.6rem]">
                    Nearby Winter Shelters &amp; Attendant Lodges
                  </h2>
                </div>
                {lodges.length > 0 && (
                  <p className="text-xs text-[var(--text-subtle)]">
                    Select a shelter or lodge to attach it to your hospital visit
                  </p>
                )}
              </div>

              {lodges.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--text-subtle)]">
                  No nearby shelters listed for this facility yet.
                </p>
              ) : (
                <>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {lodges.map((lodge) => {
                      const isSelected = selectedLodgeId === lodge.lodgeId;
                      const isFree = lodge.pricePerNight === 0;
                      const distanceLabel = formatShelterDistance(lodge.distanceMeters);
                      const travelTimeLabel = formatHospitalShelterTravelTime(
                        lodge.distanceMeters
                      );
                      const enrichedLodge = enrichSingleLodge(
                        lodge,
                        hospital ?? undefined,
                        location
                      );

                      return (
                        <div
                          key={lodge.lodgeId}
                          role="button"
                          tabIndex={0}
                          aria-pressed={isSelected}
                          onClick={() => handleToggleLodgeSelection(lodge)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              handleToggleLodgeSelection(lodge);
                            }
                          }}
                          className={`interactive-card flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-2xl border p-4 text-left ${
                            isSelected
                              ? 'bed-option-selected border-[var(--card-border)] bg-[var(--bg-surface-selected)]'
                              : 'border-[var(--card-border)] bg-[var(--card-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                    isFree
                                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-700/60'
                                      : 'bg-[#1F8A7E]/12 text-[var(--accent-teal-strong)] ring-1 ring-[#1F8A7E]/30'
                                  }`}
                                >
                                  {isFree
                                    ? 'Free Night Shelter'
                                    : `Low-cost Lodge • ₹${lodge.pricePerNight}/night`}
                                </span>
                                {lodge.type && (
                                  <span className="inline-block rounded-full bg-[#134074]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] dark:bg-blue-950/60">
                                    {lodge.type}
                                  </span>
                                )}
                              </div>

                              {isSelected && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#002545] px-2.5 py-0.5 text-[11px] font-bold text-white dark:bg-[#2DD4BF] dark:text-[#07111E]">
                                  <Check weight="bold" className="h-3 w-3" aria-hidden="true" />
                                  <span>Selected</span>
                                </span>
                              )}
                            </div>

                            <h3 className="font-garamond-semibold mt-2 text-[1.2rem] text-[var(--text-primary)] sm:text-[1.3rem]">
                              {lodge.name}
                            </h3>

                            {lodge.address && (
                              <p className="mt-1 flex items-start gap-1 text-xs leading-relaxed text-[var(--text-muted)]">
                                <MapPin
                                  weight="fill"
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]"
                                  aria-hidden="true"
                                />
                                <span>{lodge.address}</span>
                              </p>
                            )}

                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {distanceLabel} away
                              </span>
                              <span className="inline-flex items-center gap-1 text-[var(--text-subtle)]">
                                <Clock weight="fill" className="h-3 w-3 text-[var(--accent-teal)]" aria-hidden="true" />
                                {travelTimeLabel}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-soft)] pt-3">
                            <a
                              href={`tel:${lodge.phone}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#1F8A7E]/15 px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-teal-strong)] transition hover:bg-[#1F8A7E]/25"
                            >
                              <Phone weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Call</span>
                            </a>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailModalShelter(enrichedLodge);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-active)] hover:text-[var(--accent-teal-strong)] cursor-pointer"
                            >
                              <NavigationArrow weight="fill" className="h-3.5 w-3.5 text-[var(--accent-teal)]" aria-hidden="true" />
                              <span>Directions</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Selected Lodge Confirmation Bar */}
                  {selectedLodge && (
                    <div className="mt-4 flex flex-col justify-between gap-3 rounded-2xl border border-[#1F8A7E]/35 bg-[var(--bg-surface-selected)] px-4 py-3.5 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#002545] text-white dark:bg-[#2DD4BF] dark:text-[#07111E]">
                          <CheckCircle weight="fill" className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <p className="text-xs font-medium text-[var(--text-body)] sm:text-sm">
                          <span className="font-bold text-[var(--text-primary)]">Selected Lodge:</span>{' '}
                          {selectedLodge.name} ({formatShelterDistance(selectedLodge.distanceMeters)}{' '}
                          away)
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={selectedLodge.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105"
                        >
                          <NavigationArrow weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Navigate on Google Maps</span>
                          <ArrowSquareOut weight="fill" className="h-3 w-3" aria-hidden="true" />
                        </a>

                        <button
                          type="button"
                          onClick={handleClearSelectedLodge}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-muted)] transition hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <X weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Clear</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        ) : null}
      </main>

      {/* Google Maps Confirmation Modal */}
      <AnimatePresence>
        {isMapsModalOpen && hospital && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="maps-confirm-title"
          >
            <motion.div
              aria-hidden="true"
              className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMapsModalOpen(false)}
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
                id="maps-confirm-title"
                className="font-display mt-3 text-center text-lg font-bold text-[var(--text-primary)]"
              >
                Open Google Maps to navigate to {hospital.name}?
              </h3>
              <p className="mt-1.5 text-center text-xs leading-relaxed text-[var(--text-muted)]">
                Directions will open in a new tab with your locked Bed ID{' '}
                <strong className="text-[var(--text-primary)]">{activeHold?.bedId}</strong> ready for arrival.
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setIsMapsModalOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmMaps}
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
      <ShelterDetailModal
        shelter={detailModalShelter}
        onClose={() => setDetailModalShelter(null)}
      />
    </div>
  );
}
