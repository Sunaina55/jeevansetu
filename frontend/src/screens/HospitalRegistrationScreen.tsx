import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  CircleNotch,
  CloudArrowUp,
  Copy,
  Crosshair,
  Eye,
  EyeSlash,
  FileText,
  Hospital as HospitalIcon,
  MapPin,
  ShieldCheck,
  Trash,
  UserCheck,
  UserGear,
  WarningCircle,
} from '@phosphor-icons/react';
import type { UploadedDocument } from '../types';
import {
  fetchRegistrationMeta,
  submitHospitalRegistration,
} from '../services/registrationService';
import { JeevanSetuLogo } from '../components/JeevanSetuLogo';
import { ThemeToggleButton } from '../components/ThemeToggleButton';

interface HospitalRegistrationScreenProps {
  onBackToLogin: () => void;
}

const DEFAULT_HOSPITAL_TYPES = [
  'Government Hospital',
  'Private Multispeciality Hospital',
  'Trust / Charitable Hospital',
  'Medical College & Hospital',
  'Emergency & Trauma Centre',
  'Specialty Clinic / Nursing Home',
];

const DEFAULT_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const STEPS = [
  { id: 1, label: 'Hospital Info', icon: HospitalIcon },
  { id: 2, label: 'Location', icon: MapPin },
  { id: 3, label: 'Representative', icon: UserCheck },
  { id: 4, label: 'Admin Account', icon: UserGear },
  { id: 5, label: 'Documents', icon: FileText },
];

const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function HospitalRegistrationScreen({ onBackToLogin }: HospitalRegistrationScreenProps) {
  const prefersReducedMotion = useReducedMotion();

  const [step, setStep] = useState(1);
  const [hospitalTypes, setHospitalTypes] = useState<string[]>(DEFAULT_HOSPITAL_TYPES);
  const [states, setStates] = useState<string[]>(DEFAULT_STATES);

  // Step 1: Hospital Information
  const [hospitalName, setHospitalName] = useState('');
  const [hospitalType, setHospitalType] = useState('Private Multispeciality Hospital');
  const [registrationNumber, setRegistrationNumber] = useState('');

  // Step 2: Location
  const [address, setAddress] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('Bihar');
  const [pinCode, setPinCode] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [isLocating, setIsLocating] = useState(false);

  // Step 3: Authorized Representative
  const [contactPerson, setContactPerson] = useState('');
  const [designation, setDesignation] = useState('');
  const [officialEmail, setOfficialEmail] = useState('');
  const [contactNumber, setContactNumber] = useState('');

  // Step 4: Initial Staff Account
  const [initialStaffName, setInitialStaffName] = useState('');
  const [initialStaffEmail, setInitialStaffEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Step 5: Verification Documents
  const [registrationCertificate, setRegistrationCertificate] = useState<UploadedDocument | null>(
    null
  );
  const [governmentAuthorization, setGovernmentAuthorization] = useState<UploadedDocument | null>(
    null
  );
  const [otherDocuments, setOtherDocuments] = useState<UploadedDocument[]>([]);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<{
    uniqueHospitalId: string;
    hospitalName: string;
    staffEmail: string;
    message: string;
  } | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchRegistrationMeta()
      .then((meta) => {
        if (cancelled) return;
        if (meta.hospitalTypes?.length) setHospitalTypes(meta.hospitalTypes);
        if (meta.states?.length) setStates(meta.states);
      })
      .catch(() => {
        // Use built-in defaults seamlessly
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const validateStep = (targetStep: number): string | null => {
    if (targetStep === 1) {
      if (hospitalName.trim().length < 3) {
        return 'Please enter the official hospital name (at least 3 characters).';
      }
      if (!hospitalType) return 'Please select a hospital type.';
      if (registrationNumber.trim().length < 4) {
        return 'Please enter a valid hospital registration / license number.';
      }
    }
    if (targetStep === 2) {
      if (address.trim().length < 5) return 'Please enter the complete hospital address.';
      if (!district.trim()) return 'Please enter the district.';
      if (!state) return 'Please select a state.';
      if (!/^\d{6}$/.test(pinCode.trim())) return 'PIN code must be a valid 6-digit number.';
      if (lat !== '' || lng !== '') {
        const latNum = Number(lat);
        const lngNum = Number(lng);
        if (
          !Number.isFinite(latNum) ||
          latNum < -90 ||
          latNum > 90 ||
          !Number.isFinite(lngNum) ||
          lngNum < -180 ||
          lngNum > 180
        ) {
          return 'Optional GPS coordinates must be valid latitude (-90 to 90) and longitude (-180 to 180).';
        }
      }
    }
    if (targetStep === 3) {
      if (contactPerson.trim().length < 2) {
        return 'Please enter the authorized representative full name.';
      }
      if (!designation.trim()) return 'Please enter the representative designation.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(officialEmail.trim())) {
        return 'Please enter a valid official email address.';
      }
      if (!/^[+\d\s()-]{8,18}$/.test(contactNumber.trim())) {
        return 'Please enter a valid contact number.';
      }
    }
    if (targetStep === 4) {
      if (initialStaffName.trim().length < 2) {
        return 'Please enter the initial hospital administrator name.';
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(initialStaffEmail.trim())) {
        return 'Please enter a valid staff email address.';
      }
      if (password.length < 8) {
        return 'Password must be at least 8 characters long.';
      }
      if (password !== confirmPassword) {
        return 'Password and Confirm Password do not match.';
      }
    }
    if (targetStep === 5) {
      if (!registrationCertificate) {
        return 'Please upload the Hospital Registration Certificate (PDF, JPG, PNG, or WebP).';
      }
    }
    return null;
  };

  const handleNext = () => {
    const err = validateStep(step);
    if (err) {
      setErrorMessage(err);
      return;
    }
    setErrorMessage(null);
    setStep((prev) => Math.min(5, prev + 1));
  };

  const handleBack = () => {
    setErrorMessage(null);
    setStep((prev) => Math.max(1, prev - 1));
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setErrorMessage('Geolocation is not supported in this browser.');
      return;
    }
    setIsLocating(true);
    setErrorMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setIsLocating(false);
      },
      () => {
        setErrorMessage('Unable to fetch GPS location. You can enter coordinates manually or skip.');
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSingleFile = async (
    e: ChangeEvent<HTMLInputElement>,
    category: string,
    setter: (doc: UploadedDocument | null) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
      setErrorMessage('Unsupported file type. Allowed formats: PDF, JPG, PNG, WebP.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMessage(`"${file.name}" exceeds the 2 MB maximum file size.`);
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setErrorMessage(null);
      setter({
        category,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        uploadedAt: new Date().toISOString(),
        dataUrl,
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to process uploaded file.');
    }
  };

  const handleOtherFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    if (otherDocuments.length + files.length > 5) {
      setErrorMessage('You can attach up to 5 additional verification documents.');
      return;
    }

    const added: UploadedDocument[] = [];
    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
        setErrorMessage(`"${file.name}" has an unsupported format. Use PDF, JPG, PNG, or WebP.`);
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setErrorMessage(`"${file.name}" exceeds the 2 MB limit.`);
        return;
      }
      const dataUrl = await readFileAsDataUrl(file);
      added.push({
        category: 'other',
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        uploadedAt: new Date().toISOString(),
        dataUrl,
      });
    }
    setErrorMessage(null);
    setOtherDocuments((prev) => [...prev, ...added]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (step < 5) {
      handleNext();
      return;
    }

    const err = validateStep(5);
    if (err) {
      setErrorMessage(err);
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const res = await submitHospitalRegistration({
        hospitalName: hospitalName.trim(),
        hospitalType,
        registrationNumber: registrationNumber.trim().toUpperCase(),
        address: address.trim(),
        district: district.trim(),
        state,
        pinCode: pinCode.trim(),
        coordinates: lat !== '' && lng !== '' ? { lat, lng } : null,
        contactPerson: contactPerson.trim(),
        designation: designation.trim(),
        officialEmail: officialEmail.trim(),
        contactNumber: contactNumber.trim(),
        initialStaffName: initialStaffName.trim(),
        initialStaffEmail: initialStaffEmail.trim(),
        password,
        confirmPassword,
        documents: {
          registrationCertificate,
          governmentAuthorization,
          otherDocuments,
        },
      });
      setPassword('');
      setConfirmPassword('');
      setSubmittedRef({
        uniqueHospitalId: res.uniqueHospitalId,
        hospitalName: res.hospitalName || hospitalName.trim(),
        staffEmail: res.staffEmail || initialStaffEmail.trim(),
        message: res.message,
      });
    } catch (submitErr) {
      setErrorMessage(
        submitErr instanceof Error
          ? submitErr.message
          : 'Unable to submit hospital registration application.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyRef = async () => {
    if (!submittedRef) return;
    try {
      await navigator.clipboard.writeText(submittedRef.uniqueHospitalId);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (submittedRef) {
    return (
      <div className="bg-jeevan-atmosphere min-h-full">
        <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
          <div className="mb-4 flex justify-end">
            <ThemeToggleButton />
          </div>
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="rounded-[28px] border border-[var(--border-soft)] bg-[var(--bg-surface)] p-7 text-center shadow-[var(--shadow-card)] sm:p-10"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--bg-surface-active)] text-[var(--accent-teal-strong)]">
              <CheckCircle weight="fill" className="h-8 w-8" />
            </div>

            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              Registration Successful
            </span>

            <h1 className="font-display mt-3 text-2xl font-bold text-[var(--text-primary)]">
              Your hospital has been successfully registered with JeevanSetu!
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
              Save your Unique Hospital ID below. Use it along with your registered hospital name,
              staff email, and password to sign in to the Hospital Staff Portal.
            </p>

            <div className="mt-6 rounded-2xl border border-[#1F8A7E]/30 bg-[var(--bg-surface-tint)] p-5 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F8A7E]/20 pb-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-teal-strong)]">
                    Unique Hospital ID
                  </p>
                  <span className="font-mono text-xl font-extrabold tracking-wide text-[var(--text-primary)] sm:text-2xl">
                    {submittedRef.uniqueHospitalId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyRef()}
                  className="inline-flex items-center gap-1 rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-teal-strong)] hover:bg-[var(--bg-surface-active)] cursor-pointer"
                >
                  <Copy weight="fill" className="h-3.5 w-3.5" />
                  <span>{copiedRef ? 'Copied' : 'Copy ID'}</span>
                </button>
              </div>

              <dl className="mt-3 space-y-2 text-xs text-[var(--text-body)] sm:text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="font-semibold text-[var(--text-subtle)]">Hospital Name</dt>
                  <dd className="font-bold text-[var(--text-primary)]">{submittedRef.hospitalName}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="font-semibold text-[var(--text-subtle)]">Staff Email</dt>
                  <dd className="font-semibold text-[var(--text-primary)]">{submittedRef.staffEmail}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="font-semibold text-[var(--text-subtle)]">Status</dt>
                  <dd className="font-bold text-emerald-700 dark:text-emerald-300">Registration Successful (ACTIVE)</dd>
                </div>
              </dl>
            </div>

            <button
              type="button"
              onClick={onBackToLogin}
              className="mt-7 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-8 py-3 text-sm font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer"
            >
              <span>Proceed to Hospital Staff Login</span>
              <ArrowRight weight="bold" className="h-4 w-4" />
            </button>
          </motion.div>
        </main>
      </div>
    );
  }

  return (
    <div className="bg-jeevan-atmosphere min-h-full">
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[#1F8A7E]/40 hover:bg-[var(--bg-surface-tint)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeft weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Staff Login</span>
          </button>

          <div className="flex items-center gap-2">
            <ThemeToggleButton />
            <JeevanSetuLogo size="sm" />
          </div>
        </div>

        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-[28px] bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.4)] sm:p-8"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
            <ShieldCheck weight="fill" className="h-3.5 w-3.5" />
            Verified Onboarding • Admin Approval Required
          </span>
          <h1 className="font-garamond mt-3 text-[1.95rem] text-white sm:text-[2.35rem]">
            Register Your Hospital
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-white/80">
            Submit your facility details and verification documents. Applications are reviewed by
            JeevanSetu Administration before issuing your Unique Hospital ID and activating staff
            access.
          </p>
        </motion.section>

        {/* Step Progress Indicator */}
        <div className="rounded-[24px] border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 shadow-xs">
          <ol className="grid grid-cols-5 gap-2">
            {STEPS.map((item) => {
              const Icon = item.icon;
              const isActive = step === item.id;
              const isDone = step > item.id;
              return (
                <li key={item.id} className="flex flex-col items-center gap-1.5 text-center">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full border text-xs font-bold transition ${
                      isDone
                        ? 'border-[#1F8A7E] bg-[#1F8A7E] text-white'
                        : isActive
                        ? 'border-[#0B2545] bg-[#0B2545] text-white shadow-sm dark:border-[#2AA899] dark:bg-[#1F8A7E]'
                        : 'border-[var(--border-soft)] bg-[var(--bg-input-soft)] text-[var(--text-subtle)]'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle weight="fill" className="h-4 w-4" />
                    ) : (
                      <Icon weight="fill" className="h-4 w-4" />
                    )}
                  </div>
                  <span
                    className={`hidden text-[11px] font-semibold sm:block ${
                      isActive ? 'text-[var(--text-primary)]' : isDone ? 'text-[var(--accent-teal-strong)]' : 'text-[var(--text-placeholder)]'
                    }`}
                  >
                    {item.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Registration Form Card */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="rounded-[28px] border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-8"
        >
          {errorMessage && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200 sm:text-sm"
            >
              <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  1. Hospital Information
                </h2>
                <p className="text-xs text-[var(--text-subtle)]">
                  Provide your officially registered hospital name and license identifier.
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                  Official Hospital Name *
                </label>
                <input
                  type="text"
                  value={hospitalName}
                  onChange={(e) => setHospitalName(e.target.value)}
                  placeholder="e.g. Patna Emergency & Multispeciality Hospital"
                  className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Hospital Type *
                  </label>
                  <select
                    value={hospitalType}
                    onChange={(e) => setHospitalType(e.target.value)}
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  >
                    {hospitalTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Registration / License Number *
                  </label>
                  <input
                    type="text"
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. CEA-BIH-2026-4419"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">2. Location</h2>
                <p className="text-xs text-[var(--text-subtle)]">
                  Your state is used to generate your Unique Hospital ID (e.g. JS-HOSP-BIH-0001).
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                  Complete Address *
                </label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, landmark, locality"
                  className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    District *
                  </label>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="e.g. Patna"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    State *
                  </label>
                  <select
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  >
                    {states.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    PIN Code *
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 800001"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-input-soft)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[var(--text-body)]">GPS Coordinates (Optional)</p>
                  <button
                    type="button"
                    onClick={handleUseGps}
                    disabled={isLocating}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--accent-teal-strong)] hover:bg-[var(--bg-surface-active)] cursor-pointer disabled:opacity-60"
                  >
                    {isLocating ? (
                      <CircleNotch weight="bold" className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Crosshair weight="fill" className="h-3.5 w-3.5" />
                    )}
                    <span>Use Current GPS</span>
                  </button>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    placeholder="Latitude (e.g. 25.5941)"
                    className="w-full rounded-xl border border-[var(--border-input)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    placeholder="Longitude (e.g. 85.1376)"
                    className="w-full rounded-xl border border-[var(--border-input)] bg-[var(--bg-input)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  3. Authorized Representative
                </h2>
                <p className="text-xs text-[var(--text-subtle)]">
                  Contact person authorized to verify this hospital&apos;s onboarding request.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Dr. Rajesh Kumar"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Designation *
                  </label>
                  <input
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="Medical Superintendent"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Official Email *
                  </label>
                  <input
                    type="email"
                    value={officialEmail}
                    onChange={(e) => setOfficialEmail(e.target.value)}
                    placeholder="admin@yourhospital.org"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Contact Number *
                  </label>
                  <input
                    type="tel"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="+91-612-2200100"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  4. Initial Hospital Administrator Account
                </h2>
                <p className="text-xs text-[var(--text-subtle)]">
                  This account stays inactive until a JeevanSetu Admin approves your application.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Staff Name *
                  </label>
                  <input
                    type="text"
                    value={initialStaffName}
                    onChange={(e) => setInitialStaffName(e.target.value)}
                    placeholder="Dr. Priya Sinha"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Staff Email *
                  </label>
                  <input
                    type="email"
                    value={initialStaffEmail}
                    onChange={(e) => setInitialStaffEmail(e.target.value)}
                    placeholder="desk@yourhospital.org"
                    className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Password * (min 8 characters)
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a strong password"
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

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--text-body)]">
                    Confirm Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] py-3 pl-4 pr-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-active)] cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeSlash weight="fill" className="h-4 w-4" />
                      ) : (
                        <Eye weight="fill" className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  5. Verification Documents
                </h2>
                <p className="text-xs text-[var(--text-subtle)]">
                  Accepted formats: PDF, JPG, PNG, WebP (max 2 MB per file).
                </p>
              </div>

              {/* Registration Certificate */}
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-input-soft)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      Hospital Registration Certificate *
                    </p>
                    <p className="text-xs text-[var(--text-subtle)]">
                      Clinical Establishments Act or State Health Department certificate.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--accent-teal-strong)] hover:bg-[var(--bg-surface-active)] cursor-pointer">
                    <CloudArrowUp weight="fill" className="h-3.5 w-3.5" />
                    <span>{registrationCertificate ? 'Replace File' : 'Upload File'}</span>
                    <input
                      type="file"
                      className="sr-only"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      onChange={(e) =>
                        void handleSingleFile(
                          e,
                          'registration_certificate',
                          setRegistrationCertificate
                        )
                      }
                    />
                  </label>
                </div>
                {registrationCertificate && (
                  <div className="mt-3 flex items-center justify-between rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] ring-1 ring-[#1F8A7E]/25">
                    <span className="truncate font-semibold">
                      {registrationCertificate.fileName} ({formatBytes(registrationCertificate.sizeBytes)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setRegistrationCertificate(null)}
                      className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 cursor-pointer"
                      aria-label="Remove registration certificate"
                    >
                      <Trash weight="fill" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Government Authorization */}
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-input-soft)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      Government Authorization (Optional)
                    </p>
                    <p className="text-xs text-[var(--text-subtle)]">
                      Empanelment letter, Ayushman Bharat / state NOC, or trade license.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-body)] hover:bg-[var(--bg-surface-soft)] cursor-pointer">
                    <CloudArrowUp weight="fill" className="h-3.5 w-3.5" />
                    <span>{governmentAuthorization ? 'Replace File' : 'Upload File'}</span>
                    <input
                      type="file"
                      className="sr-only"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      onChange={(e) =>
                        void handleSingleFile(
                          e,
                          'government_authorization',
                          setGovernmentAuthorization
                        )
                      }
                    />
                  </label>
                </div>
                {governmentAuthorization && (
                  <div className="mt-3 flex items-center justify-between rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] ring-1 ring-[var(--border-soft)]">
                    <span className="truncate font-semibold">
                      {governmentAuthorization.fileName} ({formatBytes(governmentAuthorization.sizeBytes)})
                    </span>
                    <button
                      type="button"
                      onClick={() => setGovernmentAuthorization(null)}
                      className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 cursor-pointer"
                      aria-label="Remove government authorization"
                    >
                      <Trash weight="fill" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Other Verification Documents */}
              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-input-soft)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      Other Verification Documents (Optional, up to 5)
                    </p>
                    <p className="text-xs text-[var(--text-subtle)]">
                      NABH accreditation, fire safety clearance, or authorization letter.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-body)] hover:bg-[var(--bg-surface-soft)] cursor-pointer">
                    <CloudArrowUp weight="fill" className="h-3.5 w-3.5" />
                    <span>Add Files</span>
                    <input
                      type="file"
                      multiple
                      className="sr-only"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      onChange={(e) => void handleOtherFiles(e)}
                    />
                  </label>
                </div>
                {otherDocuments.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {otherDocuments.map((doc, idx) => (
                      <li
                        key={`${doc.fileName}-${idx}`}
                        className="flex items-center justify-between rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] ring-1 ring-[var(--border-soft)]"
                      >
                        <span className="truncate font-semibold">
                          {doc.fileName} ({formatBytes(doc.sizeBytes)})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setOtherDocuments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 cursor-pointer"
                          aria-label={`Remove ${doc.fileName}`}
                        >
                          <Trash weight="fill" className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Navigation Controls */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-row-subtle)] pt-5">
            <button
              type="button"
              onClick={step === 1 ? onBackToLogin : handleBack}
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--bg-surface)] px-5 py-2.5 text-xs font-semibold text-[var(--text-body)] hover:bg-[var(--bg-surface-soft)] cursor-pointer disabled:opacity-60"
            >
              <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
              <span>{step === 1 ? 'Cancel' : 'Previous'}</span>
            </button>

            <span className="text-xs font-semibold text-[var(--text-subtle)]">Step {step} of 5</span>

            {step < 5 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-6 py-2.5 text-xs font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer"
              >
                <span>Continue</span>
                <ArrowRight weight="bold" className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-7 py-2.5 text-xs font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-65"
              >
                {isSubmitting ? (
                  <>
                    <CircleNotch weight="bold" className="h-4 w-4 animate-spin" />
                    <span>Submitting Application…</span>
                  </>
                ) : (
                  <>
                    <CheckCircle weight="fill" className="h-4 w-4" />
                    <span>Submit Hospital Application</span>
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}
