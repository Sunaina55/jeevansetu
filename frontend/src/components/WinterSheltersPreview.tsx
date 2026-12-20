import { useState } from 'react';
import { ArrowRight, House, MapPin } from '@phosphor-icons/react';
import type { Hospital, Lodge, UserLocation } from '../types';
import { getSheltersForActiveLocation, type EnrichedLodge } from '../utils/shelterHelpers';
import { ShelterDetailModal } from './ShelterDetailModal';

interface WinterSheltersPreviewProps {
  hospitals: Hospital[];
  lodges: Lodge[];
  location: UserLocation;
  isLoading?: boolean;
  onOpenFamilyAssistance: () => void;
}

export function WinterSheltersPreview({
  hospitals,
  lodges,
  location,
  isLoading = false,
  onOpenFamilyAssistance,
}: WinterSheltersPreviewProps) {
  const [selectedShelter, setSelectedShelter] = useState<EnrichedLodge | null>(null);
  const shelters = getSheltersForActiveLocation(hospitals, lodges, location);
  const topThree = shelters.slice(0, 3);

  return (
    <>
      <section
        aria-label="Family winter shelters preview"
        className="ocean-card rounded-[28px] border border-[var(--border-modal)] bg-[var(--bg-modal)] p-5 shadow-[var(--shadow-card)] sm:p-6"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="ocean-well flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#134074]/10 text-[var(--text-secondary)] dark:text-[#47C2AE]">
              <House weight="fill" className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-garamond-semibold text-[1.45rem] text-[var(--text-primary)] sm:text-[1.6rem]">
                Family Winter Shelters &amp; Lodges
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Free night shelters and affordable stays for patient attendants near{' '}
                <strong className="text-[var(--text-primary)]">{location.label}</strong>.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenFamilyAssistance}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
          >
            <span>Open Family Assistance</span>
            <ArrowRight weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {isLoading ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <div key={item} className="h-24 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
            ))}
          </div>
        ) : topThree.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-subtle)]">
            No shelters found for this area yet. Open Family Assistance to check nearby options.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {topThree.map((shelter) => {
              const isFree = shelter.pricePerNight === 0;
              return (
                <button
                  key={shelter.lodgeId}
                  type="button"
                  onClick={() => setSelectedShelter(shelter)}
                  className="interactive-card flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-3.5 text-left shadow-[var(--card-shadow)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E]"
                >
                  <div className="w-full min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--text-subtle)]">
                        <MapPin weight="fill" className="h-3.5 w-3.5 shrink-0 text-[var(--accent-teal)]" aria-hidden="true" />
                        {shelter.distanceLabel}
                      </span>

                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isFree
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-700/60'
                            : 'ocean-well bg-[#134074]/10 text-[var(--text-secondary)] dark:text-[#7CE0D3]'
                        }`}
                      >
                        {isFree ? 'Free' : `₹${shelter.pricePerNight}/night`}
                      </span>
                    </div>

                    <p
                      title={shelter.name}
                      className="font-garamond-semibold mt-2 truncate text-[1.15rem] text-[var(--text-primary)] sm:text-[1.25rem]"
                    >
                      {shelter.name}
                    </p>

                    <p
                      title={shelter.hospitalName ? `Near ${shelter.hospitalName}` : shelter.resolvedAddress}
                      className="mt-0.5 truncate text-[11px] text-[var(--text-subtle)]"
                    >
                      {shelter.hospitalName ? `Near ${shelter.hospitalName}` : shelter.resolvedAddress}
                    </p>
                  </div>

                  <p className="mt-2.5 text-[11px] font-semibold text-[var(--accent-teal)]">
                    Directions &amp; address &rarr;
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <ShelterDetailModal
        shelter={selectedShelter}
        onClose={() => setSelectedShelter(null)}
      />
    </>
  );
}
