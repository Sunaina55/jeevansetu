import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowsClockwise,
  Bed,
  CheckCircle,
  CircleNotch,
  ClipboardText,
  Clock,
  FloppyDisk,
  Hospital as HospitalIcon,
  Hourglass,
  Key,
  Lock,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  SignOut,
  UserCheck,
} from '@phosphor-icons/react';
import type { Hospital, StaffSession, UserLocation } from '../types';
import {
  allocateHospitalBed,
  rejectHospitalBed,
  updateHospitalStaffStatus,
} from '../services/hospitalService';
import { fetchStaffHospitalDetail, StaffApiError } from '../services/staffAuthService';

interface HospitalStaffPortalScreenProps {
  location: UserLocation;
  staffSession: StaffSession;
  onHoldAllocated: (bedId: string) => void;
  onMetricsUpdated: () => void;
  onStaffLogout: () => void;
  onSessionExpired: (message?: string) => void;
  refreshTrigger?: number;
  onBack: () => void;
}

export function HospitalStaffPortalScreen({
  location,
  staffSession,
  onHoldAllocated,
  onMetricsUpdated,
  onStaffLogout,
  onSessionExpired,
  refreshTrigger = 0,
  onBack,
}: HospitalStaffPortalScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hospital, setHospital] = useState<Hospital | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingMetrics, setIsSavingMetrics] = useState(false);
  const [allocatingBedId, setAllocatingBedId] = useState<string | null>(null);
  const [rejectingBedId, setRejectingBedId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Editable live metrics form state
  const [draftAvailable, setDraftAvailable] = useState(0);
  const [draftWaiting, setDraftWaiting] = useState(0);
  const [draftDischargeMins, setDraftDischargeMins] = useState(20);

  const loadAssignedHospital = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetchStaffHospitalDetail();
      setHospital(res.hospital);
      setDraftAvailable(Number(res.hospital.availableBeds ?? 0));
      setDraftWaiting(Number(res.hospital.waitingBeds ?? 0));
      setDraftDischargeMins(Number(res.hospital.nextDischargeMins ?? 20));
    } catch (err) {
      if (err instanceof StaffApiError && err.status === 401) {
        onSessionExpired(err.message);
        return;
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load your assigned hospital desk.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    void loadAssignedHospital();
  }, [loadAssignedHospital, refreshTrigger]);

  // Real-time polling fallback every 5 seconds so new booking requests appear automatically
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void fetchStaffHospitalDetail()
        .then((res) => {
          setHospital(res.hospital);
          setDraftAvailable(Number(res.hospital.availableBeds ?? 0));
          setDraftWaiting(Number(res.hospital.waitingBeds ?? 0));
          setDraftDischargeMins(Number(res.hospital.nextDischargeMins ?? 20));
        })
        .catch(() => {
          // Silently ignore transient polling failures
        });
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, []);

  const handleRejectRequest = async (bedId: string) => {
    if (!hospital || rejectingBedId) return;
    setRejectingBedId(bedId);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await rejectHospitalBed(
        staffSession.hospital.hospitalId,
        bedId,
        'Rejected by hospital reception desk.',
        { lat: location.lat, lng: location.lng }
      );
      setHospital(res.hospital);
      setDraftAvailable(Number(res.hospital.availableBeds ?? 0));
      setDraftWaiting(Number(res.hospital.waitingBeds ?? 0));
      setDraftDischargeMins(Number(res.hospital.nextDischargeMins ?? 20));
      setStatusMessage(`Request rejected — Bed ${bedId} has been released back to available capacity.`);
      onMetricsUpdated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to reject bed request.';
      if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('authentication')) {
        onSessionExpired(msg);
        return;
      }
      setErrorMessage(msg);
    } finally {
      setRejectingBedId(null);
    }
  };

  const handleConfirmArrival = async (bedId: string) => {
    if (!hospital || allocatingBedId) return;
    setAllocatingBedId(bedId);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await allocateHospitalBed(staffSession.hospital.hospitalId, bedId, {
        lat: location.lat,
        lng: location.lng,
      });
      setHospital(res.hospital);
      setDraftAvailable(Number(res.hospital.availableBeds ?? 0));
      setDraftWaiting(Number(res.hospital.waitingBeds ?? 0));
      setDraftDischargeMins(Number(res.hospital.nextDischargeMins ?? 20));
      setStatusMessage(`Arrival confirmed — Bed ${bedId} moved to ALLOCATED.`);
      onHoldAllocated(bedId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to allocate bed.';
      if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('authentication')) {
        onSessionExpired(msg);
        return;
      }
      setErrorMessage(msg);
    } finally {
      setAllocatingBedId(null);
    }
  };

  const handleSaveMetrics = async () => {
    if (!hospital || isSavingMetrics) return;
    setIsSavingMetrics(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await updateHospitalStaffStatus(
        staffSession.hospital.hospitalId,
        {
          availableBeds: draftAvailable,
          waitingBeds: draftWaiting,
          nextDischargeMins: draftDischargeMins,
        },
        { lat: location.lat, lng: location.lng }
      );
      setHospital(res.hospital);
      setStatusMessage(`Updated live capacity metrics for ${staffSession.hospital.hospitalName}.`);
      onMetricsUpdated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save status updates.';
      if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('authentication')) {
        onSessionExpired(msg);
        return;
      }
      setErrorMessage(msg);
    } finally {
      setIsSavingMetrics(false);
    }
  };

  const lockedBeds = useMemo(() => hospital?.lockedBeds || [], [hospital]);
  const allocatedBeds = useMemo(() => hospital?.allocatedBeds || [], [hospital]);

  return (
    <div className="staff-portal-theme bg-jeevan-atmosphere min-h-full">
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-tint)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeft weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAssignedHospital()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer disabled:opacity-60"
            >
              <ArrowsClockwise weight="bold" className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Desk</span>
            </button>

            <button
              type="button"
              onClick={onStaffLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-50 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/50 cursor-pointer"
            >
              <SignOut weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Staff Logout</span>
            </button>
          </div>
        </div>

        {/* Authenticated Staff Portal Hero */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="staff-left-aside rounded-[28px] bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.45)] sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
              <ClipboardText weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
              Authenticated Hospital Reception Desk
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-semibold text-white">
              <ShieldCheck weight="fill" className="h-3.5 w-3.5 text-[#7CE3D3]" aria-hidden="true" />
              Verified Session
            </span>
          </div>

          <h1 className="font-display mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
            {staffSession.hospital.hospitalName}
          </h1>
          <p className="mt-1 text-sm font-medium text-[#B8F2E6]">
            Bed Lock Verification &amp; Live Capacity Desk
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs text-white/90">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 font-mono font-semibold">
              <Key weight="fill" className="h-3.5 w-3.5 text-[#7CE3D3]" aria-hidden="true" />
              {staffSession.hospital.uniqueHospitalId}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 font-medium">
              <UserCheck weight="fill" className="h-3.5 w-3.5 text-[#7CE3D3]" aria-hidden="true" />
              {staffSession.staff.name} ({staffSession.staff.role})
            </span>
            {staffSession.hospital.address && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-white/85">
                <MapPin weight="fill" className="h-3.5 w-3.5 text-[#7CE3D3]" aria-hidden="true" />
                {staffSession.hospital.address}
              </span>
            )}
          </div>
        </motion.section>

        {/* Locked Facility Access Banner */}
        <section className="ocean-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-2.5 text-xs text-[var(--text-body)] sm:text-sm">
            <HospitalIcon weight="fill" className="h-4 w-4 shrink-0 text-[var(--accent-teal)]" aria-hidden="true" />
            <span>
              Managing assigned facility:{' '}
              <strong className="font-bold text-[var(--text-primary)]">
                {staffSession.hospital.hospitalName}
              </strong>
            </span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-active)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-teal-strong)]">
            <Lock weight="fill" className="h-3 w-3" aria-hidden="true" />
            Hospital-Scoped Access
          </span>
        </section>

        {statusMessage && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-2xl border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] px-4 py-3 text-sm font-semibold text-[var(--accent-teal-strong)]"
          >
            <CheckCircle weight="fill" className="h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300"
          >
            {errorMessage}
          </div>
        )}

        {isLoading && !hospital ? (
          <div className="flex items-center justify-center rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-14 shadow-xs">
            <div className="flex items-center gap-3 text-sm font-medium text-[var(--text-muted)]">
              <CircleNotch weight="bold" className="h-5 w-5 animate-spin text-[var(--accent-teal)]" />
              <span>Loading live capacity desk for {staffSession.hospital.hospitalName}…</span>
            </div>
          </div>
        ) : hospital ? (
          <>
            {/* Live Bed Metrics Controls */}
            <section className="ocean-card rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    Adjust Live Capacity Metrics
                  </h2>
                  <p className="text-xs text-[var(--text-subtle)]">
                    Changes update live capacity immediately for incoming ambulances and patients.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isSavingMetrics}
                  onClick={() => void handleSaveMetrics()}
                  className="staff-primary-cta inline-flex min-h-[42px] items-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 cursor-pointer disabled:opacity-60"
                >
                  {isSavingMetrics ? (
                    <CircleNotch weight="bold" className="h-4 w-4 animate-spin" />
                  ) : (
                    <FloppyDisk weight="fill" className="h-4 w-4" />
                  )}
                  <span>Save Live Status</span>
                </button>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {/* Available Beds */}
                <div className="ocean-well rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                    <Bed weight="fill" className="h-4 w-4 text-[var(--accent-teal)]" />
                    Available Beds
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftAvailable((v) => Math.max(0, v - 1))}
                      aria-label="Decrease available beds"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-input)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <Minus weight="bold" className="h-4 w-4" />
                    </button>
                    <span className="font-display text-2xl font-extrabold text-[var(--text-primary)]">
                      {draftAvailable}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftAvailable((v) => v + 1)}
                      aria-label="Increase available beds"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-input)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <Plus weight="bold" className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Waiting Beds */}
                <div className="ocean-well rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                    <Hourglass weight="fill" className="h-4 w-4 text-[var(--text-secondary)]" />
                    Waiting Queue
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftWaiting((v) => Math.max(0, v - 1))}
                      aria-label="Decrease waiting beds"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-input)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <Minus weight="bold" className="h-4 w-4" />
                    </button>
                    <span className="font-display text-2xl font-extrabold text-[var(--text-primary)]">
                      {draftWaiting}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftWaiting((v) => v + 1)}
                      aria-label="Increase waiting beds"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-input)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <Plus weight="bold" className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Next Discharge Mins */}
                <div className="ocean-well rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                    <Clock weight="fill" className="h-4 w-4 text-[var(--accent-teal)]" />
                    Next Discharge (mins)
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftDischargeMins((v) => Math.max(0, v - 5))}
                      aria-label="Decrease discharge minutes"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-input)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <Minus weight="bold" className="h-4 w-4" />
                    </button>
                    <span className="font-display text-2xl font-extrabold text-[var(--text-primary)]">
                      {draftDischargeMins}m
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftDischargeMins((v) => v + 5)}
                      aria-label="Increase discharge minutes"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-input)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
                    >
                      <Plus weight="bold" className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Locked Beds Queue */}
            <section className="ocean-card rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
                  <Lock weight="fill" className="h-5 w-5 text-[var(--accent-teal)]" />
                  Active Locked Beds ({lockedBeds.length})
                </h2>
              </div>

              {lockedBeds.length === 0 ? (
                <p className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] px-4 py-3 text-xs text-[var(--text-subtle)]">
                  No incoming patient holds locked at {staffSession.hospital.hospitalName} right
                  now.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {lockedBeds.map((lock) => (
                    <div
                      key={lock.bedId}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-[#1F8A7E]/35 bg-[var(--bg-surface-tint)] p-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display rounded-full bg-[#0B2545] px-3 py-0.5 text-xs font-extrabold tracking-wider text-white dark:bg-[#2DD4BF] dark:text-[#07111E]">
                            {lock.bedId}
                          </span>
                          <span className="text-xs font-semibold capitalize text-[var(--accent-teal-strong)]">
                            {lock.specialty || lock.bedType || 'Emergency'}
                          </span>
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            {lock.status}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                          Locked at {new Date(lock.lockedAt).toLocaleTimeString()} &bull; Expires{' '}
                          {new Date(lock.expiresAt).toLocaleTimeString()}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={rejectingBedId === lock.bedId || allocatingBedId === lock.bedId}
                          onClick={() => void handleRejectRequest(lock.bedId)}
                          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-red-200 bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/50 cursor-pointer disabled:opacity-60"
                        >
                          {rejectingBedId === lock.bedId && (
                            <CircleNotch weight="bold" className="h-3.5 w-3.5 animate-spin" />
                          )}
                          <span>Reject</span>
                        </button>

                        <button
                          type="button"
                          disabled={allocatingBedId === lock.bedId || rejectingBedId === lock.bedId}
                          onClick={() => void handleConfirmArrival(lock.bedId)}
                          className="staff-primary-cta inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-105 cursor-pointer disabled:opacity-60"
                        >
                          {allocatingBedId === lock.bedId ? (
                            <CircleNotch weight="bold" className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle weight="fill" className="h-4 w-4" />
                          )}
                          <span>Confirm Arrival (Move to Allocated)</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Allocated Beds Log */}
            <section className="ocean-card rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
              <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
                <CheckCircle weight="fill" className="h-5 w-5 text-[var(--text-secondary)]" />
                Allocated Beds ({allocatedBeds.length})
              </h2>

              {allocatedBeds.length === 0 ? (
                <p className="mt-3 text-xs text-[var(--text-subtle)]">
                  Confirmed admissions will appear here once reception verifies arrival.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {allocatedBeds.map((item) => (
                    <div
                      key={`${item.bedId}-${item.allocatedAt}`}
                      className="ocean-well rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-soft)] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-extrabold text-[var(--text-primary)]">
                          {item.bedId}
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {item.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs capitalize text-[var(--text-muted)]">
                        {item.specialty || item.bedType || 'Emergency'} &bull; Admitted{' '}
                        {new Date(item.allocatedAt).toLocaleTimeString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
