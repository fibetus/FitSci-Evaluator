import type { Study } from "../api/models";

const DEFAULT_FLAGS = {
  is_industry_funded: false,
  is_preprint: false,
  has_full_text: true,
  needs_manual_review: false,
};
import { formatStudyType, formatTier, formatTopic } from "../utils/pmc";

interface StudyListProps {
  studies: Study[];
  selectedId: string | null;
  onSelect: (studyId: string) => void;
}

export function StudyList({ studies, selectedId, onSelect }: StudyListProps) {
  return (
    <aside className="study-list-pane" aria-label="Evaluated studies">
      <ul className="study-list">
        {studies.map((study) => {
          const isSelected = study.id === selectedId;
          return (
            <li key={study.id}>
              <button
                type="button"
                className={`study-row ${isSelected ? "is-selected" : ""}`}
                aria-current={isSelected ? "true" : undefined}
                onClick={() => onSelect(study.id)}
              >
                <div className="study-row-top">
                  <span className={`tier-pill tier-${study.quality_tier}`}>
                    {formatTier(study.quality_tier)}
                  </span>
                  <span className="study-row-score">
                    <strong>{study.score}</strong> / 14
                  </span>
                </div>
                <span className="study-row-title">{study.title}</span>
                <span className="study-row-meta">
                  {study.journal} · {study.year} · {formatTopic(study.topic)} ·{" "}
                  {formatStudyType(study.type)}
                </span>
                {(study.flags ?? DEFAULT_FLAGS).is_preprint ||
                (study.flags ?? DEFAULT_FLAGS).needs_manual_review ? (
                  <span className="study-row-flags">
                    {(study.flags ?? DEFAULT_FLAGS).is_preprint && (
                      <span>Preprint</span>
                    )}
                    {(study.flags ?? DEFAULT_FLAGS).needs_manual_review && (
                      <span>Needs manual review</span>
                    )}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
