import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  DownloadSimple,
  Eye,
  EyeSlash,
  FileText,
  Hospital as HospitalIcon,
  Key,
  Lock,
  MapPin,
  ShieldCheck,
  SignOut,
  UserCheck,
  WarningCircle,
  X,
  XCircle,
} from '@phosphor-icons/react';
import type {
  AdminSession,
  ApplicationCounts,
  ApplicationStatus,
  HospitalApplication,
  UploadedDocument,
} from '../types';
import {
  AdminApiError,
  approveApplication,
  fetchAdminApplications,
  fetchAdminSession,
  loginAdmin,
  logoutAdmin,
  rejectApplication,
} from '../services/adminService';
import { JeevanSetuLogo } from '../components/JeevanSetuLogo';
import { ThemeToggleButton } from '../components/ThemeToggleButton';

interface AdminPortalScreenProps {
  onBackToStaffLogin: () => void;
}

const STATUS_TABS: Array<{ key: ApplicationStatus | 'ALL'; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
];

function statusBadgeClasses(status: ApplicationStatus): string {
  switch (status) {
    case 'APPROVED':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200';
    case 'REJECTED':
      return 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-200';
    default:
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200';
  }
}

export function AdminPortalScreen({ onBackToStaffLogin }: AdminPortalScreenProps) {
  const prefersReducedMotion = useReducedMotion();

  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);

  // Admin Login Form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Applications State
  const [activeFilter, setActiveFilter] = useState<ApplicationStatus | 'ALL'>('PENDING');
  const [applications, setApplications] = useState<HospitalApplication[]>([]);
  const [counts, setCounts] = useState<ApplicationCounts>({
    ALL: 0,
    PENDING: 0,
    APPROVED: 0,
    REJECTED: 0,
  });
  const [isLoadingApps, setIsLoadingApps] = useState(false);
  const [selectedApp, setSelectedApp] = useState<HospitalApplication | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isApproving, setIsApproving] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);

  const loadApplications = useCallback(
    async (filter: ApplicationStatus | 'ALL') => {
      setIsLoadingApps(true);
      setActionError(null);
      try {
        const res = await fetchAdminApplications(filter);
        setApplications(res.applications);
        setCounts(res.counts);
      } catch (err) {
        if (err instanceof AdminApiError && (err.status === 401 || err.status === 403)) {
          setAdminSession(null);
          setLoginError(err.message);
          return;
        }
        setActionError(
          err instanceof Error ? err.message : 'Unable to load hospital applications.'
        );
      } finally {
        setIsLoadingApps(false);
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    fetchAdminSession()
      .then((session) => {
        if (cancelled) return;
        setAdminSession(session);
        if (session) {
          void loadApplications('PENDING');
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadApplications]);

  const handleFilterChange = (nextFilter: ApplicationStatus | 'ALL') => {
    setActiveFilter(nextFilter);
    setActionMessage(null);
    setActionError(null);
    void loadApplications(nextFilter);
  };

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (isLoggingIn) return;
    setLoginError(null);
    setIsLoggingIn(true);
    try {
      const session = await loginAdmin(email.trim(), password);
      setPassword('');
      setAdminSession(session);
      setActiveFilter('PENDING');
      void loadApplications('PENDING');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Invalid administrator credentials.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutAdmin();
    } finally {
      setAdminSession(null);
      setSelectedApp(null);
      setActionMessage(null);
      setActionError(null);
    }
  };

  const handleApprove = async (applicationId: string) => {
    if (isApproving) return;
    setIsApproving(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await approveApplication(applicationId);
      setSelectedApp(res.application);
      setShowRejectBox(false);
      setActionMessage(
        `Approved ${res.application.hospitalName}! Issued Unique Hospital ID: ${res.uniqueHospitalId} and activated ${res.activatedStaff.email}.`
      );
      await loadApplications(activeFilter);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setIsApproving(false);
    }
  };

  const handleReject = async (applicationId: string) => {
    if (isRejecting) return;
    if (rejectionReason.trim().length < 5) {
      setActionError('Please enter a rejection reason (at least 5 characters).');
      return;
    }
    setIsRejecting(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await rejectApplication(applicationId, rejectionReason.trim());
      setSelectedApp(res.application);
      setShowRejectBox(false);
      setRejectionReason('');
      setActionMessage(`Rejected application ${applicationId}.`);
      await loadApplications(activeFilter);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setIsRejecting(false);
    }
  };

  const renderDocRow = (label: string, doc: UploadedDocument | null) => {
    if (!doc) {
      return (
        <div className="flex items-center justify-between rounded-xl border border-dashed border-[var(--border-soft)] px-3.5 py-2.5 text-xs text-[var(--text-placeholder)]">
          <span>{label}</span>
          <span>Not provided</span>
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-input-soft)] px-3.5 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <FileText weight="fill" className="h-4 w-4 shrink-0 text-[var(--accent-teal)]" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-[var(--text-primary)]">{label}</p>
            <p className="truncate text-[11px] text-[var(--text-subtle)]">{doc.fileName}</p>
          </div>
        </div>
        {doc.dataUrl ? (
          <a
            href={doc.dataUrl}
            download={doc.fileName}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface)] px-3 py-1 font-semibold text-[var(--accent-teal-strong)] hover:bg-[var(--bg-surface-active)]"
          >
            <DownloadSimple weight="bold" className="h-3.5 w-3.5" />
            <span>View / Download</span>
          </a>
        ) : (
          <span className="rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
            Metadata Saved
          </span>
        )}
      </div>
    );
  };

  if (isCheckingSession) {
    return (
      <div className="bg-jeevan-atmosphere flex min-h-full items-center justify-center py-24">
        <CircleNotch weight="bold" className="h-7 w-7 animate-spin text-[var(--accent-teal)]" />
      </div>
    );
  }

  if (!adminSession) {
    return (
      <div className="bg-jeevan-atmosphere min-h-full">
        <main className="mx-auto max-w-md space-y-6 px-4 py-10 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBackToStaffLogin}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-tint)] cursor-pointer"
            >
              <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
              <span>Back to Staff Login</span>
            </button>
            <ThemeToggleButton />
          </div>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-[28px] border border-[var(--border-soft)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-card)]"
          >
            <div className="flex items-center justify-between gap-2">
              <JeevanSetuLogo size="sm" />
              <span className="inline-flex items-center gap-1 rounded-full bg-[#0B2545] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white dark:bg-[#1F8A7E]">
                <Lock weight="fill" className="h-3 w-3" />
                Admin
              </span>
            </div>

            <h1 className="font-display mt-5 text-2xl font-bold text-[var(--text-primary)]">
              JeevanSetu Admin Portal
            </h1>
            <p className="mt-1 text-xs text-[var(--text-subtle)]">
              Review hospital onboarding applications, verify documents, and issue Unique Hospital
              IDs.
            </p>

            {loginError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200"
              >
                <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleAdminLogin(e)} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                  Administrator Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@jeevansetu.org"
                  className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter administrator password"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] py-3 pl-4 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-active)] cursor-pointer"
                  >
                    {showPassword ? <EyeSlash weight="fill" className="h-4 w-4" /> : <Eye weight="fill" className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-60"
              >
                {isLoggingIn ? (
                  <CircleNotch weight="bold" className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck weight="fill" className="h-4 w-4" />
                )}
                <span>Sign In to Admin Portal</span>
              </button>
            </form>
          </motion.div>
        </main>
      </div>
    );
  }

  return (
    <div className="bg-jeevan-atmosphere min-h-full">
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToStaffLogin}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-tint)] cursor-pointer"
          >
            <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
            <span>Staff Login</span>
          </button>

          <div className="flex items-center gap-2">
            <ThemeToggleButton />
            <button
              type="button"
              onClick={() => void loadApplications(activeFilter)}
              disabled={isLoadingApps}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-soft)] cursor-pointer"
            >
              <ArrowsClockwise weight="bold" className={`h-3.5 w-3.5 ${isLoadingApps ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/50 cursor-pointer"
            >
              <SignOut weight="fill" className="h-3.5 w-3.5" />
              <span>Admin Logout</span>
            </button>
          </div>
        </div>

        {/* Hero Header */}
        <section className="rounded-[28px] bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.45)] sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
            <ShieldCheck weight="fill" className="h-3.5 w-3.5" />
            {adminSession.admin.name} ({adminSession.admin.email})
          </span>
          <h1 className="font-display mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
            Hospital Registration Approvals
          </h1>
          <p className="mt-1 text-sm text-white/80">
            Verify submitted hospital licenses and documents. Approving an application atomically
            issues a Unique Hospital ID and activates the hospital&apos;s initial administrator
            account.
          </p>
        </section>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_TABS.map((tab) => {
            const isActive = activeFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleFilterChange(tab.key)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                  isActive
                    ? 'bg-[#0B2545] text-white shadow-sm dark:bg-[#1F8A7E]'
                    : 'border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-body)] hover:bg-[var(--bg-surface-soft)]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-[var(--bg-surface-muted)] text-[var(--text-body)]'
                  }`}
                >
                  {counts[tab.key]}
                </span>
              </button>
            );
          })}
        </div>

        {actionMessage && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-2xl border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] px-4 py-3 text-sm font-semibold text-[var(--accent-teal-strong)]"
          >
            <CheckCircle weight="fill" className="h-4 w-4 shrink-0" />
            <span>{actionMessage}</span>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200"
          >
            <WarningCircle weight="fill" className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Applications List */}
        {isLoadingApps ? (
          <div className="flex items-center justify-center rounded-[28px] border border-[var(--border-soft)] bg-[var(--bg-surface)] py-14">
            <CircleNotch weight="bold" className="h-6 w-6 animate-spin text-[var(--accent-teal)]" />
          </div>
        ) : applications.length === 0 ? (
          <div className="rounded-[28px] border border-[var(--border-soft)] bg-[var(--bg-surface)] p-10 text-center">
            <HospitalIcon weight="fill" className="mx-auto h-9 w-9 text-[var(--text-placeholder)]" />
            <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
              No {activeFilter === 'ALL' ? '' : activeFilter.toLowerCase()} applications found
            </p>
            <p className="mt-1 text-xs text-[var(--text-subtle)]">
              New hospital registration requests submitted via &ldquo;Register Your Hospital&rdquo;
              will appear here.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {applications.map((app) => (
              <div
                key={app.applicationId}
                className="flex flex-col justify-between rounded-[24px] border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--text-muted)]">
                      {app.applicationId}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClasses(
                        app.status
                      )}`}
                    >
                      {app.status}
                    </span>
                  </div>

                  <h3 className="font-display mt-2 text-lg font-bold text-[var(--text-primary)]">
                    {app.hospitalName}
                  </h3>
                  <p className="text-xs font-medium text-[var(--accent-teal-strong)]">{app.hospitalType}</p>

                  <div className="mt-3 space-y-1 text-xs text-[var(--text-muted)]">
                    <p className="flex items-center gap-1.5">
                      <MapPin weight="fill" className="h-3.5 w-3.5 text-[var(--text-subtle)]" />
                      <span>
                        {app.district}, {app.state} - {app.pinCode}
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5 font-mono">
                      <Key weight="fill" className="h-3.5 w-3.5 text-[var(--text-subtle)]" />
                      <span>License: {app.registrationNumber}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <UserCheck weight="fill" className="h-3.5 w-3.5 text-[var(--text-subtle)]" />
                      <span>Admin: {app.initialStaffEmail}</span>
                    </p>
                  </div>

                  {app.approvedUniqueHospitalId && (
                    <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-active)] px-3 py-1 font-mono text-xs font-bold text-[var(--accent-teal-strong)]">
                      <CheckCircle weight="fill" className="h-3.5 w-3.5" />
                      <span>Issued ID: {app.approvedUniqueHospitalId}</span>
                    </div>
                  )}

                  {app.status === 'REJECTED' && app.rejectionReason && (
                    <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-200">
                      <strong>Reason:</strong> {app.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-row-subtle)] pt-3">
                  <span className="text-[11px] text-[var(--text-placeholder)]">
                    {new Date(app.createdAt).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedApp(app);
                      setShowRejectBox(false);
                      setRejectionReason('');
                      setActionError(null);
                    }}
                    className="rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-teal-strong)] hover:bg-[var(--bg-surface-active)] cursor-pointer"
                  >
                    Review Application
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Review Modal */}
      <AnimatePresence>
        {selectedApp && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedApp(null)}
              className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-xs"
            />
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
              className="relative z-10 max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-[28px] border border-[var(--border-modal)] bg-[var(--bg-modal)] p-6 shadow-[var(--shadow-modal)] sm:p-7"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--text-muted)]">
                      {selectedApp.applicationId}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClasses(
                        selectedApp.status
                      )}`}
                    >
                      {selectedApp.status}
                    </span>
                  </div>
                  <h2 className="font-display mt-1 text-xl font-bold text-[var(--text-primary)]">
                    {selectedApp.hospitalName}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedApp(null)}
                  className="rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-soft)] cursor-pointer"
                  aria-label="Close review modal"
                >
                  <X weight="bold" className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-5 grid gap-4 text-xs text-[var(--text-body)] sm:grid-cols-2">
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-input-soft)] p-4 space-y-1.5">
                  <p className="font-bold uppercase tracking-wider text-[var(--text-primary)]">Facility Info</p>
                  <p>
                    <strong>Type:</strong> {selectedApp.hospitalType}
                  </p>
                  <p>
                    <strong>License #:</strong>{' '}
                    <span className="font-mono">{selectedApp.registrationNumber}</span>
                  </p>
                  <p>
                    <strong>Address:</strong> {selectedApp.address}, {selectedApp.district},{' '}
                    {selectedApp.state} - {selectedApp.pinCode}
                  </p>
                  {selectedApp.coordinates && (
                    <p>
                      <strong>GPS:</strong> {selectedApp.coordinates.lat},{' '}
                      {selectedApp.coordinates.lng}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-input-soft)] p-4 space-y-1.5">
                  <p className="font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    Representative &amp; Admin
                  </p>
                  <p>
                    <strong>Contact:</strong> {selectedApp.contactPerson} ({selectedApp.designation})
                  </p>
                  <p>
                    <strong>Official Email:</strong> {selectedApp.officialEmail}
                  </p>
                  <p>
                    <strong>Phone:</strong> {selectedApp.contactNumber}
                  </p>
                  <p>
                    <strong>Initial Admin:</strong> {selectedApp.initialStaffName} (
                    {selectedApp.initialStaffEmail})
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  Verification Documents
                </p>
                {renderDocRow(
                  'Hospital Registration Certificate',
                  selectedApp.documents.registrationCertificate
                )}
                {renderDocRow(
                  'Government Authorization',
                  selectedApp.documents.governmentAuthorization
                )}
                {selectedApp.documents.otherDocuments.map((doc, idx) =>
                  renderDocRow(`Additional Document ${idx + 1}`, doc)
                )}
              </div>

              {selectedApp.approvedUniqueHospitalId && (
                <div className="mt-5 rounded-2xl border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] p-4 text-xs text-[var(--accent-teal-strong)]">
                  <strong>Approved!</strong> Unique Hospital ID:{' '}
                  <span className="font-mono font-bold">
                    {selectedApp.approvedUniqueHospitalId}
                  </span>{' '}
                  (Reviewed by {selectedApp.reviewedBy})
                </div>
              )}

              {selectedApp.status === 'PENDING' && (
                <div className="mt-6 space-y-4 border-t border-[var(--border-row-subtle)] pt-5">
                  {showRejectBox && (
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-red-700 dark:text-red-300">
                        Rejection Reason (required)
                      </label>
                      <textarea
                        rows={2}
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="Explain what documentation or detail could not be verified..."
                        className="w-full rounded-2xl border border-red-200 bg-red-50/40 px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-red-400 focus:outline-none dark:border-red-800/70 dark:bg-red-950/30"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2.5">
                    {!showRejectBox ? (
                      <button
                        type="button"
                        onClick={() => setShowRejectBox(true)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-[var(--bg-surface)] px-5 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800/70 dark:text-red-300 dark:hover:bg-red-950/50 cursor-pointer"
                      >
                        <XCircle weight="fill" className="h-4 w-4" />
                        <span>Reject Application</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isRejecting}
                        onClick={() => void handleReject(selectedApp.applicationId)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer disabled:opacity-60"
                      >
                        {isRejecting && <CircleNotch weight="bold" className="h-3.5 w-3.5 animate-spin" />}
                        <span>Confirm Rejection</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isApproving}
                      onClick={() => void handleApprove(selectedApp.applicationId)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-60"
                    >
                      {isApproving ? (
                        <CircleNotch weight="bold" className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle weight="fill" className="h-4 w-4" />
                      )}
                      <span>Approve &amp; Generate Hospital ID</span>
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
