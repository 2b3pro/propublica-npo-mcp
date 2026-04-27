export interface SearchOrganizationHit {
  ein: number | string;
  strein?: string;
  name: string;
  sub_name?: string | null;
  city?: string | null;
  state?: string | null;
  ntee_code?: string | null;
  raw_ntee_code?: string | null;
  subseccd?: number | null;
  has_subseccd?: boolean;
  have_filings?: boolean | null;
  have_extracts?: boolean | null;
  have_pdfs?: boolean | null;
  score?: number;
}

export interface SearchResponse {
  total_results: number;
  num_pages: number;
  cur_page: number;
  per_page: number;
  page_offset?: number;
  search_query?: string | null;
  selected_state?: string | null;
  selected_ntee?: string | null;
  selected_code?: string | null;
  organizations: SearchOrganizationHit[];
}

export interface OrganizationMeta {
  ein: number | string;
  strein?: string;
  name: string;
  sub_name?: string | null;
  careofname?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zipcode?: string | null;
  exemption_number?: number | null;
  subsection_code?: number | null;
  classification_codes?: string | null;
  ruling_date?: string | null;
  deductibility_code?: number | null;
  foundation_code?: number | null;
  activity_codes?: string | null;
  organization_code?: number | null;
  exempt_organization_status_code?: number | null;
  tax_period?: number | null;
  asset_code?: number | null;
  income_code?: number | null;
  filing_req_code?: number | null;
  pf_filing_req_code?: number | null;
  accounting_period?: number | null;
  asset_amount?: number | null;
  income_amount?: number | null;
  revenue_amount?: number | null;
  ntee_code?: string | null;
  sort_name?: string | null;
  data_source?: string | null;
  have_filings?: boolean | null;
  have_extracts?: boolean | null;
  have_pdfs?: boolean | null;
  latest_object_id?: string | null;
}

export interface FilingWithData {
  tax_prd?: number | null;
  tax_prd_yr?: number | null;
  formtype?: number | null | string;
  pdf_url?: string | null;
  updated?: string | null;
  totrevenue?: number | null;
  totfuncexpns?: number | null;
  totassetsend?: number | null;
  totnetassetend?: number | null;
  compnsatncurrofcr?: number | null;
  noemplyeesw3cnt?: number | null;
  [key: string]: unknown;
}

export interface FilingWithoutData {
  tax_prd?: number | null;
  tax_prd_yr?: number | null;
  formtype?: number | null | string;
  pdf_url?: string | null;
  updated?: string | null;
  [key: string]: unknown;
}

export interface OrganizationResponse {
  organization: OrganizationMeta;
  filings_with_data: FilingWithData[];
  filings_without_data: FilingWithoutData[];
  data_source?: string | null;
  api_version?: string | null;
}

export interface SearchParams {
  query: string;
  state?: string;
  ntee_category?: number;
  c_code?: number;
  page?: number;
}
