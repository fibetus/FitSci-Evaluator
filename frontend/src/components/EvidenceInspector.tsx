import type { ScoreBreakdown, Study, StudyFlags } from "../api/models";
import {
  formatLabel,
  formatPct,
  formatPValue,
  formatSigned,
  formatStudyType,
  formatTier,
  formatTopic,
} from "../utils/pmc";

const DEFAULT_BREAKDOWN: ScoreBreakdown = {
  study_type_pts: 0,
  population_pts: 0,
  sample_size_pts: 0,
  recency_pts: 0,
  impact_factor_pts: 0,
  methodology_pts: 0,
  bias_pts: 0,
};

const DEFAULT_FLAGS: StudyFlags = {
  is_industry_funded: false,
  is_preprint: false,
  has_full_text: true,
  needs_manual_review: false,
};

interface EvidenceInspectorProps {
  study: Study;
  isSampleData: boolean;
  onBackToList?: () => void;
}

interface BreakdownRow {
  key: keyof ScoreBreakdown;
  label: string;
  value: number;
  min: number;
  max: number;
  reason: string;
}

function buildBreakdownRows(study: Study): BreakdownRow[] {
  const b = study.score_breakdown ?? DEFAULT_BREAKDOWN;
  const studyFlags = study.flags ?? DEFAULT_FLAGS;
  const population = study.population ?? {};
  const biasReasons: string[] = [];
  if (studyFlags.is_industry_funded) biasReasons.push("Industry funded");
  if (!studyFlags.has_full_text) biasReasons.push("Full text unavailable");

  const methodParts: string[] = [];
  if (study.is_placebo_controlled) methodParts.push("Placebo controlled");
  if (study.is_double_blind || study.type === "rct_double_blind") {
    methodParts.push("Double blind");
  }
  if (study.is_preregistered) methodParts.push("Preregistered");

  const popParts: string[] = [];
  popParts.push(study.is_human_study === false ? "Non-human" : "Human");
  if (population.training_status) {
    popParts.push(formatLabel(population.training_status));
  }

  return [
    {
      key: "study_type_pts",
      label: "Study type",
      value: b.study_type_pts,
      min: -5,
      max: 5,
      reason: formatStudyType(study.type),
    },
    {
      key: "population_pts",
      label: "Population",
      value: b.population_pts,
      min: -5,
      max: 5,
      reason: popParts.join(", "),
    },
    {
      key: "sample_size_pts",
      label: "Sample size",
      value: b.sample_size_pts,
      min: -5,
      max: 5,
      reason:
        study.sample_size != null
          ? `n = ${study.sample_size}`
          : "Sample size not reported",
    },
    {
      key: "recency_pts",
      label: "Recency",
      value: b.recency_pts,
      min: -5,
      max: 5,
      reason: `Published ${study.year}`,
    },
    {
      key: "impact_factor_pts",
      label: "Impact factor",
      value: b.impact_factor_pts,
      min: -5,
      max: 5,
      reason: `IF ${study.impact_factor.toFixed(1)}${study.if_source ? ` (${study.if_source})` : ""}`,
    },
    {
      key: "methodology_pts",
      label: "Methodology",
      value: b.methodology_pts,
      min: -5,
      max: 5,
      reason:
        methodParts.length > 0 ? methodParts.join(", ") : "No bonus controls",
    },
    {
      key: "bias_pts",
      label: "Bias adjustments",
      value: b.bias_pts,
      min: -5,
      max: 5,
      reason:
        biasReasons.length > 0 ? biasReasons.join(", ") : "No penalties flagged",
    },
  ];
}

export function EvidenceInspector({
  study,
  isSampleData,
  onBackToList,
}: EvidenceInspectorProps) {
  const studyFlags = study.flags ?? DEFAULT_FLAGS;
  const population = study.population ?? {};
  const keyFindings = study.key_findings ?? [];
  const caveats = study.caveats ?? [];
  const breakdownRows = buildBreakdownRows(study);
  const rawTotal = breakdownRows.reduce((sum, row) => sum + row.value, 0);
  const isClamped = rawTotal !== study.score;

  const delta = study.delta;
  const maxDeltaAbs = delta
    ? Math.max(
        Math.abs(delta.test_group_change_pct ?? 0),
        Math.abs(delta.placebo_change_pct ?? 0),
        1,
      )
    : 1;

  const hasDosage =
    study.dosage &&
    (study.dosage.amount ||
      study.dosage.unit ||
      study.dosage.protocol ||
      study.dosage.timing);

  const flags = [
    {
      label: "Preprint",
      active: studyFlags.is_preprint,
      note: studyFlags.is_preprint
        ? "Not yet peer reviewed"
        : "Peer-reviewed publication",
    },
    {
      label: "Industry funded",
      active: studyFlags.is_industry_funded,
      note: studyFlags.is_industry_funded
        ? "Funding source flagged"
        : "No industry funding flag",
    },
    {
      label: "Full text",
      active: !studyFlags.has_full_text,
      note: studyFlags.has_full_text
        ? "Full text available"
        : "Abstract only or missing",
    },
    {
      label: "Manual review",
      active: studyFlags.needs_manual_review,
      note: studyFlags.needs_manual_review
        ? "Flagged for human check"
        : "No manual check flagged",
    },
  ];

  return (
    <article className="folio-inspector" aria-label="Study evidence inspector">
      {onBackToList && (
        <button
          type="button"
          className="back-to-list"
          onClick={onBackToList}
        >
          Back to study list
        </button>
      )}

      <header className="folio-header">
        <div className="folio-meta-top">
          <span className={`tier-pill tier-${study.quality_tier}`}>
            {formatTier(study.quality_tier)}
          </span>
          <span className="folio-id">{study.id}</span>
          <span className="folio-topic">{formatTopic(study.topic)}</span>
          {study.subtopic && (
            <span className="folio-subtopic">{study.subtopic}</span>
          )}
          {isSampleData && (
            <span className="sample-inline-label">Sample preview</span>
          )}
        </div>

        <h2 className="folio-title ts-title">{study.title}</h2>

        <p className="folio-citation">
          {study.authors.length > 0 ? study.authors.join(", ") : "Unknown authors"}
          {" · "}
          <span>{study.journal}</span> ({study.year})
          {study.pmid && ` · PMID ${study.pmid}`}
          {study.doi && ` · DOI ${study.doi}`}
        </p>

        <div className="folio-links">
          <a
            href={study.pmc_url}
            target="_blank"
            rel="noopener noreferrer"
            className="external-link"
          >
            Open on PubMed Central
          </a>
          {study.citation_count != null && (
            <span className="meta-fact">{study.citation_count} citations</span>
          )}
          {study.i_squared != null && (
            <span className="meta-fact">Heterogeneity I² {study.i_squared}%</span>
          )}
        </div>
      </header>

      <section className="verdict-band" aria-label="Rigor score and confidence">
        <div className="verdict-primary">
          <div className="verdict-label">Rigor Index</div>
          <div className="verdict-number">
            {study.score}
            <span className="verdict-unit"> / 14</span>
          </div>
          <div className="rigor-track" aria-hidden="true">
            <div
              className={`rigor-fill tier-fill-${study.quality_tier}`}
              style={{ width: `${Math.min(100, Math.max(0, (study.score / 14) * 100))}%` }}
            />
          </div>
          {isClamped && (
            <p className="verdict-note">
              Raw component sum {formatSigned(rawTotal)}, clamped to 0–14 scale.
            </p>
          )}
        </div>

        <div className="verdict-secondary">
          <div className="verdict-label">Confidence</div>
          <div className="verdict-number">
            {study.confidence}
            <span className="verdict-unit">%</span>
          </div>
          <div className="rigor-track" aria-hidden="true">
            <div
              className="rigor-fill confidence-fill"
              style={{ width: `${Math.min(100, Math.max(0, study.confidence))}%` }}
            />
          </div>
          <p className="verdict-note">
            Based on study design, rigor score, citations, and I².
          </p>
        </div>
      </section>

      <section className="folio-section" aria-labelledby="breakdown-heading">
        <h3 id="breakdown-heading">Methodology breakdown</h3>
        <div className="breakdown-list">
          {breakdownRows.map((row) => {
            const pct = Math.min(100, (Math.abs(row.value) / 5) * 100);
            const isNegative = row.value < 0;
            const isPositive = row.value > 0;
            return (
              <div key={row.key} className="breakdown-row">
                <div className="breakdown-label-col">
                  <span className="breakdown-name">{row.label}</span>
                  <span className="breakdown-reason">{row.reason}</span>
                </div>
                <div className="diverging-track" aria-hidden="true">
                  <div className="diverging-half negative">
                    {isNegative && (
                      <div
                        className="diverging-bar is-negative"
                        style={{ width: `${pct}%` }}
                      />
                    )}
                  </div>
                  <div className="diverging-zero" />
                  <div className="diverging-half positive">
                    {isPositive && (
                      <div
                        className="diverging-bar is-positive"
                        style={{ width: `${pct}%` }}
                      />
                    )}
                  </div>
                </div>
                <span
                  className={`breakdown-value ${isNegative ? "is-negative" : isPositive ? "is-positive" : ""}`}
                >
                  {formatSigned(row.value)}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="folio-section" aria-labelledby="outcome-heading">
        <h3 id="outcome-heading">Primary outcome and efficacy</h3>
        <p className="primary-outcome-text">{study.primary_outcome}</p>

        {delta ? (
          <div className="delta-block">
            <div className="delta-bars">
              {delta.test_group_change_pct != null && (
                <div className="delta-bar-row">
                  <span className="delta-bar-label">Test group</span>
                  <div className="delta-track" aria-hidden="true">
                    <div
                      className="delta-fill test"
                      style={{
                        width: `${(Math.abs(delta.test_group_change_pct) / maxDeltaAbs) * 100}%`,
                      }}
                    />
                  </div>
                  <span className="delta-bar-value">
                    {formatPct(delta.test_group_change_pct)}
                  </span>
                </div>
              )}
              {delta.placebo_change_pct != null && (
                <div className="delta-bar-row">
                  <span className="delta-bar-label">Placebo / control</span>
                  <div className="delta-track" aria-hidden="true">
                    <div
                      className="delta-fill placebo"
                      style={{
                        width: `${(Math.abs(delta.placebo_change_pct) / maxDeltaAbs) * 100}%`,
                      }}
                    />
                  </div>
                  <span className="delta-bar-value">
                    {formatPct(delta.placebo_change_pct)}
                  </span>
                </div>
              )}
            </div>

            <dl className="fact-grid compact">
              <div>
                <dt>Net effect</dt>
                <dd>
                  {delta.net_effect_pct != null
                    ? formatPct(delta.net_effect_pct)
                    : "Not reported"}
                </dd>
              </div>
              <div>
                <dt>Effect size</dt>
                <dd>
                  {delta.effect_size != null
                    ? `${delta.effect_size.toFixed(2)}${delta.effect_size_type ? ` (${delta.effect_size_type})` : ""}`
                    : "Not reported"}
                </dd>
              </div>
              <div>
                <dt>p-value</dt>
                <dd>
                  {delta.p_value != null
                    ? formatPValue(delta.p_value)
                    : "Not reported"}
                </dd>
              </div>
              <div>
                <dt>Significance</dt>
                <dd>
                  {delta.is_significant
                    ? "Statistically significant"
                    : "Not significant"}
                </dd>
              </div>
            </dl>
          </div>
        ) : (
          <p className="muted-copy">No quantitative delta efficacy reported.</p>
        )}
      </section>

      <section className="folio-section two-col-section" aria-label="Population and dosage">
        <div>
          <h3>Population</h3>
          <dl className="fact-grid">
            <div>
              <dt>Sample size</dt>
              <dd>{study.sample_size != null ? `n = ${study.sample_size}` : "Not reported"}</dd>
            </div>
            <div>
              <dt>Duration</dt>
              <dd>{study.duration_weeks != null ? `${study.duration_weeks} weeks` : "Not reported"}</dd>
            </div>
            <div>
              <dt>Age range</dt>
              <dd>{population.age_range ?? "Not reported"}</dd>
            </div>
            <div>
              <dt>Sex</dt>
              <dd>{population.sex ? formatLabel(population.sex) : "Not reported"}</dd>
            </div>
            <div>
              <dt>Training status</dt>
              <dd>
                {population.training_status
                  ? formatLabel(population.training_status)
                  : "Not reported"}
              </dd>
            </div>
            <div>
              <dt>Health status</dt>
              <dd>
                {population.health_status
                  ? formatLabel(population.health_status)
                  : "Not reported"}
              </dd>
            </div>
          </dl>
        </div>

        <div>
          <h3>Dosage and protocol</h3>
          {hasDosage ? (
            <dl className="fact-grid">
              <div>
                <dt>Amount</dt>
                <dd>
                  {[study.dosage?.amount, study.dosage?.unit]
                    .filter(Boolean)
                    .join(" ") || "Not reported"}
                </dd>
              </div>
              <div>
                <dt>Protocol</dt>
                <dd>{study.dosage?.protocol ?? "Not reported"}</dd>
              </div>
              <div>
                <dt>Timing</dt>
                <dd>{study.dosage?.timing ?? "Not reported"}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{study.status ? formatLabel(study.status) : "Unclear"}</dd>
              </div>
            </dl>
          ) : (
            <p className="muted-copy">No dosage protocol reported for this study.</p>
          )}
        </div>
      </section>

      <section className="folio-section" aria-labelledby="findings-heading">
        <h3 id="findings-heading">Findings and practical context</h3>
        {study.summary_en && <p className="summary-copy">{study.summary_en}</p>}
        {keyFindings.length > 0 && (
          <ul className="plain-list">
            {keyFindings.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        )}
        {study.practical_note && (
          <div className="practical-note">
            <strong>Practical note:</strong> {study.practical_note}
          </div>
        )}
      </section>

      <section className="folio-section two-col-section" aria-label="Caveats and study flags">
        <div>
          <h3>Caveats</h3>
          {caveats.length > 0 ? (
            <ul className="plain-list caveats-list">
              {caveats.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="muted-copy">No caveats listed.</p>
          )}
        </div>

        <div>
          <h3>Study flags</h3>
          <ul className="flags-list">
            {flags.map((flag) => (
              <li
                key={flag.label}
                className={`flag-item ${flag.active ? "is-flagged" : ""}`}
              >
                <span className="flag-name">{flag.label}</span>
                <span className="flag-note">{flag.note}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </article>
  );
}
