import { useState, type FormEvent } from "react";
import type { JobResponse } from "../api/models";
import { normalizePmcId } from "../utils/pmc";

export interface ActiveJobState {
  jobId: string;
  pmcId: string;
  status: JobResponse["status"];
  errorMessage?: string | null;
  studyId?: string | null;
}

interface EvaluateBarProps {
  disabled: boolean;
  submitting: boolean;
  activeJob: ActiveJobState | null;
  submitError: string | null;
  onSubmit: (pmcId: string) => void;
  onOpenStudy: (studyId: string) => void;
  onDismissJob: () => void;
}

export function EvaluateBar({
  disabled,
  submitting,
  activeJob,
  submitError,
  onSubmit,
  onOpenStudy,
  onDismissJob,
}: EvaluateBarProps) {
  const [input, setInput] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const normalized = normalizePmcId(input);
      setValidationError(null);
      onSubmit(normalized);
      setInput("");
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : "Enter a valid PMCID.",
      );
    }
  };

  const isPolling =
    activeJob?.status === "pending" || activeJob?.status === "running";

  return (
    <div className="evaluate-area">
      <form className="evaluate-form" onSubmit={handleSubmit} noValidate>
        <label className="sr-only" htmlFor="pmc-input">
          PubMed Central ID
        </label>
        <input
          id="pmc-input"
          className="evaluate-input"
          type="text"
          inputMode="text"
          placeholder="PMC4022420 or 4022420"
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            if (validationError) setValidationError(null);
          }}
          aria-invalid={validationError ? "true" : "false"}
          aria-describedby={validationError ? "pmc-error" : undefined}
          disabled={disabled || submitting}
        />
        <button
          type="submit"
          className="ts-button"
          disabled={disabled || submitting}
        >
          {submitting ? "Submitting…" : "Evaluate study"}
        </button>
      </form>

      {validationError && (
        <p id="pmc-error" className="field-error" role="alert">
          {validationError}
        </p>
      )}

      {submitError && (
        <p className="field-error" role="alert">
          {submitError}
        </p>
      )}

      {activeJob && (
        <div
          className={`job-status job-${activeJob.status}`}
          role="status"
          aria-live="polite"
        >
          <span className="job-copy">
            <strong>{activeJob.pmcId}</strong>{" "}
            {activeJob.status === "pending" && "queued for evaluation."}
            {activeJob.status === "running" && "evaluating methodology…"}
            {activeJob.status === "succeeded" && "evaluation complete."}
            {activeJob.status === "failed" &&
              `failed: ${activeJob.errorMessage || "Unknown evaluation error."}`}
            {!["pending", "running", "succeeded", "failed"].includes(
              activeJob.status,
            ) && `status: ${activeJob.status}.`}
          </span>
          <span className="job-actions">
            {activeJob.status === "succeeded" && activeJob.studyId && (
              <button
                type="button"
                className="link-button"
                onClick={() => onOpenStudy(activeJob.studyId!)}
              >
                Open study
              </button>
            )}
            {!isPolling && (
              <button
                type="button"
                className="link-button muted"
                onClick={onDismissJob}
              >
                Dismiss
              </button>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
