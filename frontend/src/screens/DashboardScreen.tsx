import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Ambulance,
  ArrowLeft,
  ArrowsClockwise,
  ArrowsDownUp,
  CaretDown,
  CaretRight,
  Clock,
  Hospital as HospitalIcon,
  House,
  MagnifyingGlass,
  MapPin,
  Phone,
  Pulse,
  SignOut,
  X,
} from '@phosphor-icons/react';
import type { AuthUser, BedTypeKey, Hospital, Lodge, SpecialtyKey, UserLocation } from '../types';
import { fetchHospitals } from '../services/hospitalService';
import { getBedBorderClass, getBedCountTextClass } from '../utils/bedStyles';
import {
  SORT_OPTION_LABELS,
  sortHospitals,
  type SortOption,
} from '../utils/hospitalSort';
import { enrichSingleLodge, type EnrichedLodge } from '../utils/shelterHelpers';
import { JeevanSetuLogo } from '../components/JeevanSetuLogo';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { LocationPermissionModal } from '../components/LocationPermissionModal';
import { WinterSheltersPreview } from '../components/WinterSheltersPreview';
import { ShelterDetailModal } from '../components/ShelterDetailModal';

interface DashboardScreenProps {
  user: AuthUser;
  location: UserLocation;
  onUpdateLocation: (location: UserLocation) => void;
  onSignOut: () => void;
  initialSpecialty?: SpecialtyKey | 'all';
  initialSearchQuery?: string;
  onBackToTriage?: () => void;
  onSelectHospital?: (
    hospital: Hospital,
    activeSpecialty: SpecialtyKey | 'all',
    activeSearchQuery: string
  ) => void;
  onOpenFamilyAssistance?: () => void;
  refreshTrigger?: number;
}

const SPECIALTY_FILTERS: Array<{ key: SpecialtyKey | 'all'; label: string }> = [
  { key: 'all', label: 'All Specialties' },
  { key: 'cardiac', label: 'Cardiac' },
  { key: 'neuro', label: 'Neuro' },
  { key: 'trauma', label: 'Trauma' },
  { key: 'respiratory', label: 'Respiratory' },
];

const SPECIALTY_KEYS: SpecialtyKey[] = ['cardiac', 'neuro', 'trauma', 'respiratory'];
const BED_TYPE_KEYS: BedTypeKey[] = ['emergency', 'icu', 'normal'];

export function DashboardScreen({
  user,
  location,
  onUpdateLocation,
  onSignOut,
  initialSpecialty = 'all',
  initialSearchQuery = '',
  onBackToTriage,
  onSelectHospital,
  onOpenFamilyAssistance,
  refreshTrigger = 0,
}: DashboardScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedSpecialty, setSelectedSpecialty] = useState<SpecialtyKey | 'all'>(initialSpecialty);
  const [searchQuery, setSearchQuery] = useState<string>(initialSearchQuery);
  const [sortBy, setSortBy] = useState<SortOption>('smart');
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [lodges, setLodges] = useState<Lodge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [selectedHospitalShelter, setSelectedHospitalShelter] = useState<EnrichedLodge | null>(
    null
  );

  useEffect(() => {
    setSelectedSpecialty(initialSpecialty);
  }, [initialSpecialty]);

  useEffect(() => {
    setSearchQuery(initialSearchQuery);
  }, [initialSearchQuery]);

  const loadData = async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const data = await fetchHospitals({
        lat: location.lat,
        lng: location.lng,
        city: location.city || location.label,
        specialty: selectedSpecialty === 'all' ? null : selectedSpecialty,
      });
      setHospitals(data.hospitals);
      setLodges(data.lodges);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Unable to load hospital availability.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    location.lat,
    location.lng,
    location.city,
    location.label,
    location.updatedAt,
    selectedSpecialty,
    refreshTrigger,
  ]);

  const filteredHospitals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return hospitals;
    return hospitals.filter((hospital) => {
      if (hospital.name.toLowerCase().includes(q)) return true;
      if (hospital.address?.toLowerCase().includes(q)) return true;
      return SPECIALTY_KEYS.some(
        (key) => key.includes(q) && (hospital.specialties?.[key]?.bedsAvailable ?? 0) > 0
      );
    });
  }, [hospitals, searchQuery]);

  const sortedHospitals = useMemo(
    () => sortHospitals(filteredHospitals, selectedSpecialty, sortBy),
    [filteredHospitals, selectedSpecialty, sortBy]
  );

  const lodgesByHospital = useMemo(() => {
    const map = new Map<string, Lodge[]>();
    for (const lodge of lodges) {
      const list = map.get(lodge.hospitalId) || [];
      list.push(lodge);
      map.set(lodge.hospitalId, list);
    }
    return map;
  }, [lodges]);

  const totalBeds = useMemo(() => {
    return filteredHospitals.reduce((acc, hospital) => {
      const keys =
        selectedSpecialty === 'all' ? SPECIALTY_KEYS : ([selectedSpecialty] as SpecialtyKey[]);
      return (
        acc +
        keys.reduce((sum, key) => sum + (hospital.specialties?.[key]?.bedsAvailable ?? 0), 0)
      );
    }, 0);
  }, [filteredHospitals, selectedSpecialty]);

  const initials = (user.name || user.email || 'J')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const displayFirstName = (user.givenName || user.name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');

  return (
    <div className="bg-jeevan-atmosphere min-h-dvh">
      {/* Top Navigation */}
      <header className="relative z-20 border-b border-[var(--border-header)] bg-[var(--bg-chrome-translucent)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            {onBackToTriage && (
              <button
                type="button"
                onClick={onBackToTriage}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-tint)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
              >
                <ArrowLeft weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to Triage</span>
              </button>
            )}
            <JeevanSetuLogo size="sm" />
            <span className="hidden rounded-full bg-[#1F8A7E]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-teal-strong)] sm:inline-flex">
              Emergency Network
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setIsLocationModalOpen(true)}
              className="inline-flex max-w-[230px] items-center gap-1.5 rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
              title="Update location"
            >
              <MapPin weight="fill" className="h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" aria-hidden="true" />
              <span className="truncate">{location.label}</span>
            </button>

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

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Welcome & Emergency Readiness Banner */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="rounded-[28px] bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.45)] sm:p-8"
        >
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
                <Pulse weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {location.mode === 'gps'
                    ? 'Active Session GPS Enabled'
                    : 'Selected City / Area Mode'}
                </span>
              </div>
              <h1 className="font-garamond mt-3 text-[2rem] text-white sm:text-[2.5rem] lg:text-[2.75rem]">
                Welcome, {displayFirstName}
              </h1>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-white/80">
                Showing hospitals, nursing homes, and emergency bed availability within 20 km of{' '}
                <strong className="font-semibold text-white">{location.label}</strong>.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:flex sm:items-center">
              <div className="rounded-2xl bg-white/10 px-4 py-3 backdrop-blur-xs">
                <p className="text-[11px] font-medium uppercase tracking-wider text-white/70">
                  Hospitals Ready
                </p>
                <p className="font-garamond-num mt-1 text-[2rem] text-white sm:text-[2.2rem]">
                  {filteredHospitals.length}
                </p>
              </div>
              <div className="rounded-2xl bg-white/10 px-4 py-3 backdrop-blur-xs">
                <p className="text-[11px] font-medium uppercase tracking-wider text-white/70">
                  Available Beds
                </p>
                <p className="font-garamond-num mt-1 text-[2rem] text-white sm:text-[2.2rem]">
                  {totalBeds}
                </p>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Specialty Filter & Search Bar */}
        <section className="mt-6 flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Specialty filter">
            {SPECIALTY_FILTERS.map((filter) => {
              const active = selectedSpecialty === filter.key;
              return (
                <button
                  key={filter.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedSpecialty(filter.key)}
                  className={`rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] ${
                    active
                      ? 'bg-[#0B2545] text-white shadow-sm dark:bg-[#1F8A7E] dark:text-[#07111E]'
                      : 'ocean-card border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-body)] hover:border-[#1F8A7E]/50 hover:text-[var(--text-primary)]'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 sm:w-64 sm:flex-none">
              <MagnifyingGlass
                weight="fill"
                className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-placeholder)]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by hospital or specialty..."
                aria-label="Filter hospitals"
                className="ocean-input w-full rounded-full border border-[var(--border-input)] bg-[var(--bg-input)] py-2 pr-8 pl-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear filter"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-[var(--text-subtle)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X weight="bold" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="relative shrink-0">
              <ArrowsDownUp
                weight="bold"
                className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--accent-teal)]"
                aria-hidden="true"
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort hospitals"
                className="ocean-input appearance-none rounded-full border border-[var(--border-input)] bg-[var(--bg-input)] py-2 pr-8 pl-9 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[#1F8A7E]/60 focus:border-[#1F8A7E] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 cursor-pointer"
              >
                {SORT_OPTION_LABELS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <CaretDown
                weight="bold"
                className="pointer-events-none absolute top-1/2 right-3 h-3 w-3 -translate-y-1/2 text-[var(--text-subtle)]"
                aria-hidden="true"
              />
            </div>

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={isLoading}
              className="ocean-card inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-muted)] cursor-pointer disabled:opacity-60"
            >
              <ArrowsClockwise weight="bold" className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </section>

        {/* Hospital Cards */}
        <section className="mt-6">
          {fetchError ? (
            <div className="rounded-2xl border border-red-200 bg-[var(--bg-surface)] p-6 text-center text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300">
              {fetchError}
            </div>
          ) : isLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[1, 2, 3, 4].map((skeleton) => (
                <div
                  key={skeleton}
                  className="h-64 animate-pulse rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
                />
              ))}
            </div>
          ) : filteredHospitals.length === 0 ? (
            <div className="ocean-card rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
              <HospitalIcon weight="fill" className="mx-auto h-9 w-9 text-[var(--text-placeholder)]" />
              <p className="mt-2 font-semibold text-[var(--text-primary)]">
                No hospitals with available beds matched this filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedSpecialty('all');
                  setSearchQuery('');
                }}
                className="mt-3 text-xs font-semibold text-[var(--accent-teal)] hover:underline cursor-pointer"
              >
                Reset filters &amp; show all hospitals
              </button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {sortedHospitals.map((hospital) => {
                const nearbyLodges = lodgesByHospital.get(hospital.hospitalId) || [];
                const handleCardOpen = () => {
                  if (onSelectHospital) {
                    onSelectHospital(hospital, selectedSpecialty, searchQuery);
                  }
                };
                return (
                  <article
                    key={hospital.hospitalId}
                    role={onSelectHospital ? 'button' : undefined}
                    tabIndex={onSelectHospital ? 0 : undefined}
                    onClick={handleCardOpen}
                    onKeyDown={(e) => {
                      if (onSelectHospital && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        handleCardOpen();
                      }
                    }}
                    className={`ocean-card flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-[var(--card-border)] bg-[var(--card-bg)] p-5 shadow-[var(--card-shadow)] ${
                      onSelectHospital
                        ? 'interactive-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]'
                        : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-garamond-semibold text-[1.35rem] text-[var(--text-primary)] sm:text-[1.45rem]">
                              {hospital.name}
                            </h2>
                            {hospital.verified && (
                              <span className="rounded-full bg-[#1F8A7E]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-teal-strong)]">
                                Verified Live
                              </span>
                            )}
                          </div>
                          {hospital.address && (
                            <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-subtle)]">
                              {hospital.address}
                            </p>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                            {typeof hospital.distanceKm === 'number' && (
                              <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-teal)]">
                                <Ambulance weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                                {hospital.distanceKm} km away
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Clock weight="fill" className="h-3.5 w-3.5 text-[var(--text-placeholder)]" aria-hidden="true" />
                              Updated{' '}
                              {new Date(hospital.lastUpdated).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>

                        <a
                          href={`tel:${hospital.phone}`}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                          className="ocean-well ocean-well-interactive inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1F8A7E]/12 px-3 py-1.5 text-xs font-semibold text-[var(--accent-teal-strong)] transition hover:bg-[#1F8A7E]/22"
                        >
                          <Phone weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Call</span>
                        </a>
                      </div>

                      {/* Bed Types Row (Emergency, ICU, Normal Ward) — shown only when All Specialties is active */}
                      {selectedSpecialty === 'all' && hospital.bedTypes && (
                        <div className="mt-4 grid grid-cols-3 gap-2">
                          {BED_TYPE_KEYS.map((btKey) => {
                            const bt = hospital.bedTypes?.[btKey];
                            if (!bt) return null;
                            const avail = bt.available;
                            return (
                              <div
                                key={btKey}
                                className={`rounded-2xl px-2.5 py-2 ${getBedBorderClass(avail)}`}
                              >
                                <p className="truncate text-[11px] font-bold text-[var(--text-primary)]">
                                  {bt.label}
                                </p>
                                {avail > 0 ? (
                                  <p
                                    className={`mt-0.5 text-xs font-extrabold ${getBedCountTextClass(
                                      avail
                                    )}`}
                                  >
                                    {avail} bed{avail === 1 ? '' : 's'}
                                  </p>
                                ) : (
                                  <div className="mt-0.5">
                                    <p className="text-[11px] font-bold text-red-700 dark:text-red-300">
                                      0 beds available
                                    </p>
                                    <p className="text-[10px] font-semibold text-red-600 dark:text-red-300/90">
                                      Waiting: {bt.waiting} patients
                                    </p>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Specialty Care — thin, stacked understated rows */}
                      <div className={selectedSpecialty === 'all' ? 'mt-3 flex flex-col gap-1.5' : 'mt-4 flex flex-col gap-1.5'}>
                        {(selectedSpecialty === 'all' ? SPECIALTY_KEYS : [selectedSpecialty]).map(
                          (key) => {
                            const spec = hospital.specialties?.[key];
                            if (!spec) return null;
                            const avail = spec.bedsAvailable;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onSelectHospital) {
                                    onSelectHospital(hospital, key, searchQuery);
                                  }
                                }}
                                onKeyDown={(e) => e.stopPropagation()}
                                className="interactive-card-inner-row flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--border-row-subtle)] bg-[var(--bg-row-subtle)] px-3 py-2 text-left transition-colors hover:bg-[var(--bg-row-subtle-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
                              >
                                <div className="flex min-w-0 items-center gap-1.5 truncate text-xs">
                                  <span className="font-semibold capitalize text-[var(--text-primary)]">
                                    {key} Care
                                  </span>
                                  <span className="text-[var(--text-placeholder)]" aria-hidden="true">
                                    &bull;
                                  </span>
                                  <span className="truncate text-[var(--text-subtle)]">
                                    {spec.doctorsOnDuty} doctor{spec.doctorsOnDuty === 1 ? '' : 's'}{' '}
                                    on duty
                                  </span>
                                </div>

                                <div className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-[var(--text-body)]">
                                  {avail > 0 ? (
                                    <span>
                                      {avail} {avail === 1 ? 'bed' : 'beds'}
                                    </span>
                                  ) : (
                                    <span className="text-[var(--text-subtle)]">
                                      0 beds &bull; Waiting: {spec.waiting ?? 1}
                                    </span>
                                  )}
                                  <CaretRight
                                    weight="bold"
                                    className="h-3.5 w-3.5 text-[var(--text-placeholder)]"
                                    aria-hidden="true"
                                  />
                                </div>
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex min-w-0 flex-col gap-2 border-t border-[var(--border-soft)] pt-3">
                      {nearbyLodges.length > 0 && (() => {
                        const primaryLodge = nearbyLodges[0];
                        const fullShelterText = `Nearby Family Shelter (${primaryLodge.name} • ${
                          primaryLodge.pricePerNight === 0
                            ? 'Free'
                            : `₹${primaryLodge.pricePerNight}/night`
                        })`;

                        return (
                          <button
                            type="button"
                            title={fullShelterText}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedHospitalShelter(
                                enrichSingleLodge(primaryLodge, hospital, location)
                              );
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="interactive-card-inner-row w-full max-w-full min-w-0 flex items-center gap-1.5 overflow-hidden text-left cursor-pointer rounded-full border border-[var(--border-shelter-row)] bg-[var(--bg-shelter-row)] px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] transition hover:bg-[var(--bg-shelter-row-hover)] hover:text-[var(--accent-teal-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]"
                          >
                            <House weight="fill" className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
                            <span className="truncate block min-w-0 flex-1">
                              {fullShelterText}
                            </span>
                          </button>
                        );
                      })()}
                      {onSelectHospital && (
                        <div className="flex justify-end">
                          <span className="text-xs font-semibold text-[var(--accent-teal)]">
                            View details &amp; book &rarr;
                          </span>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Family Winter Shelters Preview Card */}
        {onOpenFamilyAssistance && (
          <div className="mt-8">
            <WinterSheltersPreview
              hospitals={hospitals}
              lodges={lodges}
              location={location}
              isLoading={isLoading}
              onOpenFamilyAssistance={onOpenFamilyAssistance}
            />
          </div>
        )}
      </main>

      <LocationPermissionModal
        isOpen={isLocationModalOpen}
        onComplete={(updated) => {
          onUpdateLocation(updated);
          setIsLocationModalOpen(false);
        }}
        onClose={() => setIsLocationModalOpen(false)}
        canDismiss={true}
      />

      <ShelterDetailModal
        shelter={selectedHospitalShelter}
        onClose={() => setSelectedHospitalShelter(null)}
      />
    </div>
  );
}
