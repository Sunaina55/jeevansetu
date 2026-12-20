import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Ambulance,
  ArrowRight,
  Bed,
  Brain,
  FirstAid,
  Heartbeat,
  MagnifyingGlass,
  Microphone,
  MicrophoneSlash,
  PhoneCall,
  Stethoscope,
  Wind,
  type Icon,
} from '@phosphor-icons/react';
import type { AuthUser, Hospital, Lodge, SpecialtyKey, UserLocation } from '../types';
import { fetchHospitals } from '../services/hospitalService';
import {
  matchSymptomsToSpecialty,
  SPECIALTY_META,
  type SymptomMatchResult,
} from '../services/symptomTriage';
import { UserProfileHeader } from '../components/UserProfileHeader';
import { LocationPermissionModal } from '../components/LocationPermissionModal';
import { WinterSheltersPreview } from '../components/WinterSheltersPreview';

interface TriageHubScreenProps {
  user: AuthUser;
  location: UserLocation;
  onUpdateLocation: (location: UserLocation) => void;
  onSignOut: () => void;
  onNavigateToDashboard: (options: {
    specialty?: SpecialtyKey | 'all';
    searchQuery?: string;
  }) => void;
  onOpenFamilyAssistance?: () => void;
  refreshTrigger?: number;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

const SPECIALTY_KEYS: SpecialtyKey[] = ['cardiac', 'neuro', 'trauma', 'respiratory'];

const SPECIALTY_ICONS: Record<SpecialtyKey, Icon> = {
  cardiac: Heartbeat,
  neuro: Brain,
  trauma: FirstAid,
  respiratory: Wind,
};

const EXAMPLE_SYMPTOMS = [
  'Chest pain & sweating',
  'Sudden slurred speech',
  'Road accident fracture',
  'Severe breathlessness',
];

export function TriageHubScreen({
  user,
  location,
  onUpdateLocation,
  onSignOut,
  onNavigateToDashboard,
  onOpenFamilyAssistance,
  refreshTrigger = 0,
}: TriageHubScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [lodges, setLodges] = useState<Lodge[]>([]);
  const [isLoadingHospitals, setIsLoadingHospitals] = useState(true);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);

  // Search + voice typing state
  const [searchQuery, setSearchQuery] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const isSpeechSupported = useMemo(() => getSpeechRecognitionConstructor() !== null, []);

  // Symptom matcher state
  const [symptomInput, setSymptomInput] = useState('');
  const [matchResult, setMatchResult] = useState<SymptomMatchResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadSummary() {
      setIsLoadingHospitals(true);
      try {
        const data = await fetchHospitals({
          lat: location.lat,
          lng: location.lng,
          city: location.city || location.label,
        });
        if (!cancelled) {
          setHospitals(data.hospitals);
          setLodges(data.lodges || []);
        }
      } catch {
        // Keep card counts gracefully at 0 if summary fetch fails
      } finally {
        if (!cancelled) {
          setIsLoadingHospitals(false);
        }
      }
    }
    void loadSummary();
    return () => {
      cancelled = true;
    };
  }, [location.lat, location.lng, location.label, location.updatedAt, refreshTrigger]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  const specialtyCounts = useMemo(() => {
    const counts: Record<SpecialtyKey, { beds: number; hospitalsReady: number }> = {
      cardiac: { beds: 0, hospitalsReady: 0 },
      neuro: { beds: 0, hospitalsReady: 0 },
      trauma: { beds: 0, hospitalsReady: 0 },
      respiratory: { beds: 0, hospitalsReady: 0 },
    };

    for (const hospital of hospitals) {
      for (const key of SPECIALTY_KEYS) {
        const beds = hospital.specialties?.[key]?.bedsAvailable ?? 0;
        counts[key].beds += beds;
        if (beds > 0) {
          counts[key].hospitalsReady += 1;
        }
      }
    }
    return counts;
  }, [hospitals]);

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      onNavigateToDashboard({ specialty: 'all' });
      return;
    }

    const lower = trimmed.toLowerCase();
    const matchedSpecialty = SPECIALTY_KEYS.find((key) => lower === key);
    if (matchedSpecialty) {
      onNavigateToDashboard({ specialty: matchedSpecialty, searchQuery: '' });
      return;
    }

    onNavigateToDashboard({ specialty: 'all', searchQuery: trimmed });
  };

  const handleVoiceToggle = () => {
    setVoiceMessage(null);

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setVoiceMessage(
        'Voice typing is not supported in this browser. Please type your search query directly.'
      );
      return;
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = 'en-IN';

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setSearchQuery(transcript);
          setVoiceMessage(`Heard: "${transcript}" — press Search or Enter to view hospitals.`);
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed') {
          setVoiceMessage('Microphone permission was denied. Please allow mic access or type.');
        } else if (event.error !== 'aborted') {
          setVoiceMessage('Could not capture voice input. Please try again or type.');
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceMessage('Unable to start voice typing in this browser.');
    }
  };

  const handleMatchSpecialist = (event?: FormEvent) => {
    if (event) event.preventDefault();
    if (!symptomInput.trim()) return;
    setMatchResult(matchSymptomsToSpecialty(symptomInput));
  };

  return (
    <div className="bg-jeevan-atmosphere min-h-dvh">
      <UserProfileHeader
        user={user}
        location={location}
        onEditLocation={() => setIsLocationModalOpen(true)}
        onSignOut={onSignOut}
        containerClassName="max-w-6xl"
        showEmailBadge={false}
        editorialGreeting
        subtitle="Search nearby hospitals, call 108 in emergencies, or let our triage aid guide you to the right specialist."
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* 1. Prominent Hospital & Specialty Search Bar with Voice Typing */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          aria-label="Hospital and specialty search"
          className="ocean-card rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5"
        >
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <MagnifyingGlass
                weight="fill"
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[var(--text-placeholder)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search hospitals or specialties (e.g., Cardiac, Neuro, Trauma)..."
                aria-label="Search hospitals or specialties"
                className="ocean-input w-full rounded-2xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] py-3 pr-14 pl-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] transition focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
              />

              <button
                type="button"
                onClick={handleVoiceToggle}
                title={
                  isSpeechSupported
                    ? isListening
                      ? 'Stop voice typing'
                      : 'Voice search'
                    : 'Voice typing is not supported in this browser'
                }
                aria-label={
                  isSpeechSupported
                    ? isListening
                      ? 'Stop voice typing'
                      : 'Start voice typing'
                    : 'Voice typing unavailable in this browser'
                }
                aria-pressed={isListening}
                className={`absolute top-1/2 right-2.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer ${
                  isListening
                    ? 'border-red-200 bg-red-50 text-red-600 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-300'
                    : isSpeechSupported
                    ? 'ocean-well ocean-well-interactive border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-tint)] hover:text-[var(--accent-teal)]'
                    : 'ocean-well border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-placeholder)]'
                }`}
              >
                {isListening && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 animate-ping rounded-xl bg-red-400/25"
                  />
                )}
                {isSpeechSupported ? (
                  <Microphone weight="fill" className="relative h-4 w-4" aria-hidden="true" />
                ) : (
                  <MicrophoneSlash weight="fill" className="relative h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <button
              type="submit"
              className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-6 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(19,64,116,0.45)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] focus-visible:ring-offset-2 cursor-pointer"
            >
              <MagnifyingGlass weight="fill" className="h-4 w-4" aria-hidden="true" />
              <span>Search</span>
            </button>
          </form>

          {(isListening || voiceMessage) && (
            <div
              role="status"
              className="mt-2.5 flex items-center gap-2 px-1 text-xs font-medium text-[var(--text-body)]"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isListening ? 'animate-pulse bg-red-500' : 'bg-[#1F8A7E]'
                }`}
                aria-hidden="true"
              />
              <span>
                {isListening
                  ? 'Listening... speak hospital name or specialty clearly'
                  : voiceMessage}
              </span>
            </div>
          )}
        </motion.section>

        {/* 2. Quick Action Row (2 Cards) */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05 }}
          aria-label="Quick emergency actions"
          className="grid gap-4 sm:grid-cols-2"
        >
          {/* Left Card: Call Ambulance (108) — soft light-red / deep crimson emergency tint */}
          <a
            href="tel:108"
            className="group flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-red-200 bg-[#FEF2F2] p-5 shadow-[0_8px_28px_-12px_rgba(153,27,27,0.14)] transition hover:border-red-300 hover:bg-red-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 dark:border-red-800/70 dark:bg-red-950/45 dark:hover:border-red-700 dark:hover:bg-red-950/65"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-red-600 text-white shadow-xs">
                <Ambulance weight="fill" className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="font-garamond-semibold text-[1.45rem] text-red-800 dark:text-red-200 sm:text-[1.55rem]">
                  Emergency Ambulance
                </p>
                <p className="mt-0.5 text-xs text-red-700/85 dark:text-red-300/85">
                  Immediate toll-free national emergency dispatch
                </p>
              </div>
            </div>

            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition group-hover:bg-red-700">
              <PhoneCall weight="fill" className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Call Ambulance (108)</span>
            </span>
          </a>

          {/* Right Card: Find Hospital -> */}
          <button
            type="button"
            onClick={() => onNavigateToDashboard({ specialty: 'all' })}
            className="group flex items-center justify-between gap-4 rounded-3xl bg-gradient-to-br from-[#0B2545] via-[#134074] to-[#176B63] p-5 text-left text-white shadow-[0_20px_50px_-18px_rgba(11,37,69,0.45)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] focus-visible:ring-offset-2 cursor-pointer"
          >
            <div>
              <p className="font-garamond-semibold text-[1.45rem] sm:text-[1.55rem]">
                Find Hospital &rarr;
              </p>
              <p className="mt-0.5 text-xs text-white/80">
                View all nearby hospitals with real-time bed counts
              </p>
              <span className="mt-3 inline-flex items-center rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-medium text-[#B8F2E6]">
                All Specialties
              </span>
            </div>

            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/14 text-[#7CE7D7] transition group-hover:translate-x-0.5 group-hover:bg-white/20">
              <ArrowRight weight="bold" className="h-5 w-5" aria-hidden="true" />
            </span>
          </button>
        </motion.section>

        {/* 3. Select Required Specialty (4 Clickable Cards) */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.1 }}
        >
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Select Required Specialty
            </h2>
            <span className="text-xs font-medium text-[var(--text-muted)]">
              Tap a department to view ready hospitals
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {SPECIALTY_KEYS.map((key) => {
              const meta = SPECIALTY_META[key];
              const Icon = SPECIALTY_ICONS[key];
              const stats = specialtyCounts[key];

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onNavigateToDashboard({ specialty: key })}
                  className="ocean-card ocean-card-interactive group flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-[#1F8A7E]/50 hover:bg-[var(--bg-surface-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="ocean-well flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#134074]/12 to-[#1F8A7E]/18 text-[var(--text-secondary)] transition group-hover:text-[var(--accent-teal)] dark:text-[#47C2AE]">
                        <Icon weight="fill" className="h-[22px] w-[22px]" aria-hidden="true" />
                      </div>
                      <ArrowRight
                        weight="bold"
                        className="h-4 w-4 text-[var(--text-placeholder)] transition group-hover:translate-x-0.5 group-hover:text-[var(--accent-teal)]"
                        aria-hidden="true"
                      />
                    </div>

                    <h3 className="font-display mt-3.5 text-base font-bold text-[var(--text-primary)]">
                      {meta.label}
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">{meta.shortDescription}</p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[var(--border-soft)] pt-3 text-xs">
                    {isLoadingHospitals ? (
                      <span className="h-4 w-28 animate-pulse rounded bg-[var(--bg-surface-muted)]" />
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-teal-strong)] dark:rounded-full dark:border dark:border-[#004D74] dark:bg-[rgba(3,32,48,0.80)] dark:px-2.5 dark:py-0.5 dark:text-[#7CE0D3]">
                          <Bed weight="fill" className="h-4 w-4 dark:text-[#47C2AE]" aria-hidden="true" />
                          {stats.beds} bed{stats.beds === 1 ? '' : 's'} live
                        </span>
                        <span className="text-[var(--text-subtle)]">
                          {stats.hospitalsReady} hospital{stats.hospitalsReady === 1 ? '' : 's'}
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </motion.section>

        {/* 4. AI-Assisted Hospital Search Box */}
        <motion.section
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.14 }}
          className="ocean-card rounded-[28px] border border-[var(--border-modal)] bg-[var(--bg-modal)] p-5 shadow-[var(--shadow-card)] sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B2545] to-[#1F8A7E] text-white shadow-xs">
                <Stethoscope weight="fill" className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  AI-Assisted Hospital Search — Let&rsquo;s help you find the right specialist
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)] sm:text-sm">
                  Not sure which department to pick? Describe what the patient is experiencing.
                </p>
              </div>
            </div>

            <span className="ocean-well rounded-full border border-[#1F8A7E]/30 bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--accent-teal-strong)]">
              Demo triage aid — not a medical diagnosis
            </span>
          </div>

          <form onSubmit={handleMatchSpecialist} className="mt-4 space-y-3">
            <div className="ocean-well rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4">
              <textarea
                rows={2}
                value={symptomInput}
                onChange={(e) => {
                  setSymptomInput(e.target.value);
                  if (matchResult) setMatchResult(null);
                }}
                placeholder="Describe the patient's symptoms or observations..."
                aria-label="Describe the patient's symptoms or observations"
                className="ocean-input w-full resize-none rounded-xl border border-[var(--border-input)] bg-[var(--bg-input-soft)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[#1F8A7E] focus:bg-[var(--bg-input)] focus:outline-none focus:ring-2 focus:ring-[#1F8A7E]/25"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {EXAMPLE_SYMPTOMS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setSymptomInput(example);
                        setMatchResult(null);
                      }}
                      className="ocean-well ocean-well-interactive rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-teal)] hover:bg-[var(--bg-surface-active)] hover:text-[var(--accent-teal-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
                    >
                      {example}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={!symptomInput.trim()}
                  className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] via-[#134074] to-[#1F8A7E] px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] disabled:pointer-events-none disabled:opacity-55 cursor-pointer"
                >
                  <Stethoscope weight="fill" className="h-4 w-4" aria-hidden="true" />
                  <span>Match Specialist</span>
                </button>
              </div>
            </div>
          </form>

          {matchResult && (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="ocean-well mt-4 rounded-2xl border border-[#1F8A7E]/30 bg-[var(--bg-surface)] p-4 shadow-xs sm:p-5"
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#1F8A7E]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-teal-strong)]">
                      Recommended Department: {matchResult.departmentLabel}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-subtle)]">
                      {specialtyCounts[matchResult.specialty].beds} live bed
                      {specialtyCounts[matchResult.specialty].beds === 1 ? '' : 's'} available nearby
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--text-body)]">{matchResult.explanation}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateToDashboard({ specialty: matchResult.specialty })}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0B2545] to-[#1F8A7E] px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F8A7E] cursor-pointer"
                >
                  <span>View Matching {matchResult.departmentLabel} Hospitals &rarr;</span>
                </button>
              </div>
            </motion.div>
          )}
        </motion.section>

        {/* 5. Family Winter Shelters Preview Card */}
        {onOpenFamilyAssistance && (
          <WinterSheltersPreview
            hospitals={hospitals}
            lodges={lodges}
            location={location}
            isLoading={isLoadingHospitals}
            onOpenFamilyAssistance={onOpenFamilyAssistance}
          />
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
    </div>
  );
}
