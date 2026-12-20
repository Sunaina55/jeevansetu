import type { SpecialtyKey } from '../types';

export interface SpecialtyMeta {
  key: SpecialtyKey;
  label: string;
  shortDescription: string;
}

export const SPECIALTY_META: Record<SpecialtyKey, SpecialtyMeta> = {
  cardiac: {
    key: 'cardiac',
    label: 'Cardiac',
    shortDescription: 'Heart & chest care',
  },
  neuro: {
    key: 'neuro',
    label: 'Neuro',
    shortDescription: 'Stroke & neuro care',
  },
  trauma: {
    key: 'trauma',
    label: 'Trauma',
    shortDescription: 'Injury & accident care',
  },
  respiratory: {
    key: 'respiratory',
    label: 'Respiratory',
    shortDescription: 'Breathing & ICU care',
  },
};

export interface SymptomMatchResult {
  specialty: SpecialtyKey;
  departmentLabel: string;
  confidence: 'high' | 'moderate' | 'fallback';
  explanation: string;
  matchedTerms: string[];
}

interface RuleSet {
  weightedKeywords: Array<{ term: string; weight: number }>;
  explanation: string;
}

const TRIAGE_RULES: Record<SpecialtyKey, RuleSet> = {
  cardiac: {
    weightedKeywords: [
      { term: 'chest pain', weight: 4 },
      { term: 'heart attack', weight: 5 },
      { term: 'cardiac', weight: 4 },
      { term: 'angina', weight: 4 },
      { term: 'palpitations', weight: 3 },
      { term: 'sweating', weight: 2 },
      { term: 'left arm', weight: 3 },
      { term: 'chest tightness', weight: 4 },
      { term: 'chest pressure', weight: 4 },
      { term: 'heart', weight: 2 },
      { term: 'chest', weight: 2 },
      { term: 'bp', weight: 1 },
    ],
    explanation:
      'Symptoms like chest pain, tightness, palpitations, or cold sweating indicate potential cardiac urgency requiring rapid ECG and cardiology support.',
  },
  neuro: {
    weightedKeywords: [
      { term: 'slurred speech', weight: 5 },
      { term: 'stroke', weight: 5 },
      { term: 'facial droop', weight: 5 },
      { term: 'face droop', weight: 5 },
      { term: 'paralysis', weight: 4 },
      { term: 'seizure', weight: 4 },
      { term: 'unconscious', weight: 3 },
      { term: 'confusion', weight: 2 },
      { term: 'numbness', weight: 3 },
      { term: 'one side weakness', weight: 4 },
      { term: 'weakness', weight: 2 },
      { term: 'dizziness', weight: 2 },
      { term: 'headache', weight: 2 },
      { term: 'neuro', weight: 3 },
      { term: 'speech', weight: 3 },
    ],
    explanation:
      'Sudden slurred speech, facial asymmetry, limb weakness, or seizures point toward neurological emergency care and time-critical stroke evaluation.',
  },
  trauma: {
    weightedKeywords: [
      { term: 'road accident', weight: 5 },
      { term: 'accident', weight: 4 },
      { term: 'fracture', weight: 4 },
      { term: 'heavy bleeding', weight: 4 },
      { term: 'bleeding', weight: 3 },
      { term: 'head injury', weight: 4 },
      { term: 'burn', weight: 3 },
      { term: 'fall', weight: 2 },
      { term: 'wound', weight: 3 },
      { term: 'broken bone', weight: 4 },
      { term: 'crash', weight: 4 },
      { term: 'injury', weight: 3 },
      { term: 'trauma', weight: 4 },
    ],
    explanation:
      'Accidents, fractures, deep wounds, or active bleeding require immediate trauma stabilization, imaging, and surgical readiness.',
  },
  respiratory: {
    weightedKeywords: [
      { term: 'breathlessness', weight: 5 },
      { term: 'shortness of breath', weight: 4 },
      { term: 'difficulty breathing', weight: 5 },
      { term: 'trouble breathing', weight: 5 },
      { term: 'cannot breathe', weight: 5 },
      { term: 'asthma', weight: 4 },
      { term: 'low oxygen', weight: 4 },
      { term: 'spo2', weight: 4 },
      { term: 'choking', weight: 4 },
      { term: 'wheezing', weight: 3 },
      { term: 'breathing', weight: 3 },
      { term: 'oxygen', weight: 3 },
      { term: 'respiratory', weight: 4 },
      { term: 'lungs', weight: 3 },
      { term: 'icu', weight: 2 },
    ],
    explanation:
      'Severe breathlessness, wheezing, or low oxygen saturation points to respiratory emergency care with oxygen and ICU ventilator support.',
  },
};

export function matchSymptomsToSpecialty(input: string): SymptomMatchResult {
  const normalized = input.toLowerCase().trim();
  const scores: Record<SpecialtyKey, { score: number; matchedTerms: string[] }> = {
    cardiac: { score: 0, matchedTerms: [] },
    neuro: { score: 0, matchedTerms: [] },
    trauma: { score: 0, matchedTerms: [] },
    respiratory: { score: 0, matchedTerms: [] },
  };

  (Object.keys(TRIAGE_RULES) as SpecialtyKey[]).forEach((specialty) => {
    for (const rule of TRIAGE_RULES[specialty].weightedKeywords) {
      if (normalized.includes(rule.term)) {
        scores[specialty].score += rule.weight;
        scores[specialty].matchedTerms.push(rule.term);
      }
    }
  });

  let bestSpecialty: SpecialtyKey = 'trauma';
  let bestScore = 0;

  (Object.keys(scores) as SpecialtyKey[]).forEach((specialty) => {
    if (scores[specialty].score > bestScore) {
      bestScore = scores[specialty].score;
      bestSpecialty = specialty;
    }
  });

  if (bestScore === 0) {
    return {
      specialty: 'trauma',
      departmentLabel: SPECIALTY_META.trauma.label,
      confidence: 'fallback',
      matchedTerms: [],
      explanation:
        'No specific specialty keywords were detected, so we recommend starting with Emergency & Trauma triage where general stabilization teams can evaluate immediately (or call 108 if critical).',
    };
  }

  return {
    specialty: bestSpecialty,
    departmentLabel: SPECIALTY_META[bestSpecialty].label,
    confidence: bestScore >= 4 ? 'high' : 'moderate',
    matchedTerms: scores[bestSpecialty].matchedTerms,
    explanation: TRIAGE_RULES[bestSpecialty].explanation,
  };
}
