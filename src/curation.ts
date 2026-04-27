import type {
  FilingWithData,
  FilingWithoutData,
  OrganizationResponse,
} from "./types.js";

export interface FilingSummary {
  tax_period: number | null;
  total_revenue: number | null;
  total_expenses: number | null;
  total_assets: number | null;
  net_assets: number | null;
  ceo_compensation: number | null;
  employees: number | null;
  source: string | number | string[] | null;
  has_data: boolean;
}

export interface OrganizationSummary {
  ein: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  ntee_code: string | null;
  ntee_classification: string | null;
  subsection_code: number | null;
  ruling_date: string | null;
  has_filings: boolean;
  filings_summary: FilingSummary[];
}

function filingTaxPeriod(
  filing: FilingWithData | FilingWithoutData,
): number | null {
  return filing.tax_prd ?? filing.tax_prd_yr ?? null;
}

function filingSource(
  filing: FilingWithData | FilingWithoutData,
): string | number | string[] | null {
  return filing.pdf_url ?? filing.formtype ?? null;
}

export function summarizeFiling(
  filing: FilingWithData | FilingWithoutData,
): FilingSummary {
  const withData = filing as FilingWithData;
  const hasData =
    withData.totrevenue !== undefined ||
    withData.totfuncexpns !== undefined ||
    withData.totassetsend !== undefined ||
    withData.totnetassetend !== undefined ||
    withData.compnsatncurrofcr !== undefined ||
    withData.noemplyeesw3cnt !== undefined;

  return {
    tax_period: filingTaxPeriod(filing),
    total_revenue: hasData ? (withData.totrevenue ?? null) : null,
    total_expenses: hasData ? (withData.totfuncexpns ?? null) : null,
    total_assets: hasData ? (withData.totassetsend ?? null) : null,
    net_assets: hasData ? (withData.totnetassetend ?? null) : null,
    ceo_compensation: hasData ? (withData.compnsatncurrofcr ?? null) : null,
    employees: hasData ? (withData.noemplyeesw3cnt ?? null) : null,
    source: filingSource(filing),
    has_data: hasData,
  };
}

function compareTaxPeriods(
  a: FilingWithData | FilingWithoutData,
  b: FilingWithData | FilingWithoutData,
): number {
  return (filingTaxPeriod(b) ?? 0) - (filingTaxPeriod(a) ?? 0);
}

export function summarizeOrganization(
  orgResponse: OrganizationResponse,
): OrganizationSummary {
  const { organization } = orgResponse;
  const filings = [
    ...orgResponse.filings_with_data,
    ...orgResponse.filings_without_data,
  ]
    .sort(compareTaxPeriods)
    .slice(0, 5)
    .map((filing) => summarizeFiling(filing));

  return {
    ein: String(organization.ein).replace(/\D/g, ""),
    name: organization.name,
    address: organization.address ?? null,
    city: organization.city ?? null,
    state: organization.state ?? null,
    zip: organization.zipcode ?? null,
    ntee_code: organization.ntee_code ?? null,
    ntee_classification: organization.classification_codes ?? null,
    subsection_code: organization.subsection_code ?? null,
    ruling_date: organization.ruling_date ?? null,
    has_filings: Boolean(organization.have_filings),
    filings_summary: filings,
  };
}
