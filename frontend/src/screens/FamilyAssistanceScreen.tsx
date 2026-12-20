import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  Hospital as HospitalIcon,
  House,
  MapPin,
  NavigationArrow,
  Phone,
  ShieldCheck,
  SignOut,
} from '@phosphor-icons/react';
import type { AuthUser, Hospital, Lodge, UserLocation } from '../types';
import { fetchHospitals } from '../services/hospitalService';
import { getSheltersForActiveLocation, type EnrichedLodge } from '../utils/shelterHelpers';
import { JeevanSetuLogo } from '../components/JeevanSetuLogo';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { ShelterDetailModal } from '../components/ShelterDetailModal';

interface FamilyAssistanceScreenProps {
  user: AuthUser;
  location: UserLocation;
  onBack: () => void;
  onSignOut: () => void;
}

type ShelterFilter = 'all' | 'free' | 'paid';

export function FamilyAssistanceScreen({
  user,
  location,
  onBack,
  onSignOut,
}: FamilyAssistanceScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [lodges, setLodges] = useState<Lodge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<ShelterFilter>('all');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [selectedShelter, setSelectedShelter] = useState<EnrichedLodge | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const res = await fetchHospitals({
          lat: location.lat,
          lng: location.lng,
          city: location.city || location.label,
        });
        if (!cancelled) {
          setHospitals(res.hospitals);
          setLodges(res.lodges);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to load nearby shelters and lodges.'
          );
        }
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
  }, [location.lat, location.lng, location.city, location.label, location.updatedAt]);

  const allShelters = useMemo(
    () => getSheltersForActiveLocation(hospitals, lodges, location),
    [hospitals, lodges, location]
  );

  const filteredShelters = useMemo(() => {
    if (filter === 'free') {
      return allShelters.filter((s) => s.pricePerNight === 0);
    }
    if (filter === 'paid') {
      return allShelters.filter((s) => s.pricePerNight > 0);
    }
    return allShelters;
  }, [allShelters, filter]);

  const freeCount = useMemo(
    () => allShelters.filter((s) => s.pricePerNight === 0).length,
    [allShelters]
  );

  const initials = (user.name || user.email || 'J')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div className="bg-jeevan-atmosphere min-h-dvh">
      <header className="relative z-20 border-b border-[var(--border-header)] bg-[var(--bg-chrome-translucent)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-tint)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
            >
              <ArrowLeft weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>
            <JeevanSetuLogo size="sm" />
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-1.5 rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] sm:inline-flex">
              <MapPin weight="fill" className="h-3.5 w-3.5 text-[var(--accent-teal)]" aria-hidden="true" />
              <span className="max-w-[200px] truncate">{location.label}</span>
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

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Hero Banner */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="rounded-[28px] bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.45)] sm:p-8"
        >
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
                <ShieldCheck weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                Family Assistance &amp; Winter Relief
              </span>
              <h1 className="font-garamond mt-3 text-[2rem] text-white sm:text-[2.35rem] lg:text-[2.5rem]">
                Winter Night Shelters &amp; Affordable Lodges
              </h1>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-white/80">
                Safe resting places for patient families and attendants near hospitals in{' '}
                <strong className="font-semibold text-white">{location.label}</strong>.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:flex sm:items-center">
              <div className="rounded-2xl bg-white/10 px-4 py-3 backdrop-blur-xs">
                <p className="text-[11px] font-medium uppercase tracking-wider text-white/70">
                  Total Options
                </p>
                <p className="font-garamond-num mt-1 text-[2rem] text-white sm:text-[2.2rem]">
                  {allShelters.length}
                </p>
              </div>
              <div className="rounded-2xl bg-white/10 px-4 py-3 backdrop-blur-xs">
                <p className="text-[11px] font-medium uppercase tracking-wider text-white/70">
                  Free Shelters
                </p>
                <p className="font-garamond-num mt-1 text-[2rem] text-white sm:text-[2.2rem]">
                  {freeCount}
                </p>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Filter Pills */}
        <section className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Shelter type filter">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'free', label: 'Free Shelters' },
              { id: 'paid', label: 'Low-Cost Lodges' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] ${
                  active
                    ? 'bg-[#0B2545] text-white shadow-sm dark:bg-[#1F8A7E] dark:text-[#07111E]'
                    : 'ocean-card border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-body)] hover:border-[#1F8A7E]/50 hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </section>

        {/* Shelters List */}
        <section>
          {errorMessage ? (
            <div className="rounded-2xl border border-red-200 bg-[var(--bg-surface)] p-6 text-center text-sm text-red-700 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300">
              {errorMessage}
            </div>
          ) : isLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              {[1, 2, 3, 4].map((skeleton) => (
                <div
                  key={skeleton}
                  className="h-44 animate-pulse rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
                />
              ))}
            </div>
          ) : filteredShelters.length === 0 ? (
            <div className="ocean-card rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
              <House weight="fill" className="mx-auto h-9 w-9 text-[var(--text-placeholder)]" />
              <p className="mt-2 font-semibold text-[var(--text-primary)]">
                No shelters matched this filter in {location.label}.
              </p>
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="mt-3 text-xs font-semibold text-[var(--accent-teal)] hover:underline cursor-pointer"
              >
                Show all shelters &amp; lodges
              </button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredShelters.map((shelter) => {
                const isFree = shelter.pricePerNight === 0;

                return (
                  <article
                    key={shelter.lodgeId}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedShelter(shelter)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedShelter(shelter);
                      }
                    }}
                    className="interactive-card flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-[var(--card-border)] bg-[var(--card-bg)] p-5 shadow-[var(--card-shadow)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="ocean-well inline-flex items-center rounded-full bg-[#134074]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] dark:text-[#7CE0D3]">
                          {shelter.type}
                        </span>
                        <span
                          className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                            isFree
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-700/60'
                              : 'ocean-well bg-[var(--bg-surface-tint)] text-[var(--accent-teal-strong)] ring-1 ring-[#1F8A7E]/30 dark:ring-0'
                          }`}
                        >
                          {isFree ? 'Free' : `₹${shelter.pricePerNight}/night`}
                        </span>
                      </div>

                      <h2
                        title={shelter.name}
                        className="font-garamond-semibold mt-3 truncate text-[1.35rem] text-[var(--text-primary)] sm:text-[1.45rem]"
                      >
                        {shelter.name}
                      </h2>

                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-subtle)]">
                        {shelter.resolvedAddress}
                      </p>

                      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                        <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--accent-teal)]">
                          <MapPin weight="fill" className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {shelter.distanceLabel} away
                        </span>
                        {shelter.hospitalName && (
                          <span
                            title={`Near ${shelter.hospitalName}`}
                            className="inline-flex min-w-0 max-w-full items-center gap-1"
                          >
                            <HospitalIcon weight="fill" className="h-3.5 w-3.5 shrink-0 text-[var(--text-placeholder)]" aria-hidden="true" />
                            <span className="truncate">Near {shelter.hospitalName}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-[var(--border-soft)] pt-4">
                      <a
                        href={`tel:${shelter.phone}`}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1F8A7E]/15 px-4 py-2 text-xs font-semibold text-[var(--accent-teal-strong)] transition hover:bg-[#1F8A7E]/25"
                      >
                        <Phone weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Call</span>
                      </a>

                      <a
                        href={shelter.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:brightness-105"
                      >
                        <NavigationArrow weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Navigate</span>
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <ShelterDetailModal
        shelter={selectedShelter}
        onClose={() => setSelectedShelter(null)}
      />
    </div>
  );
}
