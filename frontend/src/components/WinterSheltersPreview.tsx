import { useState } from 'react';
import { ArrowRight, Home, MapPin } from 'lucide-react';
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
        className="rounded-[28px] border border-[#CFE3EE] bg-[#F5F9FC] p-5 shadow-[0_8px_28px_-12px_rgba(11,37,69,0.12)] sm:p-6"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#134074]/10 text-[#134074]">
              <Home className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#0B2545] sm:text-lg">
                Family Winter Shelters &amp; Lodges
              </h2>
              <p className="mt-0.5 text-xs text-[#486581]">
                Free night shelters and affordable stays for patient attendants near{' '}
                <strong className="text-[#0B2545]">{location.label}</strong>.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenFamilyAssistance}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
          >
            <span>Open Family Assistance</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {isLoading ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <div key={item} className="h-24 animate-pulse rounded-2xl bg-white/80" />
            ))}
          </div>
        ) : topThree.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-[#DCE7F2] bg-white px-4 py-3 text-xs text-[#627D98]">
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
                  className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-[#DCE7F2] bg-white p-3.5 text-left shadow-2xs transition-all hover:border-[#1F8A7E] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
                >
                  <div className="w-full min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#627D98]">
                        <MapPin className="h-3 w-3 shrink-0 text-[#1F8A7E]" aria-hidden="true" />
                        {shelter.distanceLabel}
                      </span>

                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isFree
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : 'bg-[#134074]/10 text-[#134074]'
                        }`}
                      >
                        {isFree ? 'Free' : `₹${shelter.pricePerNight}/night`}
                      </span>
                    </div>

                    <p
                      title={shelter.name}
                      className="mt-2 truncate text-sm font-bold text-[#0B2545]"
                    >
                      {shelter.name}
                    </p>

                    <p
                      title={shelter.hospitalName ? `Near ${shelter.hospitalName}` : shelter.resolvedAddress}
                      className="mt-0.5 truncate text-[11px] text-[#627D98]"
                    >
                      {shelter.hospitalName ? `Near ${shelter.hospitalName}` : shelter.resolvedAddress}
                    </p>
                  </div>

                  <p className="mt-2.5 text-[11px] font-semibold text-[#1F8A7E]">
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
