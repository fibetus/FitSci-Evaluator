import type { components } from "./types";

export type Study = components["schemas"]["Study"];
export type ScoreBreakdown = components["schemas"]["ScoreBreakdown"];
export type Population = components["schemas"]["Population"];
export type Delta = components["schemas"]["Delta"];
export type Dosage = components["schemas"]["Dosage"];
export type StudyFlags = components["schemas"]["StudyFlags"];
export type EvaluateRequest = components["schemas"]["EvaluateRequest"];
export type EvaluateResponse = components["schemas"]["EvaluateResponse"];
export type JobResponse = components["schemas"]["JobResponse"];
export type StudyListResponse = components["schemas"]["StudyListResponse"];

export type StudyTopic = Study["topic"];
export type StudyType = Study["type"];
export type QualityTier = Study["quality_tier"];

export interface StudyFilters {
  topic?: StudyTopic | "";
  quality_tier?: QualityTier | "";
  min_score?: number | "";
  year_from?: number | "";
}
