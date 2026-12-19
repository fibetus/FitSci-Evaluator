import type { QualityTier, Study, StudyFilters, StudyTopic } from "../api/models";
import { QUALITY_TIERS, STUDY_TOPICS, formatTier, formatTopic } from "../utils/pmc";

interface FilterBarProps {
  filters: StudyFilters;
  visibleStudies: Study[];
  totalCount: number | null;
  hasActiveFilters: boolean;
  onChange: (next: StudyFilters) => void;
  onReset: () => void;
}

export function FilterBar({
  filters,
  visibleStudies,
  totalCount,
  hasActiveFilters,
  onChange,
  onReset,
}: FilterBarProps) {
  const visibleCount = visibleStudies.length;
  const avgScore =
    visibleCount > 0
      ? (
          visibleStudies.reduce((sum, study) => sum + study.score, 0) /
          visibleCount
        ).toFixed(1)
      : null;

  const highCount = visibleStudies.filter((s) => s.quality_tier === "high").length;
  const moderateCount = visibleStudies.filter(
    (s) => s.quality_tier === "moderate",
  ).length;
  const rejectedCount = visibleStudies.filter(
    (s) => s.quality_tier === "rejected",
  ).length;

  return (
    <section className="filter-bar" aria-label="Study filters and summary">
      <div className="filter-controls">
        <div className="filter-field">
          <label htmlFor="filter-topic">Topic</label>
          <select
            id="filter-topic"
            value={filters.topic ?? ""}
            onChange={(event) =>
              onChange({
                ...filters,
                topic: event.target.value as StudyTopic | "",
              })
            }
          >
            <option value="">All topics</option>
            {STUDY_TOPICS.map((topic) => (
              <option key={topic} value={topic}>
                {formatTopic(topic)}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-tier">Quality tier</label>
          <select
            id="filter-tier"
            value={filters.quality_tier ?? ""}
            onChange={(event) =>
              onChange({
                ...filters,
                quality_tier: event.target.value as QualityTier | "",
              })
            }
          >
            <option value="">All tiers</option>
            {QUALITY_TIERS.map((tier) => (
              <option key={tier} value={tier}>
                {formatTier(tier)}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-min-score">Min score</label>
          <select
            id="filter-min-score"
            value={filters.min_score === undefined || filters.min_score === "" ? "" : String(filters.min_score)}
            onChange={(event) =>
              onChange({
                ...filters,
                min_score:
                  event.target.value === "" ? "" : Number(event.target.value),
              })
            }
          >
            <option value="">Any (0–14)</option>
            {Array.from({ length: 15 }, (_, score) => (
              <option key={score} value={String(score)}>
                {score} / 14+
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-year-from">Year from</label>
          <input
            id="filter-year-from"
            type="number"
            min={1900}
            max={2100}
            placeholder="e.g. 2020"
            value={filters.year_from === undefined || filters.year_from === "" ? "" : String(filters.year_from)}
            onChange={(event) => {
              const raw = event.target.value.trim();
              if (raw === "") {
                onChange({ ...filters, year_from: "" });
                return;
              }
              const parsed = Number(raw);
              if (Number.isFinite(parsed)) {
                onChange({ ...filters, year_from: Math.trunc(parsed) });
              }
            }}
          />
        </div>

        {(hasActiveFilters || visibleCount === 0) && (
          <button type="button" className="reset-button" onClick={onReset}>
            Reset filters
          </button>
        )}
      </div>

      <div className="scope-stats" aria-live="polite">
        <span className="stat-primary">
          {totalCount !== null ? (
            <>
              Showing <strong>{visibleCount}</strong> of{" "}
              <strong>{totalCount}</strong>{" "}
              {totalCount === 1 ? "study" : "studies"}
            </>
          ) : (
            <>
              Showing <strong>{visibleCount}</strong>{" "}
              {hasActiveFilters ? "matching " : ""}
              {visibleCount === 1 ? "study" : "studies"}
            </>
          )}
        </span>
        {avgScore !== null && (
          <span className="stat-item">
            Mean rigor <strong>{avgScore}</strong> / 14
          </span>
        )}
        <span className="stat-item">
          <span className="tier-dot high" aria-hidden="true" />
          High <strong>{highCount}</strong>
        </span>
        <span className="stat-item">
          <span className="tier-dot moderate" aria-hidden="true" />
          Moderate <strong>{moderateCount}</strong>
        </span>
        <span className="stat-item">
          <span className="tier-dot rejected" aria-hidden="true" />
          Rejected <strong>{rejectedCount}</strong>
        </span>
      </div>
    </section>
  );
}
