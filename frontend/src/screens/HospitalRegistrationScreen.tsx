import { useEffect, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  CircleNotch,
  Copy,
  Envelope,
  Eye,
  EyeSlash,
  Hospital as HospitalIcon,
  Key,
  Lock,
  MapPin,
  ShieldCheck,
  WarningCircle,
} from '@phosphor-icons/react';
import type { RegisteredHospitalOption, UserLocation } from '../types';
import {
  fetchHospitalCities,
  fetchRegisteredHospitals,
} from '../services/staffAuthService';
import { registerStaffForExistingHospital } from '../services/registrationService';
import { JeevanSetuLogo } from '../components/JeevanSetuLogo';

const FIXED_STAFF_EMAIL = 'ksakshi2106@gmail.com';

interface HospitalRegistrationScreenProps {
  location: UserLocation;
  onBackToLogin: () => void;
}

export function HospitalRegistrationScreen({
  location,
  onBackToLogin,
}: HospitalRegistrationScreenProps) {
  const prefersReducedMotion = useReducedMotion();

  const [cities, setCities] = useState<string[]>([]);
  const [isLoadingCities, setIsLoadingCities] = useState(true);
  const [selectedCity, setSelectedCity] = useState('');

  const [hospitals, setHospitals] = useState<RegisteredHospitalOption[]>([]);
  const [isLoadingHospitals, setIsLoadingHospitals] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [hospitalId, setHospitalId] = useState('');
  const [ninId, setNinId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registeredResult, setRegisteredResult] = useState<{
    hospitalId: string;
    hospitalName: string;
    city: string;
    staffEmail: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  // 1. Fetch distinct cities from DynamoDB Hospitals table on mount
  useEffect(() => {
    let cancelled = false;
    setIsLoadingCities(true);
    setLoadError(null);
    fetchHospitalCities()
      .then((list) => {
        if (cancelled) return;
        setCities(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setCities([]);
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to load cities from DynamoDB.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCities(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Fetch hospitals matching the selected city from DynamoDB
  useEffect(() => {
    if (!selectedCity) {
      setHospitals([]);
      setHospitalId('');
      setIsLoadingHospitals(false);
      return;
    }

    let cancelled = false;
    setIsLoadingHospitals(true);
    setLoadError(null);
    setHospitalId('');
    fetchRegisteredHospitals({ city: selectedCity })
      .then((res) => {
        if (!cancelled) {
          setHospitals(res.hospitals);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setHospitals([]);
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to load hospitals for the selected city.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingHospitals(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCity]);

  const selectedHospital = hospitals.find((h) => h.hospitalId === hospitalId) || null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    if (!selectedCity) {
      setErrorMessage('Please select a city.');
      return;
    }
    if (!hospitalId) {
      setErrorMessage('Please select your hospital name.');
      return;
    }
    if (!ninId.trim()) {
      setErrorMessage('Please enter the Hospital NINid.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Password and Confirm Password do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await registerStaffForExistingHospital({
        hospitalId,
        ninId: ninId.trim(),
        password,
        confirmPassword,
      });
      setPassword('');
      setConfirmPassword('');
      setRegisteredResult({
        hospitalId: res.hospitalId,
        hospitalName: res.hospitalName,
        city: selectedHospital?.location?.city || selectedCity,
        staffEmail: res.staffEmail || FIXED_STAFF_EMAIL,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to complete staff registration.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyId = async () => {
    if (!registeredResult) return;
    try {
      await navigator.clipboard.writeText(registeredResult.hospitalId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (registeredResult) {
    return (
      <div className="staff-portal-theme bg-jeevan-atmosphere min-h-full">
        <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="staff-right-panel rounded-[28px] border border-[#DCE7F2] bg-white p-7 text-center shadow-[0_20px_50px_-18px_rgba(11,37,69,0.2)] dark:border-[rgba(0,109,164,0.35)] dark:bg-transparent dark:shadow-[0_20px_50px_-16px_rgba(0,0,0,0.55)] sm:p-10"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#E7F5F2] text-[#0F766E] dark:bg-[#032030] dark:text-[#47C2AE]">
              <CheckCircle weight="fill" className="h-8 w-8" />
            </div>

            <h1 className="font-garamond mt-4 text-[1.9rem] text-[#0B2545] dark:text-white sm:text-[2.15rem]">
              Registration Successful!
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#486581] dark:text-[#A9C9DC]">
              Use your existing Hospital ID below with the fixed staff email and your password to
              sign in to your hospital&apos;s capacity desk.
            </p>

            <div className="mt-6 rounded-2xl border border-[#1F8A7E]/30 bg-[#F4FAF9] p-5 text-left dark:border-[#004D74] dark:bg-[#032030]/85">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F8A7E]/20 pb-3 dark:border-[#004D74]">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#0F766E] dark:text-[#56C7B8]">
                    Existing Hospital ID
                  </p>
                  <span className="font-mono text-xl font-extrabold tracking-wide text-[#0B2545] dark:text-white sm:text-2xl">
                    {registeredResult.hospitalId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyId()}
                  className="inline-flex items-center gap-1 rounded-full border border-[#1F8A7E]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#E7F5F2] dark:border-[#004D74] dark:bg-[#022B42] dark:text-[#56C7B8] dark:hover:bg-[#003554] cursor-pointer"
                >
                  <Copy weight="fill" className="h-3.5 w-3.5" />
                  <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
                </button>
              </div>

              <dl className="mt-3 space-y-2 text-xs text-[#334E68] dark:text-[#A9C9DC] sm:text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="font-semibold text-[#627D98] dark:text-[#8CB8CE]">Hospital Name</dt>
                  <dd className="font-bold text-[#0B2545] dark:text-white">{registeredResult.hospitalName}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="font-semibold text-[#627D98] dark:text-[#8CB8CE]">City</dt>
                  <dd className="font-semibold text-[#0B2545] dark:text-white">{registeredResult.city}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <dt className="font-semibold text-[#627D98] dark:text-[#8CB8CE]">Staff Email</dt>
                  <dd className="font-semibold text-[#0B2545] dark:text-white">{registeredResult.staffEmail}</dd>
                </div>
              </dl>
            </div>

            <button
              type="button"
              onClick={onBackToLogin}
              className="staff-primary-cta mt-7 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-8 py-3 text-sm font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer"
            >
              <span>Continue to Login</span>
              <ArrowRight weight="bold" className="h-4 w-4" />
            </button>
          </motion.div>
        </main>
      </div>
    );
  }

  return (
    <div className="staff-portal-theme bg-jeevan-atmosphere min-h-full">
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#0B2545]/12 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#134074] transition hover:border-[#1F8A7E]/40 hover:bg-[#F4FAF9] hover:text-[#0B2545] dark:border-[#004D74] dark:bg-[#022B42] dark:text-[#E8F5FA] dark:hover:border-[#006DA4] dark:hover:bg-[#003554] dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Staff Login</span>
          </button>

          <JeevanSetuLogo size="sm" />
        </div>

        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="staff-left-aside rounded-[28px] bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-6 text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.4)] sm:p-8"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-3 py-1 text-xs font-medium text-[#B8F2E6]">
            <ShieldCheck weight="fill" className="h-3.5 w-3.5" />
            Active Location: {location.city || location.label}
          </span>
          <h1 className="font-garamond mt-3 text-[1.95rem] text-white sm:text-[2.25rem]">
            Hospital Staff Registration
          </h1>
          <p className="mt-1.5 text-sm text-white/80">
            Select your city and hospital from the JeevanSetu database, verify its NINid, and create
            your password.
          </p>
        </motion.section>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="staff-right-panel space-y-4 rounded-[28px] border border-[#DCE7F2] bg-white p-6 shadow-[0_12px_36px_-16px_rgba(11,37,69,0.18)] dark:border-[rgba(0,109,164,0.35)] dark:bg-transparent dark:shadow-[0_20px_50px_-16px_rgba(0,0,0,0.55)] sm:p-8"
        >
          {(errorMessage || loadError) && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-500/40 dark:bg-red-950/60 dark:text-red-200 sm:text-sm"
            >
              <WarningCircle weight="fill" className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage || loadError}</span>
            </div>
          )}

          {/* 1. First Dropdown: SELECT CITY */}
          <div>
            <label
              htmlFor="select-city-dropdown"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68] dark:text-[#8CB8CE]"
            >
              <MapPin weight="fill" className="h-3.5 w-3.5 text-[#1F8A7E] dark:text-[#47C2AE]" />
              Select City *
            </label>
            <select
              id="select-city-dropdown"
              value={selectedCity}
              onChange={(e) => {
                setSelectedCity(e.target.value);
                setHospitalId('');
                setErrorMessage(null);
              }}
              disabled={isLoadingCities || isSubmitting}
              required
              className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-4 py-3 text-sm font-medium text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
            >
              <option value="">
                {isLoadingCities
                  ? 'Loading cities from database…'
                  : cities.length === 0
                  ? 'No cities found in database'
                  : 'Select a city'}
              </option>
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Second Dropdown: SELECT HOSPITAL NAME */}
          <div>
            <label
              htmlFor="existing-hospital-select"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68] dark:text-[#8CB8CE]"
            >
              <HospitalIcon weight="fill" className="h-3.5 w-3.5 text-[#1F8A7E] dark:text-[#47C2AE]" />
              Select Hospital Name *
            </label>
            <select
              id="existing-hospital-select"
              value={hospitalId}
              onChange={(e) => {
                setHospitalId(e.target.value);
                setErrorMessage(null);
              }}
              disabled={!selectedCity || isLoadingHospitals || isSubmitting}
              required
              className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-4 py-3 text-sm font-medium text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25 disabled:opacity-60"
            >
              <option value="">
                {!selectedCity
                  ? 'Select a city first'
                  : isLoadingHospitals
                  ? `Loading hospitals in ${selectedCity}…`
                  : hospitals.length === 0
                  ? 'No hospitals found in this city.'
                  : 'Select your hospital'}
              </option>
              {hospitals.map((h) => (
                <option key={h.hospitalId} value={h.hospitalId}>
                  {h.hospitalName}
                </option>
              ))}
            </select>

            {/* 3. Display Hospital Address */}
            {selectedHospital?.address && (
              <div className="mt-2 flex items-start gap-2 rounded-xl border border-[#DCE7F2] bg-[#F8FBFE] px-3.5 py-2.5 text-xs text-[#334E68] dark:border-[#004D74] dark:bg-[#032030] dark:text-[#A9C9DC]">
                <MapPin weight="fill" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1F8A7E] dark:text-[#47C2AE]" />
                <span>{selectedHospital.address}</span>
              </div>
            )}
          </div>

          {/* 4. Hospital NINid */}
          <div>
            <label
              htmlFor="staff-reg-ninid"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68] dark:text-[#8CB8CE]"
            >
              <Key weight="fill" className="h-3.5 w-3.5 text-[#1F8A7E] dark:text-[#47C2AE]" />
              Hospital NINid *
            </label>
            <input
              id="staff-reg-ninid"
              type="text"
              value={ninId}
              onChange={(e) => {
                setNinId(e.target.value);
                setErrorMessage(null);
              }}
              placeholder="Enter 10-digit Hospital NINid"
              disabled={isSubmitting}
              required
              className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] px-4 py-3 font-mono text-sm text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
            />
          </div>

          {/* Fixed Staff Email Notice */}
          <div className="flex items-center gap-2 rounded-2xl border border-[#DCE7F2] bg-[#F4F8FB] px-4 py-2.5 text-xs text-[#334E68] dark:border-[#004D74] dark:bg-[#032030] dark:text-[#A9C9DC]">
            <Envelope weight="fill" className="h-4 w-4 shrink-0 text-[#1F8A7E] dark:text-[#47C2AE]" />
            <span>
              Staff Email:{' '}
              <strong className="font-semibold text-[#0B2545] dark:text-white">{FIXED_STAFF_EMAIL}</strong>
            </span>
          </div>

          {/* Create Password & Confirm Password */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="staff-reg-password"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68] dark:text-[#8CB8CE]"
              >
                <Lock weight="fill" className="h-3.5 w-3.5 text-[#1F8A7E] dark:text-[#47C2AE]" />
                Create Password *
              </label>
              <div className="relative">
                <input
                  id="staff-reg-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  disabled={isSubmitting}
                  required
                  className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] py-3 pl-4 pr-11 text-sm text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#486581] hover:bg-[#E7F5F2] dark:text-[#8CB8CE] dark:hover:bg-[#003554] dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeSlash weight="fill" className="h-4 w-4" /> : <Eye weight="fill" className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="staff-reg-confirm"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#334E68] dark:text-[#8CB8CE]"
              >
                <Lock weight="fill" className="h-3.5 w-3.5 text-[#1F8A7E] dark:text-[#47C2AE]" />
                Confirm Password *
              </label>
              <div className="relative">
                <input
                  id="staff-reg-confirm"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  disabled={isSubmitting}
                  required
                  className="staff-input w-full rounded-2xl border border-[#BCCCDC] bg-[#F8FBFE] py-3 pl-4 pr-11 text-sm text-[#0B2545] focus:border-[#1F8A7E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#486581] hover:bg-[#E7F5F2] dark:text-[#8CB8CE] dark:hover:bg-[#003554] dark:hover:text-white cursor-pointer"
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

          <button
            type="submit"
            disabled={isSubmitting || isLoadingCities || isLoadingHospitals}
            className="staff-primary-cta mt-2 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer disabled:opacity-65"
          >
            {isSubmitting ? (
              <>
                <CircleNotch weight="bold" className="h-4 w-4 animate-spin" />
                <span>Registering Staff Account…</span>
              </>
            ) : (
              <>
                <ShieldCheck weight="fill" className="h-4 w-4" />
                <span>Register Staff Account</span>
              </>
            )}
          </button>
        </form>
      </main>
    </div>
  );
}
