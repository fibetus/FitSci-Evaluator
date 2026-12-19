import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { SAMPLE_STUDIES } from "./utils/sampleStudies";

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("FitSci Evidence workbench", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("renders studies, inspector breakdown, delta, and preprint flag from flags.is_preprint", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.startsWith("/healthz")) return Promise.resolve(mockJsonResponse({ status: "ok" }));
      if (url.startsWith("/api/v1/studies")) {
        return Promise.resolve(
          mockJsonResponse({
            items: SAMPLE_STUDIES,
            count: SAMPLE_STUDIES.length,
            limit: 100,
            offset: 0,
          }),
        );
      }
      return Promise.resolve(mockJsonResponse({ detail: "Not found" }, 404));
    });

    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      const filtersRegion = screen.getByRole("region", {
        name: "Study filters and summary",
      });
      expect(within(filtersRegion).getByText(/Showing/i)).toHaveTextContent(
        "Showing 4 of 4 studies",
      );
    });

    // Check first study selected and all 7 methodology breakdown rows rendered
    const inspector = screen.getByRole("article", { name: "Study evidence inspector" });
    expect(within(inspector).getByText("14")).toBeInTheDocument();
    expect(within(inspector).getByText("100")).toBeInTheDocument();
    const breakdownSection = within(inspector).getByRole("region", {
      name: "Methodology breakdown",
    });
    expect(within(breakdownSection).getByText("Study type")).toBeInTheDocument();
    expect(within(breakdownSection).getByText("Population")).toBeInTheDocument();
    expect(within(breakdownSection).getByText("Sample size")).toBeInTheDocument();
    expect(within(breakdownSection).getByText("Recency")).toBeInTheDocument();
    expect(within(breakdownSection).getByText("Impact factor")).toBeInTheDocument();
    expect(within(breakdownSection).getByText("Methodology")).toBeInTheDocument();
    expect(within(breakdownSection).getByText("Bias adjustments")).toBeInTheDocument();
    expect(within(inspector).getByText("Raw component sum +15, clamped to 0–14 scale.")).toBeInTheDocument();
    expect(within(inspector).getByText("+4.8%")).toBeInTheDocument();
    expect(within(inspector).getByText("+2.9%")).toBeInTheDocument();
    expect(within(inspector).getByText("0.002")).toBeInTheDocument();
    expect(
      within(inspector).getByRole("link", { name: "Open on PubMed Central" }),
    ).toHaveAttribute("href", SAMPLE_STUDIES[0]!.pmc_url);

    // Select preprint study (PMC9990003) and verify flag wording
    await user.click(screen.getByRole("button", { name: /cold-water immersion/i }));
    const updatedInspector = screen.getByRole("article", {
      name: "Study evidence inspector",
    });
    expect(within(updatedInspector).getByText("Not yet peer reviewed")).toBeInTheDocument();

    // Verify X-Request-ID header attached to API requests
    const studiesCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).startsWith("/api/v1/studies"),
    );
    expect(studiesCall).toBeDefined();
    const headers = new Headers(studiesCall?.[1]?.headers);
    expect(headers.get("X-Request-ID")).toBeTruthy();
  });

  it("filters studies and reconciles counts, allowing reset at zero matches", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.startsWith("/healthz")) return Promise.resolve(mockJsonResponse({ status: "ok" }));
      if (url.startsWith("/api/v1/studies")) {
        const parsed = new URL(url, "http://localhost");
        const topic = parsed.searchParams.get("topic");
        const items = topic
          ? SAMPLE_STUDIES.filter((study) => study.topic === topic)
          : SAMPLE_STUDIES;
        return Promise.resolve(
          mockJsonResponse({
            items,
            count: SAMPLE_STUDIES.length,
            limit: 100,
            offset: 0,
          }),
        );
      }
      return Promise.resolve(mockJsonResponse({ detail: "Not found" }, 404));
    });

    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      const filtersRegion = screen.getByRole("region", {
        name: "Study filters and summary",
      });
      expect(within(filtersRegion).getByText(/Showing/i)).toHaveTextContent(
        "Showing 4 of 4 studies",
      );
    });

    await user.selectOptions(screen.getByLabelText("Topic"), "peptides");

    await waitFor(() => {
      expect(screen.getByText("No studies match these filters")).toBeInTheDocument();
    });
    expect(screen.getByText(/Showing/i)).toHaveTextContent("Showing 0 of 4 studies");

    const emptyPanel = screen.getByText("No studies match these filters").closest("section");
    expect(emptyPanel).not.toBeNull();
    await user.click(within(emptyPanel!).getByRole("button", { name: "Reset filters" }));

    await waitFor(() => {
      const filtersRegion = screen.getByRole("region", {
        name: "Study filters and summary",
      });
      expect(within(filtersRegion).getByText(/Showing/i)).toHaveTextContent(
        "Showing 4 of 4 studies",
      );
    });
  });

  it("validates PMCID client-side, submits evaluation, polls job, and opens study", async () => {
    const newStudy = SAMPLE_STUDIES[1]!;
    let jobPollCount = 0;

    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url.startsWith("/healthz")) return Promise.resolve(mockJsonResponse({ status: "ok" }));
      if (url.startsWith("/api/v1/studies/PMC9990002")) {
        return Promise.resolve(mockJsonResponse(newStudy));
      }
      if (url.startsWith("/api/v1/studies")) {
        const items = jobPollCount >= 2 ? [newStudy, SAMPLE_STUDIES[0]!] : [SAMPLE_STUDIES[0]!];
        return Promise.resolve(
          mockJsonResponse({ items, count: items.length, limit: 100, offset: 0 }),
        );
      }
      if (url === "/api/v1/evaluate" && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ pmc_id: "PMC9990002" });
        return Promise.resolve(
          mockJsonResponse(
            { job_id: "job-123", status_url: "/api/v1/jobs/job-123" },
            202,
          ),
        );
      }
      if (url === "/api/v1/jobs/job-123") {
        jobPollCount += 1;
        if (jobPollCount === 1) {
          return Promise.resolve(
            mockJsonResponse({
              job_id: "job-123",
              pmc_id: "PMC9990002",
              status: "running",
            }),
          );
        }
        return Promise.resolve(
          mockJsonResponse({
            job_id: "job-123",
            pmc_id: "PMC9990002",
            status: "succeeded",
            study: newStudy,
          }),
        );
      }
      return Promise.resolve(mockJsonResponse({ detail: "Not found" }, 404));
    });

    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      const filtersRegion = screen.getByRole("region", {
        name: "Study filters and summary",
      });
      expect(within(filtersRegion).getByText(/Showing/i)).toHaveTextContent(
        "Showing 1 of 1 study",
      );
    });

    // Invalid PMCID shows inline error without calling POST
    await user.type(screen.getByLabelText("PubMed Central ID"), "bad-id");
    await user.click(screen.getByRole("button", { name: "Evaluate study" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/PMC4022420/i);
    expect(fetchMock.mock.calls.some((c) => c[0] === "/api/v1/evaluate")).toBe(false);

    // Numeric PMCID normalized to PMC9990002 and polled to completion
    const pmcInput = screen.getByLabelText("PubMed Central ID");
    await user.clear(pmcInput);
    await user.type(pmcInput, "9990002");
    await user.click(screen.getByRole("button", { name: "Evaluate study" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("evaluating methodology");
    });

    await waitFor(
      () => {
        expect(screen.getByRole("status")).toHaveTextContent("evaluation complete");
      },
      { timeout: 3000 },
    );

    await user.click(screen.getByRole("button", { name: "Open study" }));
    const inspector = screen.getByRole("article", { name: "Study evidence inspector" });
    expect(within(inspector).getByText("PMC9990002")).toBeInTheDocument();
  });

  it("shows error banner with Retry CTA on API failure and recovers on retry", async () => {
    let attempts = 0;
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.startsWith("/healthz")) return Promise.resolve(mockJsonResponse({ ok: false }, 503));
      if (url.startsWith("/api/v1/studies")) {
        attempts += 1;
        if (attempts === 1) {
          return Promise.resolve(mockJsonResponse({ detail: "Database unavailable" }, 503));
        }
        return Promise.resolve(
          mockJsonResponse({
            items: [SAMPLE_STUDIES[0]!],
            count: 1,
            limit: 100,
            offset: 0,
          }),
        );
      }
      return Promise.resolve(mockJsonResponse({ detail: "Not found" }, 404));
    });

    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("HTTP 503: Database unavailable");
    });

    await user.click(screen.getByRole("button", { name: "Retry loading studies" }));

    await waitFor(() => {
      const filtersRegion = screen.getByRole("region", {
        name: "Study filters and summary",
      });
      expect(within(filtersRegion).getByText(/Showing/i)).toHaveTextContent(
        "Showing 1 of 1 study",
      );
    });
  });
});
