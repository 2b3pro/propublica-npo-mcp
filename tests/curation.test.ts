import { describe, expect, it } from "vitest";

import { summarizeFiling, summarizeOrganization } from "../src/curation.js";
import type { FilingWithData, FilingWithoutData } from "../src/types.js";
import orgFixture from "./fixtures/org-response.json" with { type: "json" };

describe("summarizeFiling", () => {
  it("maps a filing-with-data into the curated shape", () => {
    const filing = orgFixture.filings_with_data[0] as FilingWithData;
    const result = summarizeFiling(filing);

    expect(result).toEqual({
      tax_period: 202206,
      total_revenue: 3500000000,
      total_expenses: 3300000000,
      total_assets: 4200000000,
      net_assets: 1800000000,
      ceo_compensation: 750000,
      employees: 18000,
      source: "https://projects.propublica.org/nonprofits/download-filing?path=2022_red_cross.pdf",
      has_data: true,
    });
  });

  it("returns null rather than undefined for missing data fields", () => {
    const filing = {
      tax_prd: 202006,
      pdf_url: "https://example.org/filing.pdf",
      totrevenue: null,
      totfuncexpns: undefined,
      totassetsend: 3900000000,
      totnetassetend: undefined,
      compnsatncurrofcr: undefined,
      noemplyeesw3cnt: undefined,
    } as FilingWithData;

    expect(summarizeFiling(filing)).toEqual({
      tax_period: 202006,
      total_revenue: null,
      total_expenses: null,
      total_assets: 3900000000,
      net_assets: null,
      ceo_compensation: null,
      employees: null,
      source: "https://example.org/filing.pdf",
      has_data: true,
    });
  });

  it("handles filings without data", () => {
    const filing = orgFixture.filings_without_data[0] as FilingWithoutData;

    expect(summarizeFiling(filing)).toEqual({
      tax_period: 201906,
      total_revenue: null,
      total_expenses: null,
      total_assets: null,
      net_assets: null,
      ceo_compensation: null,
      employees: null,
      source: "https://projects.propublica.org/nonprofits/download-filing?path=2019_red_cross.pdf",
      has_data: false,
    });
  });
});

describe("summarizeOrganization", () => {
  it("returns up to five filings sorted newest-first", () => {
    const summary = summarizeOrganization({
      ...orgFixture,
      filings_without_data: [
        ...orgFixture.filings_without_data,
        { tax_prd: 201806, pdf_url: "https://example.org/2018.pdf" },
        { tax_prd: 201706, pdf_url: "https://example.org/2017.pdf" },
        { tax_prd: 201606, pdf_url: "https://example.org/2016.pdf" },
      ],
    });

    expect(summary.ein).toBe("530196605");
    expect(summary.filings_summary).toHaveLength(5);
    expect(summary.filings_summary.map((filing) => filing.tax_period)).toEqual([
      202206,
      202106,
      202006,
      201906,
      201806,
    ]);
  });
});
