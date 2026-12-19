import type { QualityTier, StudyTopic, StudyType } from "../api/models";

export const STUDY_TOPICS: readonly StudyTopic[] = [
  "hypertrophy",
  "protein",
  "creatine",
  "peptides",
  "supplements",
  "hormones",
  "periodization",
  "recovery",
  "injury",
];

export const QUALITY_TIERS: readonly QualityTier[] = [
  "high",
  "moderate",
  "rejected",
];

const PMC_PATTERN = /^(?:PMC)?(\d+)$/i;

export function normalizePmcId(input: string): string {
  const trimmed = input.trim();
  const match = PMC_PATTERN.exec(trimmed);
  if (!match || !match[1]) {
    throw new Error("Enter a PMCID like PMC4022420 or digits only (4022420).");
  }
  return `PMC${match[1]}`;
}

export function formatSigned(value: number): string {
  if (value > 0) return `+${value}`;
  return String(value);
}

export function formatLabel(raw: string): string {
  return raw
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

const TOPIC_LABELS: Record<StudyTopic, string> = {
  hypertrophy: "Hypertrophy",
  protein: "Protein",
  creatine: "Creatine",
  peptides: "Peptides",
  supplements: "Supplements",
  hormones: "Hormones",
  periodization: "Periodization",
  recovery: "Recovery",
  injury: "Injury",
};

export function formatTopic(topic: StudyTopic): string {
  return TOPIC_LABELS[topic] ?? formatLabel(topic);
}

const TYPE_LABELS: Record<StudyType, string> = {
  "meta-analysis": "Meta-analysis",
  rct: "RCT",
  rct_double_blind: "Double-blind RCT",
  rct_crossover: "Crossover RCT",
  cohort_prospective: "Prospective cohort",
  review_narrative: "Narrative review",
  case_study: "Case study",
};

export function formatStudyType(type: StudyType): string {
  return TYPE_LABELS[type] ?? formatLabel(type);
}

const TIER_LABELS: Record<QualityTier, string> = {
  high: "High rigor",
  moderate: "Moderate rigor",
  rejected: "Low / rejected",
};

export function formatTier(tier: QualityTier): string {
  return TIER_LABELS[tier] ?? formatLabel(tier);
}

export function formatPct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

export function formatPValue(value: number): string {
  if (value < 0.001) return "< 0.001";
  return value.toFixed(3);
}
