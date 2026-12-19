import type {
  EvaluateResponse,
  JobResponse,
  Study,
  StudyFilters,
  StudyListResponse,
} from "./models";

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export interface HealthResult {
  ok: boolean;
  status: number;
}

function createRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function parseErrorDetail(response: Response): Promise<string> {
  const fallback = response.statusText || `HTTP ${response.status}`;
  try {
    const text = await response.text();
    if (!text) return fallback;
    const data: unknown = JSON.parse(text);
    if (typeof data === "object" && data !== null && "detail" in data) {
      const detail = (data as { detail: unknown }).detail;
      if (typeof detail === "string") return detail;
      if (Array.isArray(detail)) {
        const messages = detail
          .map((item) => {
            if (typeof item === "object" && item !== null && "msg" in item) {
              return String((item as { msg: unknown }).msg);
            }
            return null;
          })
          .filter((item): item is string => item !== null);
        if (messages.length > 0) return messages.join("; ");
      }
    }
    return text.slice(0, 200);
  } catch {
    return fallback;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("X-Request-ID", createRequestId());
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? `Could not reach the API (${err.message}).`
        : "Could not reach the API.";
    throw new ApiError(0, message);
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(response);
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

export function listStudies(
  filters: StudyFilters = {},
  options: { limit?: number; offset?: number; signal?: AbortSignal } = {},
): Promise<StudyListResponse> {
  const params = new URLSearchParams();
  if (filters.topic) params.set("topic", filters.topic);
  if (filters.quality_tier) params.set("quality_tier", filters.quality_tier);
  if (filters.min_score !== undefined && filters.min_score !== "") {
    params.set("min_score", String(filters.min_score));
  }
  if (filters.year_from !== undefined && filters.year_from !== "") {
    params.set("year_from", String(filters.year_from));
  }
  params.set("limit", String(options.limit ?? 100));
  params.set("offset", String(options.offset ?? 0));

  return requestJson<StudyListResponse>(`/api/v1/studies?${params.toString()}`, {
    signal: options.signal,
  });
}

export function getStudy(studyId: string, signal?: AbortSignal): Promise<Study> {
  return requestJson<Study>(`/api/v1/studies/${encodeURIComponent(studyId)}`, {
    signal,
  });
}

export function submitEvaluation(pmcId: string): Promise<EvaluateResponse> {
  return requestJson<EvaluateResponse>("/api/v1/evaluate", {
    method: "POST",
    body: JSON.stringify({ pmc_id: pmcId }),
  });
}

export function getJob(jobId: string, signal?: AbortSignal): Promise<JobResponse> {
  return requestJson<JobResponse>(`/api/v1/jobs/${encodeURIComponent(jobId)}`, {
    signal,
  });
}

export async function getHealth(signal?: AbortSignal): Promise<HealthResult> {
  try {
    const response = await fetch("/healthz", {
      signal,
      headers: { "X-Request-ID": createRequestId() },
    });
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false, status: 0 };
  }
}
