import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  getHealth,
  getJob,
  getStudy,
  listStudies,
  submitEvaluation,
} from "./api/client";
import type { Study, StudyFilters } from "./api/models";
import { EvaluateBar, type ActiveJobState } from "./components/EvaluateBar";
import { EvidenceInspector } from "./components/EvidenceInspector";
import { FilterBar } from "./components/FilterBar";
import { StudyList } from "./components/StudyList";
import { SAMPLE_STUDIES } from "./utils/sampleStudies";

const EMPTY_FILTERS: StudyFilters = {
  topic: "",
  quality_tier: "",
  min_score: "",
  year_from: "",
};

const POLL_INTERVAL_MS = 1500;
const MAX_POLL_ATTEMPTS = 60;

function applyLocalFilters(studies: Study[], filters: StudyFilters): Study[] {
  return studies.filter((study) => {
    if (filters.topic && study.topic !== filters.topic) return false;
    if (filters.quality_tier && study.quality_tier !== filters.quality_tier) {
      return false;
    }
    if (
      filters.min_score !== undefined &&
      filters.min_score !== "" &&
      study.score < filters.min_score
    ) {
      return false;
    }
    if (
      filters.year_from !== undefined &&
      filters.year_from !== "" &&
      study.year < filters.year_from
    ) {
      return false;
    }
    return true;
  });
}

export function App() {
  const [filters, setFilters] = useState<StudyFilters>(EMPTY_FILTERS);
  const [studies, setStudies] = useState<Study[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<{
    status: number;
    detail: string;
  } | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState<boolean>(false);

  const [healthState, setHealthState] = useState<"checking" | "online" | "offline">(
    "checking",
  );
  const [useSampleData, setUseSampleData] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("sample") === "1";
  });

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<ActiveJobState | null>(null);

  const [reloadTick, setReloadTick] = useState<number>(0);
  const pollTimerRef = useRef<number | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);
  const pollCountRef = useRef<number>(0);

  const hasActiveFilters = Boolean(
    filters.topic ||
      filters.quality_tier ||
      (filters.min_score !== undefined && filters.min_score !== "") ||
      (filters.year_from !== undefined && filters.year_from !== ""),
  );

  const cancelPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (pollAbortRef.current !== null) {
      pollAbortRef.current.abort();
      pollAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelPolling();
    };
  }, [cancelPolling]);

  // Health check for live backend status indicator
  useEffect(() => {
    if (useSampleData) return;
    const controller = new AbortController();
    getHealth(controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setHealthState(result.ok ? "online" : "offline");
      }
    });
    return () => controller.abort();
  }, [reloadTick, useSampleData]);

  // Load studies from real API (default) or clearly labeled sample preview
  useEffect(() => {
    if (useSampleData) {
      const filtered = applyLocalFilters(SAMPLE_STUDIES, filters);
      setStudies(filtered);
      setTotalCount(SAMPLE_STUDIES.length);
      setLoading(false);
      setLoadError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);

    listStudies(filters, { limit: 100, offset: 0, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return;
        setStudies(response.items);
        // StudyListResponse.count is the current page/result count, not total DB rows.
        if (!hasActiveFilters) {
          setTotalCount(response.count);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError) {
          setLoadError({ status: err.status, detail: err.detail });
        } else {
          setLoadError({
            status: 0,
            detail:
              err instanceof Error ? err.message : "Failed to load studies.",
          });
        }
        setStudies([]);
        setLoading(false);
      });

    return () => controller.abort();
  }, [filters, hasActiveFilters, useSampleData, reloadTick]);

  // Keep selection reconciled with visible list; clear stale selections cleanly.
  useEffect(() => {
    if (studies.length === 0) {
      setSelectedId(null);
      setMobileInspectorOpen(false);
      return;
    }
    const stillVisible = studies.some((study) => study.id === selectedId);
    if (!stillVisible) {
      const firstStudy = studies[0];
      setSelectedId(firstStudy ? firstStudy.id : null);
    }
  }, [studies, selectedId]);

  const selectedStudy = useMemo(
    () => studies.find((study) => study.id === selectedId) ?? studies[0] ?? null,
    [studies, selectedId],
  );

  const pollJob = useCallback(
    (jobId: string, pmcId: string) => {
      cancelPolling();
      pollCountRef.current += 1;
      if (pollCountRef.current > MAX_POLL_ATTEMPTS) {
        setActiveJob({
          jobId,
          pmcId,
          status: "failed",
          errorMessage: "Timed out waiting for evaluation job to finish.",
        });
        return;
      }

      const controller = new AbortController();
      pollAbortRef.current = controller;

      getJob(jobId, controller.signal)
        .then((job) => {
          if (controller.signal.aborted) return;
          const studyId = job.study?.id ?? null;
          setActiveJob({
            jobId: job.job_id,
            pmcId: job.pmc_id,
            status: job.status,
            errorMessage: job.error_message,
            studyId,
          });

          if (job.status === "pending" || job.status === "running") {
            pollTimerRef.current = window.setTimeout(
              () => pollJob(job.job_id, job.pmc_id),
              POLL_INTERVAL_MS,
            );
            return;
          }

          if (job.status === "succeeded" && job.study) {
            const finishedStudy = job.study;
            setStudies((prev) => {
              const exists = prev.some((item) => item.id === finishedStudy.id);
              const next = exists
                ? prev.map((item) =>
                    item.id === finishedStudy.id ? finishedStudy : item,
                  )
                : [finishedStudy, ...prev];
              return applyLocalFilters(next, filters);
            });
            setReloadTick((tick) => tick + 1);
          }
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          const message =
            err instanceof ApiError
              ? err.detail
              : "Lost connection while checking job status.";
          setActiveJob({
            jobId,
            pmcId,
            status: "failed",
            errorMessage: message,
          });
        });
    },
    [cancelPolling, filters],
  );

  const handleEvaluate = useCallback(
    (pmcId: string) => {
      setSubmitting(true);
      setSubmitError(null);
      cancelPolling();
      pollCountRef.current = 0;

      submitEvaluation(pmcId)
        .then((response) => {
          setSubmitting(false);
          setActiveJob({
            jobId: response.job_id,
            pmcId,
            status: "pending",
          });
          pollJob(response.job_id, pmcId);
        })
        .catch((err: unknown) => {
          setSubmitting(false);
          if (err instanceof ApiError) {
            setSubmitError(
              err.status > 0
                ? `Could not queue ${pmcId} (HTTP ${err.status}): ${err.detail}`
                : `Could not queue ${pmcId}: ${err.detail}`,
            );
          } else {
            setSubmitError(`Could not queue ${pmcId}.`);
          }
        });
    },
    [cancelPolling, pollJob],
  );

  const handleOpenJobStudy = useCallback(
    (studyId: string) => {
      setSelectedId(studyId);
      setMobileInspectorOpen(true);
      if (!studies.some((study) => study.id === studyId) && !useSampleData) {
        getStudy(studyId)
          .then((fetched) => {
            setStudies((prev) =>
              prev.some((s) => s.id === fetched.id) ? prev : [fetched, ...prev],
            );
          })
          .catch(() => {
            setReloadTick((tick) => tick + 1);
          });
      }
    },
    [studies, useSampleData],
  );

  const handleSelectStudy = useCallback((studyId: string) => {
    setSelectedId(studyId);
    setMobileInspectorOpen(true);
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(EMPTY_FILTERS);
  }, []);

  return (
    <div className="workbench-shell">
      <header className="workbench-header">
        <div className="brand-block">
          <div className="brand-title-row">
            <h1 className="brand-title ts-title">FitSci Evidence</h1>
            <span
              className={`health-indicator is-${useSampleData ? "sample" : healthState}`}
            >
              <span className="health-dot" aria-hidden="true" />
              {useSampleData
                ? "Sample data"
                : healthState === "online"
                  ? "API reachable"
                  : healthState === "offline"
                    ? "API offline"
                    : "Checking API"}
            </span>
          </div>
          <p className="brand-subtitle">
            Deterministic rigor scoring (0–14) for sports science studies.
          </p>
        </div>

        <EvaluateBar
          disabled={useSampleData}
          submitting={submitting}
          activeJob={activeJob}
          submitError={submitError}
          onSubmit={handleEvaluate}
          onOpenStudy={handleOpenJobStudy}
          onDismissJob={() => {
            cancelPolling();
            setActiveJob(null);
          }}
        />
      </header>

      {useSampleData && (
        <div className="sample-banner" role="note">
          <span>
            Showing <strong>sample preview data</strong> — not live backend or
            PubMed Central records. PMCID submission is disabled in preview mode.
          </span>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setUseSampleData(false);
              setReloadTick((tick) => tick + 1);
            }}
          >
            Switch to live API
          </button>
        </div>
      )}

      <FilterBar
        filters={filters}
        visibleStudies={studies}
        totalCount={totalCount}
        hasActiveFilters={hasActiveFilters}
        onChange={setFilters}
        onReset={handleResetFilters}
      />

      {loading ? (
        <div className="state-skeleton" aria-busy="true" aria-label="Loading studies">
          <div className="skeleton-list">
            <div className="skeleton-card" />
            <div className="skeleton-card" />
            <div className="skeleton-card" />
          </div>
          <div className="skeleton-inspector">
            <div className="skeleton-line short" />
            <div className="skeleton-line wide" />
            <div className="skeleton-block" />
            <div className="skeleton-line wide" />
            <div className="skeleton-line medium" />
          </div>
        </div>
      ) : loadError ? (
        <section className="state-panel state-error" role="alert">
          <h2>Could not load studies</h2>
          <p>
            {loadError.status > 0 ? `HTTP ${loadError.status}: ` : ""}
            {loadError.detail}
          </p>
          <div className="state-actions">
            <button
              type="button"
              className="ts-button"
              onClick={() => setReloadTick((tick) => tick + 1)}
            >
              Retry loading studies
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                setFilters(EMPTY_FILTERS);
                setUseSampleData(true);
              }}
            >
              Preview sample data
            </button>
          </div>
        </section>
      ) : studies.length === 0 ? (
        <section className="state-panel state-empty">
          <h2>
            {hasActiveFilters
              ? "No studies match these filters"
              : "No evaluated studies yet"}
          </h2>
          <p>
            {hasActiveFilters
              ? "Adjust or reset your filters to view stored evaluations."
              : "Submit a PubMed Central ID above (for example PMC4022420) to run the first evaluation."}
          </p>
          <div className="state-actions">
            {hasActiveFilters ? (
              <button
                type="button"
                className="ts-button"
                onClick={handleResetFilters}
              >
                Reset filters
              </button>
            ) : (
              <button
                type="button"
                className="secondary-button"
                onClick={() => setUseSampleData(true)}
              >
                Preview sample data
              </button>
            )}
          </div>
        </section>
      ) : (
        <main
          className={`workbench-grid ${mobileInspectorOpen ? "show-inspector" : ""}`}
        >
          <StudyList
            studies={studies}
            selectedId={selectedId}
            onSelect={handleSelectStudy}
          />
          {selectedStudy && (
            <EvidenceInspector
              study={selectedStudy}
              isSampleData={useSampleData}
              onBackToList={() => setMobileInspectorOpen(false)}
            />
          )}
        </main>
      )}
    </div>
  );
}
