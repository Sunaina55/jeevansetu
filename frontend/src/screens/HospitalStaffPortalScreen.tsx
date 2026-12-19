import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  BedDouble,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Hourglass,
  Loader2,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  Save,
} from 'lucide-react';
import type { ActiveBedHold, Hospital, UserLocation } from '../types';
import {
  allocateHospitalBed,
  fetchHospitalDetail,
  fetchHospitals,
  updateHospitalStaffStatus,
} from '../services/hospitalService';

interface HospitalStaffPortalScreenProps {
  location: UserLocation;
  activeHold: ActiveBedHold | null;
  onHoldAllocated: (bedId: string) => void;
  onMetricsUpdated: () => void;
  refreshTrigger?: number;
  onBack: () => void;
}

export function HospitalStaffPortalScreen({
  location,
  activeHold,
  onHoldAllocated,
  onMetricsUpdated,
  refreshTrigger = 0,
  onBack,
}: HospitalStaffPortalScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>(
    activeHold?.hospitalId || ''
  );
  const [selectedHospital, setSelectedHospital] = useState<Hospital | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingMetrics, setIsSavingMetrics] = useState(false);
  const [allocatingBedId, setAllocatingBedId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Editable live metrics form state
  const [draftAvailable, setDraftAvailable] = useState(0);
  const [draftWaiting, setDraftWaiting] = useState(0);
  const [draftDischargeMins, setDraftDischargeMins] = useState(20);

  const loadHospitalList = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetchHospitals({
        lat: location.lat,
        lng: location.lng,
        city: location.city || location.label,
      });
      setHospitals(res.hospitals);
      const preferredId =
        activeHold?.hospitalId &&
        res.hospitals.some((h) => h.hospitalId === activeHold.hospitalId)
          ? activeHold.hospitalId
          : selectedHospitalId && res.hospitals.some((h) => h.hospitalId === selectedHospitalId)
          ? selectedHospitalId
          : res.hospitals[0]?.hospitalId || '';

      setSelectedHospitalId(preferredId);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load hospitals.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadHospitalList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.lat, location.lng, location.city, location.label, refreshTrigger]);

  useEffect(() => {
    if (!selectedHospitalId) {
      setSelectedHospital(null);
      return;
    }

    let cancelled = false;
    async function loadSelectedDetail() {
      try {
        const res = await fetchHospitalDetail(selectedHospitalId, {
          lat: location.lat,
          lng: location.lng,
        });
        if (cancelled) return;
        setSelectedHospital(res.hospital);
        setDraftAvailable(Number(res.hospital.availableBeds ?? 0));
        setDraftWaiting(Number(res.hospital.waitingBeds ?? 0));
        setDraftDischargeMins(Number(res.hospital.nextDischargeMins ?? 20));
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to load selected hospital detail.'
          );
        }
      }
    }

    void loadSelectedDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedHospitalId, location.lat, location.lng, refreshTrigger]);

  const handleConfirmArrival = async (bedId: string) => {
    if (!selectedHospital || allocatingBedId) return;
    setAllocatingBedId(bedId);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await allocateHospitalBed(selectedHospital.hospitalId, bedId, {
        lat: location.lat,
        lng: location.lng,
      });
      setSelectedHospital(res.hospital);
      setStatusMessage(`Arrival confirmed — Bed ${bedId} moved to ALLOCATED.`);
      onHoldAllocated(bedId);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to allocate bed.');
    } finally {
      setAllocatingBedId(null);
    }
  };

  const handleSaveMetrics = async () => {
    if (!selectedHospital || isSavingMetrics) return;
    setIsSavingMetrics(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await updateHospitalStaffStatus(
        selectedHospital.hospitalId,
        {
          availableBeds: draftAvailable,
          waitingBeds: draftWaiting,
          nextDischargeMins: draftDischargeMins,
        },
        { lat: location.lat, lng: location.lng }
      );
      setSelectedHospital(res.hospital);
      setStatusMessage(`Updated live capacity metrics for ${res.hospital.name}.`);
      onMetricsUpdated();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save status updates.');
    } finally {
      setIsSavingMetrics(false);
    }
  };

  const lockedBeds = useMemo(() => selectedHospital?.lockedBeds || [], [selectedHospital]);
  const allocatedBeds = useMemo(() => selectedHospital?.allocatedBeds || [], [selectedHospital]);

  return (
    <div className="bg-jeevan-atmosphere min-h-full">
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0B2545]/12 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#134074] transition hover:border-[#1F8A7E]/40 hover:bg-[#F4FAF9] hover:text-[#0B2545] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => void loadHospitalList()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0B2545]/12 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#134074] hover:bg-[#F4F8FB] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Desk</span>
          </button>
        </div>

        {/* Staff Portal Hero */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="rounded-[28px] bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.45)] sm:p-8"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Hospital Reception &amp; Judge Portal
          </span>
          <h1 className="font-display mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
            Bed Lock Verification &amp; Live Capacity Desk
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/80">
            Verify incoming patient Bed IDs, confirm arrival to move holds into allocated wards, and
            update real-time bed counts or discharge ETAs.
          </p>
        </motion.section>

        {/* Hospital Selector */}
        <section className="rounded-[28px] border border-[#DCE7F2] bg-white p-5 shadow-[0_8px_28px_-12px_rgba(11,37,69,0.12)]">
          <label
            htmlFor="staff-hospital-select"
            className="block text-xs font-bold uppercase tracking-wider text-[#486581]"
          >
            Select Hospital Facility ({location.label})
          </label>
          <select
            id="staff-hospital-select"
            value={selectedHospitalId}
            onChange={(e) => {
              setSelectedHospitalId(e.target.value);
              setStatusMessage(null);
              setErrorMessage(null);
            }}
            className="mt-2 w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-4 py-2.5 text-sm font-semibold text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
          >
            {hospitals.map((h) => (
              <option key={h.hospitalId} value={h.hospitalId}>
                {h.name} ({h.lockedBeds?.length ?? 0} locked • {h.availableBeds ?? 0} available)
              </option>
            ))}
          </select>
        </section>

        {statusMessage && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-2xl border border-[#1F8A7E]/30 bg-[#F4FAF9] px-4 py-3 text-sm font-semibold text-[#0F766E]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {selectedHospital && (
          <>
            {/* Live Bed Metrics Controls */}
            <section className="rounded-[28px] border border-[#DCE7F2] bg-white p-5 shadow-[0_8px_28px_-12px_rgba(11,37,69,0.12)] sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#0B2545]">
                    Adjust Live Capacity Metrics
                  </h2>
                  <p className="text-xs text-[#627D98]">
                    Changes update DynamoDB / store immediately for incoming ambulances.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isSavingMetrics}
                  onClick={() => void handleSaveMetrics()}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 cursor-pointer disabled:opacity-60"
                >
                  {isSavingMetrics ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>Save Live Status</span>
                </button>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {/* Available Beds */}
                <div className="rounded-2xl border border-[#DCE7F2] bg-[#F8FBFE] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#486581]">
                    <BedDouble className="h-4 w-4 text-[#1F8A7E]" />
                    Available Beds
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftAvailable((v) => Math.max(0, v - 1))}
                      aria-label="Decrease available beds"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#BCCCDC] bg-white text-[#0B2545] hover:bg-[#EEF4FA] cursor-pointer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="font-display text-2xl font-extrabold text-[#0B2545]">
                      {draftAvailable}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftAvailable((v) => v + 1)}
                      aria-label="Increase available beds"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#BCCCDC] bg-white text-[#0B2545] hover:bg-[#EEF4FA] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Waiting Beds */}
                <div className="rounded-2xl border border-[#DCE7F2] bg-[#F8FBFE] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#486581]">
                    <Hourglass className="h-4 w-4 text-[#134074]" />
                    Waiting Queue
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftWaiting((v) => Math.max(0, v - 1))}
                      aria-label="Decrease waiting beds"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#BCCCDC] bg-white text-[#0B2545] hover:bg-[#EEF4FA] cursor-pointer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="font-display text-2xl font-extrabold text-[#0B2545]">
                      {draftWaiting}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftWaiting((v) => v + 1)}
                      aria-label="Increase waiting beds"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#BCCCDC] bg-white text-[#0B2545] hover:bg-[#EEF4FA] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Next Discharge Mins */}
                <div className="rounded-2xl border border-[#DCE7F2] bg-[#F8FBFE] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#486581]">
                    <Clock className="h-4 w-4 text-[#1F8A7E]" />
                    Next Discharge (mins)
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftDischargeMins((v) => Math.max(0, v - 5))}
                      aria-label="Decrease discharge minutes"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#BCCCDC] bg-white text-[#0B2545] hover:bg-[#EEF4FA] cursor-pointer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="font-display text-2xl font-extrabold text-[#0B2545]">
                      {draftDischargeMins}m
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftDischargeMins((v) => v + 5)}
                      aria-label="Increase discharge minutes"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#BCCCDC] bg-white text-[#0B2545] hover:bg-[#EEF4FA] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Locked Beds Queue */}
            <section className="rounded-[28px] border border-[#DCE7F2] bg-white p-5 shadow-[0_8px_28px_-12px_rgba(11,37,69,0.12)] sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[#0B2545]">
                  <Lock className="h-5 w-5 text-[#1F8A7E]" />
                  Active Locked Beds ({lockedBeds.length})
                </h2>
              </div>

              {lockedBeds.length === 0 ? (
                <p className="mt-3 rounded-2xl border border-[#DCE7F2] bg-[#F8FBFE] px-4 py-3 text-xs text-[#627D98]">
                  No incoming patient holds locked at this hospital right now. Book a bed from any
                  hospital detail page to test arrival confirmation here.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {lockedBeds.map((lock) => (
                    <div
                      key={lock.bedId}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-[#1F8A7E]/30 bg-[#F4FAF9] p-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display rounded-full bg-[#0B2545] px-3 py-0.5 text-xs font-extrabold tracking-wider text-white">
                            {lock.bedId}
                          </span>
                          <span className="text-xs font-semibold capitalize text-[#0F766E]">
                            {lock.specialty || lock.bedType || 'Emergency'}
                          </span>
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            {lock.status}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-[#486581]">
                          Locked at {new Date(lock.lockedAt).toLocaleTimeString()} &bull; Expires{' '}
                          {new Date(lock.expiresAt).toLocaleTimeString()}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={allocatingBedId === lock.bedId}
                        onClick={() => void handleConfirmArrival(lock.bedId)}
                        className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 cursor-pointer disabled:opacity-60"
                      >
                        {allocatingBedId === lock.bedId ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        <span>Confirm Arrival (Move to Allocated)</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Allocated Beds Log */}
            <section className="rounded-[28px] border border-[#DCE7F2] bg-white p-5 shadow-[0_8px_28px_-12px_rgba(11,37,69,0.12)] sm:p-6">
              <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[#0B2545]">
                <CheckCircle2 className="h-5 w-5 text-[#134074]" />
                Allocated Beds ({allocatedBeds.length})
              </h2>

              {allocatedBeds.length === 0 ? (
                <p className="mt-3 text-xs text-[#627D98]">
                  Confirmed admissions will appear here once reception verifies arrival.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {allocatedBeds.map((item) => (
                    <div
                      key={`${item.bedId}-${item.allocatedAt}`}
                      className="rounded-2xl border border-[#DCE7F2] bg-[#F8FBFE] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-extrabold text-[#0B2545]">
                          {item.bedId}
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          {item.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs capitalize text-[#486581]">
                        {item.specialty || item.bedType || 'Emergency'} &bull; Admitted{' '}
                        {new Date(item.allocatedAt).toLocaleTimeString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
