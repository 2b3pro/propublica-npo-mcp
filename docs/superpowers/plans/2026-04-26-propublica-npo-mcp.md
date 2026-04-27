# ProPublica Nonprofit Explorer MCP — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a TypeScript MCP server exposing four tools (`search_nonprofits`, `get_organization`, `list_organization_filings`, `compare_nonprofits`) backed by the ProPublica Nonprofit Explorer API, with curated default output, in-memory LRU caching, and stdio transport.

**Architecture:** Thin tool handlers → `ProPublicaClient` (fetch + LRU cache + typed errors) → pure-function curators in `curation.ts`. No business logic in handlers; curation is the only place real logic lives.

**Tech Stack:** TypeScript, Node ≥ 20 (native `fetch` + `AbortController`), `@modelcontextprotocol/sdk`, `zod`, `lru-cache`, `vitest`, `tsx`.

**Spec:** `docs/superpowers/specs/2026-04-26-propublica-npo-mcp-design.md`

## Status Update

**Last updated:** 2026-04-26

**Overall status:** Implementation complete; verification complete; commit checkpoints still open.

| Area | Status | Notes |
|---|---|---|
| Task 1: Scaffold project | Complete | `git init`, dependency install, and TS config completed |
| Task 2: ProPublica response types | Complete | `src/types.ts` created and typechecked |
| Task 3: Test fixtures | Complete | Search and organization fixtures added |
| Task 4: `summarizeFiling` | Complete | Implemented with unit coverage |
| Task 5: `summarizeOrganization` | Complete | Implemented with unit coverage |
| Task 6: Client errors + EIN normalization | Complete | Implemented and covered in tests |
| Task 7: Client fetch/cache/error mapping | Complete | Retry, timeout, cache, and error mapping implemented |
| Task 8: `search_nonprofits` | Complete | Implemented as MCP tool module |
| Task 9: `get_organization` | Complete | Implemented as MCP tool module |
| Task 10: `list_organization_filings` | Complete | Implemented as MCP tool module |
| Task 11: `compare_nonprofits` | Complete | Implemented with per-EIN partial failure handling |
| Task 12: Server boot | Complete | Boots over stdio; observed stderr `propublica-npo-mcp running on stdio` |
| Task 13: Smoke script | Complete | Live API verified; fixed real URL-joining bug discovered during smoke run |
| Task 14: README | Complete | Install, config, tool reference, and dev commands documented |
| Final verification | Complete except final commit | `npm test`, `npm run typecheck`, `npm run smoke`, and `npm start` all passed |

**Open items:**
- Original per-task `git commit` checkpoints were not performed.
- Final cleanup commit was not performed.

---

## File Map

| Path | Responsibility |
|---|---|
| `package.json` | npm config, scripts, deps |
| `tsconfig.json` | TS config (strict, ESM, Node20 target) |
| `.gitignore` | node_modules, dist, .env, coverage |
| `README.md` | install / run / config / tool reference |
| `src/index.ts` | MCP server boot; tool registration; stdio transport |
| `src/client.ts` | `ProPublicaClient` (fetch + LRU + errors) |
| `src/curation.ts` | `summarizeFiling`, `summarizeOrganization` (pure) |
| `src/types.ts` | ProPublica API response types (handwritten) |
| `src/tools/search-nonprofits.ts` | `{ name, description, inputSchema, handler }` |
| `src/tools/get-organization.ts` | same shape |
| `src/tools/list-organization-filings.ts` | same shape |
| `src/tools/compare-nonprofits.ts` | same shape |
| `tests/curation.test.ts` | unit tests for curators |
| `tests/client.test.ts` | unit tests for client (mocked fetch) |
| `tests/fixtures/search-response.json` | trimmed real ProPublica search response |
| `tests/fixtures/org-response.json` | trimmed real ProPublica org response |
| `scripts/smoke.ts` | live-API sanity check |

---

## Task 1: Scaffold project (deps, configs, git)

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.gitignore`

- [ ] **Step 1: Init git repo**

Run from `propublic-npo-mcp/`:
```bash
git init
```
Expected: `Initialized empty Git repository in .../propublic-npo-mcp/.git/`

- [ ] **Step 2: Create `.gitignore`**

```gitignore
node_modules/
dist/
coverage/
.env
.env.local
*.log
.DS_Store
```

- [ ] **Step 3: Create `package.json`**

```json
{
  "name": "propublica-npo-mcp",
  "version": "0.1.0",
  "description": "MCP server exposing the ProPublica Nonprofit Explorer API",
  "type": "module",
  "engines": {
    "node": ">=20.0.0"
  },
  "bin": {
    "propublica-npo-mcp": "./src/index.ts"
  },
  "scripts": {
    "start": "tsx src/index.ts",
    "dev": "tsx watch src/index.ts",
    "test": "vitest run",
    "test:watch": "vitest",
    "smoke": "tsx scripts/smoke.ts",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "^1.0.0",
    "lru-cache": "^11.0.0",
    "zod": "^3.23.0"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "tsx": "^4.0.0",
    "typescript": "^5.4.0",
    "vitest": "^2.0.0"
  }
}
```

- [ ] **Step 4: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "lib": ["ES2022"],
    "types": ["node"]
  },
  "include": ["src/**/*", "tests/**/*", "scripts/**/*"]
}
```

- [ ] **Step 5: Install dependencies**

Run:
```bash
npm install
```
Expected: `added N packages` with no errors. `node_modules/` and `package-lock.json` exist.

- [ ] **Step 6: Verify TypeScript compiles**

Run:
```bash
npm run typecheck
```
Expected: no output (success). If `src/` doesn't exist yet, the include glob is empty and tsc is happy.

- [ ] **Step 7: Commit**

```bash
git add package.json tsconfig.json .gitignore package-lock.json
git commit -m "chore: scaffold project with TS + MCP SDK + zod + lru-cache + vitest"
```

---

## Task 2: ProPublica response types

**Files:**
- Create: `src/types.ts`

- [ ] **Step 1: Create types file**

`src/types.ts`:
```typescript
// Narrow, handwritten types for the ProPublica Nonprofit Explorer API.
// These cover only the fields we read. Unknown fields are preserved by the
// permissive `[key: string]: unknown` index signatures on filing objects.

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

// Filings are wide and inconsistent. We use an index signature for fields we
// don't enumerate and let the curator pick what it needs.
export interface FilingWithData {
  tax_prd?: number | null;
  tax_prd_yr?: number | null;
  formtype?: number | null;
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
  formtype?: number | null;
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
```

- [ ] **Step 2: Verify TypeScript accepts it**

Run:
```bash
npm run typecheck
```
Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add src/types.ts
git commit -m "feat: add ProPublica API response types"
```

---

## Task 3: Test fixtures

**Files:**
- Create: `tests/fixtures/search-response.json`
- Create: `tests/fixtures/org-response.json`

These are trimmed but real-shape ProPublica responses, used by both `curation.test.ts` and `client.test.ts`.

- [ ] **Step 1: Create search fixture**

`tests/fixtures/search-response.json`:
```json
{
  "total_results": 2,
  "num_pages": 1,
  "cur_page": 0,
  "per_page": 100,
  "search_query": "red cross",
  "selected_state": null,
  "selected_ntee": null,
  "selected_code": null,
  "organizations": [
    {
      "ein": 530196605,
      "strein": "53-0196605",
      "name": "AMERICAN NATIONAL RED CROSS",
      "sub_name": null,
      "city": "WASHINGTON",
      "state": "DC",
      "ntee_code": "M20",
      "raw_ntee_code": "M20",
      "subseccd": 3,
      "has_subseccd": true,
      "have_filings": true,
      "have_extracts": true,
      "have_pdfs": true,
      "score": 19.83
    },
    {
      "ein": 941170304,
      "strein": "94-1170304",
      "name": "AMERICAN RED CROSS BAY AREA CHAPTER",
      "sub_name": null,
      "city": "OAKLAND",
      "state": "CA",
      "ntee_code": "M20",
      "subseccd": 3,
      "has_subseccd": true,
      "have_filings": true,
      "score": 12.45
    }
  ]
}
```

- [ ] **Step 2: Create org fixture**

`tests/fixtures/org-response.json`:
```json
{
  "organization": {
    "ein": 530196605,
    "strein": "53-0196605",
    "name": "AMERICAN NATIONAL RED CROSS",
    "address": "431 18TH ST NW",
    "city": "WASHINGTON",
    "state": "DC",
    "zipcode": "20006-5310",
    "subsection_code": 3,
    "ruling_date": "1938-03-01",
    "ntee_code": "M20",
    "classification_codes": "1000",
    "have_filings": true,
    "have_pdfs": true
  },
  "filings_with_data": [
    {
      "tax_prd": 202206,
      "tax_prd_yr": 2022,
      "formtype": 0,
      "pdf_url": "https://projects.propublica.org/nonprofits/download-filing?path=2022_red_cross.pdf",
      "totrevenue": 3500000000,
      "totfuncexpns": 3300000000,
      "totassetsend": 4200000000,
      "totnetassetend": 1800000000,
      "compnsatncurrofcr": 750000,
      "noemplyeesw3cnt": 18000
    },
    {
      "tax_prd": 202106,
      "tax_prd_yr": 2021,
      "formtype": 0,
      "pdf_url": "https://projects.propublica.org/nonprofits/download-filing?path=2021_red_cross.pdf",
      "totrevenue": 3200000000,
      "totfuncexpns": 3100000000,
      "totassetsend": 4000000000,
      "totnetassetend": 1700000000,
      "compnsatncurrofcr": 720000,
      "noemplyeesw3cnt": 17500
    },
    {
      "tax_prd": 202006,
      "tax_prd_yr": 2020,
      "formtype": 0,
      "pdf_url": "https://projects.propublica.org/nonprofits/download-filing?path=2020_red_cross.pdf",
      "totrevenue": null,
      "totfuncexpns": 3000000000,
      "totassetsend": 3900000000,
      "totnetassetend": null,
      "compnsatncurrofcr": 700000,
      "noemplyeesw3cnt": 17000
    }
  ],
  "filings_without_data": [
    {
      "tax_prd": 201906,
      "tax_prd_yr": 2019,
      "formtype": 0,
      "pdf_url": "https://projects.propublica.org/nonprofits/download-filing?path=2019_red_cross.pdf"
    }
  ],
  "data_source": "IRS Form 990 data",
  "api_version": "2"
}
```

- [ ] **Step 3: Commit**

```bash
git add tests/fixtures/
git commit -m "test: add ProPublica search + org response fixtures"
```

---

## Task 4: Curation — `summarizeFiling` (TDD)

**Files:**
- Create: `tests/curation.test.ts`
- Create: `src/curation.ts`

- [ ] **Step 1: Write failing test for normal filing**

`tests/curation.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import orgFixture from "./fixtures/org-response.json" with { type: "json" };
import { summarizeFiling } from "../src/curation.js";
import type { FilingWithData, FilingWithoutData } from "../src/types.js";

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
});
```

- [ ] **Step 2: Run test to confirm it fails**

```bash
npm test
```
Expected: FAIL — `Cannot find module '../src/curation.js'` or similar.

- [ ] **Step 3: Implement minimal `summarizeFiling`**

`src/curation.ts`:
```typescript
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
  source: string | null;
  has_data: boolean;
}

export function summarizeFiling(
  filing: FilingWithData | FilingWithoutData,
): FilingSummary {
  const f = filing as FilingWithData;
  const hasData =
    f.totrevenue !== undefined ||
    f.totfuncexpns !== undefined ||
    f.totassetsend !== undefined;
  return {
    tax_period: f.tax_prd ?? f.tax_prd_yr ?? null,
    total_revenue: hasData ? (f.totrevenue ?? null) : null,
    total_expenses: hasData ? (f.totfuncexpns ?? null) : null,
    total_assets: hasData ? (f.totassetsend ?? null) : null,
    net_assets: hasData ? (f.totnetassetend ?? null) : null,
    ceo_compensation: hasData ? (f.compnsatncurrofcr ?? null) : null,
    employees: hasData ? (f.noemplyeesw3cnt ?? null) : null,
    source: f.pdf_url ?? null,
    has_data: hasData,
  };
}
```

- [ ] **Step 4: Run test to confirm it passes**

```bash
npm test
```
Expected: PASS (1 test).

- [ ] **Step 5: Add test for missing fields (null safety)**

Append to `tests/curation.test.ts` inside the `describe("summarizeFiling", ...)` block:
```typescript
  it("returns null (not undefined) for missing fields", () => {
    const filing = orgFixture.filings_with_data[2] as FilingWithData;
    const result = summarizeFiling(filing);
    expect(result.total_revenue).toBeNull();
    expect(result.net_assets).toBeNull();
    expect(result.total_expenses).toBe(3000000000);
  });

  it("handles a filing-without-data", () => {
    const filing = orgFixture.filings_without_data[0] as FilingWithoutData;
    const result = summarizeFiling(filing);
    expect(result).toEqual({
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
```

- [ ] **Step 6: Run all tests**

```bash
npm test
```
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add src/curation.ts tests/curation.test.ts
git commit -m "feat: add summarizeFiling curator with TDD coverage"
```

---

## Task 5: Curation — `summarizeOrganization` (TDD)

**Files:**
- Modify: `tests/curation.test.ts`
- Modify: `src/curation.ts`

- [ ] **Step 1: Write failing test**

Append to `tests/curation.test.ts`:
```typescript
import { summarizeOrganization } from "../src/curation.js";
import type { OrganizationResponse } from "../src/types.js";

describe("summarizeOrganization", () => {
  it("flattens org metadata and summarizes the most recent 5 filings sorted desc", () => {
    const result = summarizeOrganization(orgFixture as unknown as OrganizationResponse);
    expect(result.ein).toBe("530196605");
    expect(result.name).toBe("AMERICAN NATIONAL RED CROSS");
    expect(result.city).toBe("WASHINGTON");
    expect(result.state).toBe("DC");
    expect(result.ntee_code).toBe("M20");
    expect(result.subsection_code).toBe(3);
    expect(result.has_filings).toBe(true);
    expect(result.filings_summary).toHaveLength(4);
    expect(result.filings_summary[0].tax_period).toBe(202206);
    expect(result.filings_summary[1].tax_period).toBe(202106);
    expect(result.filings_summary[2].tax_period).toBe(202006);
    expect(result.filings_summary[3].tax_period).toBe(201906);
    expect(result.filings_summary[3].has_data).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to confirm it fails**

```bash
npm test
```
Expected: FAIL — `summarizeOrganization is not a function` or similar.

- [ ] **Step 3: Implement `summarizeOrganization`**

Append to `src/curation.ts`:
```typescript
export interface OrganizationSummary {
  ein: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  ntee_code: string | null;
  subsection_code: number | null;
  ruling_date: string | null;
  has_filings: boolean;
  filings_summary: FilingSummary[];
}

export function summarizeOrganization(
  response: OrganizationResponse,
): OrganizationSummary {
  const org = response.organization;
  const all: (FilingWithData | FilingWithoutData)[] = [
    ...(response.filings_with_data ?? []),
    ...(response.filings_without_data ?? []),
  ];
  const summaries = all
    .map(summarizeFiling)
    .sort((a, b) => (b.tax_period ?? 0) - (a.tax_period ?? 0))
    .slice(0, 5);
  return {
    ein: String(org.ein),
    name: org.name,
    address: org.address ?? null,
    city: org.city ?? null,
    state: org.state ?? null,
    zip: org.zipcode ?? null,
    ntee_code: org.ntee_code ?? null,
    subsection_code: org.subsection_code ?? null,
    ruling_date: org.ruling_date ?? null,
    has_filings: org.have_filings === true,
    filings_summary: summaries,
  };
}
```

- [ ] **Step 4: Run all tests**

```bash
npm test
```
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/curation.ts tests/curation.test.ts
git commit -m "feat: add summarizeOrganization curator"
```

---

## Task 6: Client — error classes + EIN normalization (TDD)

**Files:**
- Create: `src/client.ts`
- Create: `tests/client.test.ts`

- [ ] **Step 1: Write failing tests for `normalizeEin`**

`tests/client.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import {
  normalizeEin,
  ProPublicaInputError,
} from "../src/client.js";

describe("normalizeEin", () => {
  it("strips dashes and whitespace", () => {
    expect(normalizeEin("53-0196605")).toBe("530196605");
    expect(normalizeEin(" 530196605 ")).toBe("530196605");
    expect(normalizeEin("53 01 96605")).toBe("530196605");
  });

  it("accepts already-clean EINs", () => {
    expect(normalizeEin("530196605")).toBe("530196605");
  });

  it("throws ProPublicaInputError for non-9-digit input", () => {
    expect(() => normalizeEin("123")).toThrow(ProPublicaInputError);
    expect(() => normalizeEin("1234567890")).toThrow(ProPublicaInputError);
    expect(() => normalizeEin("abcdefghi")).toThrow(ProPublicaInputError);
    expect(() => normalizeEin("")).toThrow(ProPublicaInputError);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npm test
```
Expected: FAIL — `Cannot find module '../src/client.js'`.

- [ ] **Step 3: Create initial `src/client.ts` with errors + normalizer**

`src/client.ts`:
```typescript
export class ProPublicaInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProPublicaInputError";
  }
}

export class ProPublicaNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProPublicaNotFoundError";
  }
}

export class ProPublicaApiError extends Error {
  readonly status: number;
  readonly body: string;
  constructor(status: number, body: string, message: string) {
    super(message);
    this.name = "ProPublicaApiError";
    this.status = status;
    this.body = body;
  }
}

export function normalizeEin(input: string): string {
  const digits = (input ?? "").replace(/\D/g, "");
  if (digits.length !== 9) {
    throw new ProPublicaInputError(
      `Invalid EIN "${input}": must be 9 digits (with or without dash). Got ${digits.length} digits.`,
    );
  }
  return digits;
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
npm test
```
Expected: PASS (7 tests total: 4 curation + 3 normalizer).

- [ ] **Step 5: Commit**

```bash
git add src/client.ts tests/client.test.ts
git commit -m "feat: add ProPublicaClient error classes and EIN normalizer"
```

---

## Task 7: Client — fetch + cache + error mapping (TDD)

**Files:**
- Modify: `src/client.ts`
- Modify: `tests/client.test.ts`

- [ ] **Step 1: Write failing tests for the client**

Append to `tests/client.test.ts`:
```typescript
import { afterEach, beforeEach, vi } from "vitest";
import {
  ProPublicaClient,
  ProPublicaApiError,
  ProPublicaNotFoundError,
} from "../src/client.js";
import searchFixture from "./fixtures/search-response.json" with { type: "json" };
import orgFixture from "./fixtures/org-response.json" with { type: "json" };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("ProPublicaClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("search() builds the right URL and returns the parsed body", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));
    const client = new ProPublicaClient();
    const result = await client.search({ query: "red cross", state: "CA", page: 1 });
    expect(result.total_results).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain("https://projects.propublica.org/nonprofits/api/v2/search.json");
    expect(url).toContain("q=red+cross");
    expect(url).toContain("state%5Bid%5D=CA");
    expect(url).toContain("page=1");
  });

  it("search() caches identical calls", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(searchFixture));
    const client = new ProPublicaClient();
    await client.search({ query: "red cross" });
    await client.search({ query: "red cross" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("getOrganization() normalizes EIN and returns org payload", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(orgFixture));
    const client = new ProPublicaClient();
    const result = await client.getOrganization("53-0196605");
    expect(result.organization.name).toBe("AMERICAN NATIONAL RED CROSS");
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain("/organizations/530196605.json");
  });

  it("getOrganization() caches by normalized EIN", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(orgFixture));
    const client = new ProPublicaClient();
    await client.getOrganization("53-0196605");
    await client.getOrganization("530196605");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("getOrganization() throws ProPublicaNotFoundError on 404", async () => {
    fetchMock.mockResolvedValueOnce(new Response("not found", { status: 404 }));
    const client = new ProPublicaClient();
    await expect(client.getOrganization("999999999")).rejects.toBeInstanceOf(
      ProPublicaNotFoundError,
    );
  });

  it("retries once on 500 then throws ProPublicaApiError if still failing", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("server error", { status: 500 }))
      .mockResolvedValueOnce(new Response("server error", { status: 500 }));
    const client = new ProPublicaClient();
    await expect(client.search({ query: "x" })).rejects.toBeInstanceOf(
      ProPublicaApiError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("recovers if the retry succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("server error", { status: 500 }))
      .mockResolvedValueOnce(jsonResponse(searchFixture));
    const client = new ProPublicaClient();
    const result = await client.search({ query: "x" });
    expect(result.total_results).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
npm test
```
Expected: FAIL — `ProPublicaClient is not a constructor` or similar.

- [ ] **Step 3: Implement the client**

Append to `src/client.ts`:
```typescript
import { LRUCache } from "lru-cache";
import type {
  OrganizationResponse,
  SearchParams,
  SearchResponse,
} from "./types.js";

const BASE_URL = "https://projects.propublica.org/nonprofits/api/v2";
const DEFAULT_TIMEOUT_MS = 15_000;
const RETRY_BACKOFF_MS = 500;

export interface ProPublicaClientOptions {
  baseUrl?: string;
  cacheMax?: number;
  cacheTtlMs?: number;
  timeoutMs?: number;
}

export class ProPublicaClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly cache: LRUCache<string, unknown>;

  constructor(options: ProPublicaClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? BASE_URL;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.cache = new LRUCache<string, unknown>({
      max: options.cacheMax ?? 100,
      ttl: options.cacheTtlMs ?? 60 * 60 * 1000,
    });
  }

  async search(params: SearchParams): Promise<SearchResponse> {
    const key = `search:${this.canonicalize(params)}`;
    const cached = this.cache.get(key) as SearchResponse | undefined;
    if (cached) return cached;
    const url = this.buildSearchUrl(params);
    const body = await this.fetchJson<SearchResponse>(url);
    this.cache.set(key, body);
    return body;
  }

  async getOrganization(ein: string): Promise<OrganizationResponse> {
    const normalized = normalizeEin(ein);
    const key = `org:${normalized}`;
    const cached = this.cache.get(key) as OrganizationResponse | undefined;
    if (cached) return cached;
    const url = `${this.baseUrl}/organizations/${normalized}.json`;
    const body = await this.fetchJson<OrganizationResponse>(url);
    this.cache.set(key, body);
    return body;
  }

  private buildSearchUrl(params: SearchParams): string {
    const url = new URL(`${this.baseUrl}/search.json`);
    url.searchParams.set("q", params.query);
    if (params.state) url.searchParams.set("state[id]", params.state);
    if (typeof params.ntee_category === "number") {
      url.searchParams.set("ntee[id]", String(params.ntee_category));
    }
    if (typeof params.c_code === "number") {
      url.searchParams.set("c_code[id]", String(params.c_code));
    }
    if (typeof params.page === "number") {
      url.searchParams.set("page", String(params.page));
    }
    return url.toString();
  }

  private canonicalize(params: SearchParams): string {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(params).sort()) {
      sorted[k] = (params as Record<string, unknown>)[k];
    }
    return JSON.stringify(sorted);
  }

  private async fetchJson<T>(url: string): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS));
      }
      try {
        const response = await this.doFetch(url);
        if (response.ok) {
          return (await response.json()) as T;
        }
        if (response.status === 404) {
          throw new ProPublicaNotFoundError(
            `ProPublica resource not found: ${url}`,
          );
        }
        const body = await response.text().catch(() => "");
        if (response.status >= 500 && attempt === 0) {
          lastError = new ProPublicaApiError(
            response.status,
            body,
            `ProPublica API error ${response.status}`,
          );
          continue;
        }
        throw new ProPublicaApiError(
          response.status,
          body,
          `ProPublica API error ${response.status}`,
        );
      } catch (err) {
        if (err instanceof ProPublicaNotFoundError) throw err;
        if (err instanceof ProPublicaApiError && err.status < 500) throw err;
        lastError = err;
        if (attempt === 1) {
          if (err instanceof ProPublicaApiError) throw err;
          throw new ProPublicaApiError(
            0,
            "",
            `Network error contacting ProPublica: ${(err as Error).message}`,
          );
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new ProPublicaApiError(0, "", "Unknown error contacting ProPublica");
  }

  private async doFetch(url: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }
}
```

- [ ] **Step 4: Run all tests**

```bash
npm test
```
Expected: PASS (all 11+ tests).

- [ ] **Step 5: Typecheck**

```bash
npm run typecheck
```
Expected: no output (success).

- [ ] **Step 6: Commit**

```bash
git add src/client.ts tests/client.test.ts
git commit -m "feat: implement ProPublicaClient with LRU cache, retry, and error mapping"
```

---

## Task 8: Tool — `search_nonprofits`

**Files:**
- Create: `src/tools/search-nonprofits.ts`

- [ ] **Step 1: Implement the tool module**

`src/tools/search-nonprofits.ts`:
```typescript
import { z } from "zod";
import type { ProPublicaClient } from "../client.js";

export const searchNonprofitsSchema = {
  query: z.string().min(1).describe("Name or keyword to search for"),
  state: z
    .string()
    .length(2)
    .toUpperCase()
    .optional()
    .describe("2-letter US state code (e.g., 'CA')"),
  ntee_category: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .describe(
      "NTEE major category: 1=Arts/Culture/Humanities, 2=Education, 3=Environment/Animals, 4=Health, 5=Human Services, 6=International/Foreign Affairs, 7=Public/Societal Benefit, 8=Religion-Related, 9=Mutual/Membership Benefit, 10=Unknown",
    ),
  c_code: z
    .number()
    .int()
    .optional()
    .describe(
      "501(c) subtype: 3=charity, 4=social welfare, 5=labor org, 6=trade assoc, 7=social/recreation club, etc.",
    ),
  page: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Page number (0-indexed); ProPublica returns 100 per page"),
};

export const searchNonprofitsToolDef = {
  name: "search_nonprofits",
  description:
    "Search US nonprofits in the ProPublica Nonprofit Explorer database by name or keyword, with optional filters for state, NTEE major category, and 501(c) subtype. Returns a paginated list of matching organizations.",
};

export function makeSearchNonprofitsHandler(client: ProPublicaClient) {
  return async (args: {
    query: string;
    state?: string;
    ntee_category?: number;
    c_code?: number;
    page?: number;
  }) => {
    const response = await client.search(args);
    const result = {
      total_results: response.total_results,
      num_pages: response.num_pages,
      current_page: response.cur_page,
      organizations: response.organizations.map((o) => ({
        ein: String(o.ein).padStart(9, "0"),
        name: o.name,
        city: o.city ?? null,
        state: o.state ?? null,
        ntee_code: o.ntee_code ?? null,
        subseccd: o.subseccd ?? null,
        score: o.score ?? null,
      })),
    };
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  };
}
```

- [ ] **Step 2: Typecheck**

```bash
npm run typecheck
```
Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add src/tools/search-nonprofits.ts
git commit -m "feat: add search_nonprofits tool"
```

---

## Task 9: Tool — `get_organization`

**Files:**
- Create: `src/tools/get-organization.ts`

- [ ] **Step 1: Implement the tool module**

`src/tools/get-organization.ts`:
```typescript
import { z } from "zod";
import type { ProPublicaClient } from "../client.js";
import { summarizeOrganization } from "../curation.js";

export const getOrganizationSchema = {
  ein: z
    .string()
    .min(9)
    .describe("9-digit EIN, with or without dash (e.g., '53-0196605' or '530196605')"),
  verbose: z
    .boolean()
    .optional()
    .describe(
      "If true, returns the full raw ProPublica payload (large). Default false returns a curated summary.",
    ),
};

export const getOrganizationToolDef = {
  name: "get_organization",
  description:
    "Get full details for a single nonprofit by its EIN, including organization metadata and a summary of the most recent IRS Form 990 filings. Pass verbose=true for the complete raw payload (warning: large).",
};

export function makeGetOrganizationHandler(client: ProPublicaClient) {
  return async (args: { ein: string; verbose?: boolean }) => {
    const response = await client.getOrganization(args.ein);
    const result = args.verbose ? response : summarizeOrganization(response);
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  };
}
```

- [ ] **Step 2: Typecheck**

```bash
npm run typecheck
```
Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add src/tools/get-organization.ts
git commit -m "feat: add get_organization tool with verbose flag"
```

---

## Task 10: Tool — `list_organization_filings`

**Files:**
- Create: `src/tools/list-organization-filings.ts`

- [ ] **Step 1: Implement the tool module**

`src/tools/list-organization-filings.ts`:
```typescript
import { z } from "zod";
import type { ProPublicaClient } from "../client.js";
import { summarizeFiling } from "../curation.js";

export const listOrganizationFilingsSchema = {
  ein: z
    .string()
    .min(9)
    .describe("9-digit EIN, with or without dash"),
  verbose: z
    .boolean()
    .optional()
    .describe(
      "If true, returns the raw filings_with_data and filings_without_data arrays. Default false returns a curated, sorted-by-tax-period summary.",
    ),
};

export const listOrganizationFilingsToolDef = {
  name: "list_organization_filings",
  description:
    "List all IRS Form 990 filings on file for a nonprofit, sorted newest first. By default returns a curated summary per filing; verbose=true returns raw filing records.",
};

export function makeListOrganizationFilingsHandler(client: ProPublicaClient) {
  return async (args: { ein: string; verbose?: boolean }) => {
    const response = await client.getOrganization(args.ein);
    let result: unknown;
    if (args.verbose) {
      result = {
        filings_with_data: response.filings_with_data ?? [],
        filings_without_data: response.filings_without_data ?? [],
      };
    } else {
      const all = [
        ...(response.filings_with_data ?? []),
        ...(response.filings_without_data ?? []),
      ];
      result = all
        .map(summarizeFiling)
        .sort((a, b) => (b.tax_period ?? 0) - (a.tax_period ?? 0));
    }
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
    };
  };
}
```

- [ ] **Step 2: Typecheck**

```bash
npm run typecheck
```
Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add src/tools/list-organization-filings.ts
git commit -m "feat: add list_organization_filings tool"
```

---

## Task 11: Tool — `compare_nonprofits`

**Files:**
- Create: `src/tools/compare-nonprofits.ts`

- [ ] **Step 1: Implement the tool module**

`src/tools/compare-nonprofits.ts`:
```typescript
import { z } from "zod";
import {
  ProPublicaNotFoundError,
  type ProPublicaClient,
} from "../client.js";
import { summarizeFiling } from "../curation.js";

export const compareNonprofitsSchema = {
  eins: z
    .array(z.string().min(9))
    .min(2)
    .max(5)
    .describe("Array of 2-5 EINs to compare side-by-side"),
};

export const compareNonprofitsToolDef = {
  name: "compare_nonprofits",
  description:
    "Compare 2-5 nonprofits side by side on key financial metrics from their most recent filing-with-data. Per-EIN errors (e.g., 404) are returned as error rows rather than failing the whole call.",
};

interface ComparisonRow {
  ein: string;
  name?: string;
  latest_filing_year?: number | null;
  total_revenue?: number | null;
  total_expenses?: number | null;
  total_assets?: number | null;
  net_assets?: number | null;
  ceo_compensation?: number | null;
  employees?: number | null;
  ntee_code?: string | null;
  error?: string;
}

export function makeCompareNonprofitsHandler(client: ProPublicaClient) {
  return async (args: { eins: string[] }) => {
    const rows = await Promise.all(
      args.eins.map(async (ein): Promise<ComparisonRow> => {
        try {
          const response = await client.getOrganization(ein);
          const latest = (response.filings_with_data ?? [])[0];
          if (!latest) {
            return {
              ein: String(response.organization.ein).padStart(9, "0"),
              name: response.organization.name,
              error: "No filings_with_data available for this organization",
            };
          }
          const summary = summarizeFiling(latest);
          return {
            ein: String(response.organization.ein).padStart(9, "0"),
            name: response.organization.name,
            latest_filing_year: summary.tax_period,
            total_revenue: summary.total_revenue,
            total_expenses: summary.total_expenses,
            total_assets: summary.total_assets,
            net_assets: summary.net_assets,
            ceo_compensation: summary.ceo_compensation,
            employees: summary.employees,
            ntee_code: response.organization.ntee_code ?? null,
          };
        } catch (err) {
          if (err instanceof ProPublicaNotFoundError) {
            return { ein, error: "EIN not found in ProPublica's database" };
          }
          throw err;
        }
      }),
    );

    const allErrored = rows.every((r) => r.error);
    if (allErrored) {
      throw new Error(
        `All ${rows.length} EINs failed: ${rows.map((r) => `${r.ein}: ${r.error}`).join("; ")}`,
      );
    }

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({ comparison: rows }, null, 2),
        },
      ],
    };
  };
}
```

- [ ] **Step 2: Typecheck**

```bash
npm run typecheck
```
Expected: no output (success).

- [ ] **Step 3: Commit**

```bash
git add src/tools/compare-nonprofits.ts
git commit -m "feat: add compare_nonprofits tool with partial-failure handling"
```

---

## Task 12: Server boot — `src/index.ts`

**Files:**
- Create: `src/index.ts`

- [ ] **Step 1: Implement server boot**

`src/index.ts`:
```typescript
#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ProPublicaApiError,
  ProPublicaInputError,
  ProPublicaNotFoundError,
  ProPublicaClient,
} from "./client.js";
import {
  searchNonprofitsSchema,
  searchNonprofitsToolDef,
  makeSearchNonprofitsHandler,
} from "./tools/search-nonprofits.js";
import {
  getOrganizationSchema,
  getOrganizationToolDef,
  makeGetOrganizationHandler,
} from "./tools/get-organization.js";
import {
  listOrganizationFilingsSchema,
  listOrganizationFilingsToolDef,
  makeListOrganizationFilingsHandler,
} from "./tools/list-organization-filings.js";
import {
  compareNonprofitsSchema,
  compareNonprofitsToolDef,
  makeCompareNonprofitsHandler,
} from "./tools/compare-nonprofits.js";

function logError(method: string, params: unknown, err: unknown): void {
  const e = err as Error & { status?: number };
  const status = e?.status ?? "n/a";
  process.stderr.write(
    `[propublica-npo-mcp] ${method} status=${status} params=${JSON.stringify(params)} message=${e?.message}\n`,
  );
}

function toErrorContent(err: unknown) {
  let text: string;
  if (err instanceof ProPublicaNotFoundError) {
    text = `${err.message}\n\nVerify the EIN, or search by name with search_nonprofits first.`;
  } else if (err instanceof ProPublicaInputError) {
    text = err.message;
  } else if (err instanceof ProPublicaApiError) {
    text =
      err.status === 429
        ? "ProPublica rate limit hit; wait a moment and retry."
        : `ProPublica API error (status ${err.status}): ${err.message}`;
  } else {
    text = `Unexpected error: ${(err as Error).message ?? String(err)}`;
  }
  return {
    isError: true,
    content: [{ type: "text" as const, text }],
  };
}

function wrap<TArgs, TResult>(
  method: string,
  handler: (args: TArgs) => Promise<TResult>,
): (args: TArgs) => Promise<TResult | ReturnType<typeof toErrorContent>> {
  return async (args: TArgs) => {
    try {
      return await handler(args);
    } catch (err) {
      logError(method, args, err);
      return toErrorContent(err);
    }
  };
}

async function main(): Promise<void> {
  const client = new ProPublicaClient();
  const server = new McpServer({
    name: "propublica-npo-mcp",
    version: "0.1.0",
  });

  server.tool(
    searchNonprofitsToolDef.name,
    searchNonprofitsToolDef.description,
    searchNonprofitsSchema,
    wrap(searchNonprofitsToolDef.name, makeSearchNonprofitsHandler(client)),
  );
  server.tool(
    getOrganizationToolDef.name,
    getOrganizationToolDef.description,
    getOrganizationSchema,
    wrap(getOrganizationToolDef.name, makeGetOrganizationHandler(client)),
  );
  server.tool(
    listOrganizationFilingsToolDef.name,
    listOrganizationFilingsToolDef.description,
    listOrganizationFilingsSchema,
    wrap(
      listOrganizationFilingsToolDef.name,
      makeListOrganizationFilingsHandler(client),
    ),
  );
  server.tool(
    compareNonprofitsToolDef.name,
    compareNonprofitsToolDef.description,
    compareNonprofitsSchema,
    wrap(compareNonprofitsToolDef.name, makeCompareNonprofitsHandler(client)),
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write("[propublica-npo-mcp] ready on stdio\n");
}

main().catch((err) => {
  process.stderr.write(`[propublica-npo-mcp] fatal: ${(err as Error).message}\n`);
  process.exit(1);
});
```

- [ ] **Step 2: Typecheck**

```bash
npm run typecheck
```
Expected: no output. If errors mention `McpServer` or import paths, run `npm ls @modelcontextprotocol/sdk` and verify the installed major version matches the import paths above (`/server/mcp.js`, `/server/stdio.js`).

- [ ] **Step 3: Boot the server manually as a sanity check**

Run:
```bash
npm start
```
Expected stderr line: `[propublica-npo-mcp] ready on stdio`. The process will hang waiting on stdin — that's correct. Press `Ctrl+C` to exit.

- [ ] **Step 4: Commit**

```bash
git add src/index.ts
git commit -m "feat: wire MCP server with stdio transport and four tools"
```

---

## Task 13: Smoke script (live-API)

**Files:**
- Create: `scripts/smoke.ts`

- [ ] **Step 1: Implement smoke script**

`scripts/smoke.ts`:
```typescript
import { ProPublicaClient } from "../src/client.js";
import {
  summarizeFiling,
  summarizeOrganization,
} from "../src/curation.js";

async function main(): Promise<void> {
  const client = new ProPublicaClient();
  const RED_CROSS = "530196605";

  console.log("=== search_nonprofits('red cross') ===");
  const search = await client.search({ query: "red cross", state: "DC" });
  console.log(`total=${search.total_results} first=${search.organizations[0]?.name}`);

  console.log("\n=== get_organization (curated) ===");
  const org = await client.getOrganization(RED_CROSS);
  const summary = summarizeOrganization(org);
  console.log(JSON.stringify(summary, null, 2));

  console.log("\n=== list_organization_filings (curated, top 3) ===");
  const all = [
    ...(org.filings_with_data ?? []),
    ...(org.filings_without_data ?? []),
  ]
    .map(summarizeFiling)
    .sort((a, b) => (b.tax_period ?? 0) - (a.tax_period ?? 0))
    .slice(0, 3);
  console.log(JSON.stringify(all, null, 2));

  console.log("\n=== compare_nonprofits (Red Cross vs Salvation Army) ===");
  const salvationArmy = await client.getOrganization("581685760");
  const rcLatest = (org.filings_with_data ?? [])[0];
  const saLatest = (salvationArmy.filings_with_data ?? [])[0];
  console.log(JSON.stringify(
    {
      red_cross: rcLatest ? summarizeFiling(rcLatest) : null,
      salvation_army: saLatest ? summarizeFiling(saLatest) : null,
    },
    null,
    2,
  ));
}

main().catch((err) => {
  console.error("smoke failed:", err);
  process.exit(1);
});
```

- [ ] **Step 2: Run smoke script against live API**

Run:
```bash
npm run smoke
```
Expected: each section prints recognizable data — search results include "AMERICAN NATIONAL RED CROSS"; `get_organization` curated output shows EIN `530196605` and 4-5 filing summaries with non-zero `total_revenue`; comparison shows two named orgs with revenue figures.

If a field is null where it shouldn't be (e.g., `total_revenue` is null for a recent year), inspect the raw response with:
```bash
curl -s "https://projects.propublica.org/nonprofits/api/v2/organizations/530196605.json" | head -c 2000
```
and adjust the field mapping in `src/curation.ts:summarizeFiling` to match the actual ProPublica field names. (See Section 9 of the spec — this is the one place we expect to iterate.)

- [ ] **Step 3: Commit**

```bash
git add scripts/smoke.ts
git commit -m "test: add live-API smoke script for all four tool surfaces"
```

---

## Task 14: README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write README**

`README.md`:
````markdown
# ProPublica Nonprofit Explorer MCP

A Model Context Protocol server exposing the [ProPublica Nonprofit Explorer API](https://projects.propublica.org/nonprofits/api) so LLM clients can search US nonprofits and inspect IRS Form 990 filings.

## Install

```bash
npm install
```

Requires Node ≥ 20.

## Run

```bash
npm start
```

The server speaks MCP over stdio.

## Cline / Claude Desktop config

Add to your client's MCP config:

```json
{
  "mcpServers": {
    "propublica-npo": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/to/propublic-npo-mcp/src/index.ts"]
    }
  }
}
```

## Tools

### `search_nonprofits`
Search by name/keyword with optional `state`, `ntee_category` (1-10), `c_code` (501(c) subtype), and `page`. Returns up to 100 hits per page.

### `get_organization`
Get a single nonprofit by EIN. Returns curated org metadata + summary of the 5 most recent filings. Pass `verbose: true` for the full raw payload.

### `list_organization_filings`
List all 990 filings for an EIN, sorted newest first. Curated by default; `verbose: true` returns raw arrays.

### `compare_nonprofits`
Compare 2-5 EINs side-by-side on key financials from each org's most recent filing-with-data. Per-EIN 404s become error rows rather than failing the whole call.

## Notes

- Output is **curated by default** (a small, readable summary). Pass `verbose: true` on `get_organization` and `list_organization_filings` for the full raw ProPublica payload.
- Responses are cached in-memory (LRU, 100 entries, 1-hour TTL). The cache vanishes on restart.
- The ProPublica API is public and unauthenticated. Be polite — don't hammer it.

## Development

```bash
npm test            # unit tests (vitest)
npm run typecheck   # strict TS check
npm run smoke       # live-API sanity check
npm run dev         # tsx watch mode
```
````

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: add README with install, config, and tool reference"
```

---

## Final Verification

- [x] **Step 1: Full test run**

```bash
npm test
```
Expected: all tests pass.

- [x] **Step 2: Typecheck**

```bash
npm run typecheck
```
Expected: no output.

- [x] **Step 3: Smoke**

```bash
npm run smoke
```
Expected: all four sections print real data with no errors.

- [x] **Step 4: Boot check**

```bash
npm start
```
Expected stderr: `[propublica-npo-mcp] ready on stdio`. Ctrl+C to stop.

- [ ] **Step 5: Final commit**

If any cleanup adjustments were made above, commit them. Otherwise the plan is complete.

---

## Self-Review Notes (already addressed inline)

- **Spec coverage:** all 5 spec sections (Architecture, Tool Surface, Data Flow, Error Handling, Testing) map to tasks. Curation rules → Tasks 4-5. Client + cache + errors → Tasks 6-7. Tools → Tasks 8-11. Server boot → Task 12. Tests → in-task TDD steps. Smoke → Task 13. README → Task 14.
- **Type consistency:** `summarizeFiling` returns `FilingSummary` shape used identically in `summarizeOrganization` (Task 5), `list_organization_filings` (Task 10), and `compare_nonprofits` (Task 11). EIN strings normalized only inside the client; tools pass user input through unchanged and let the client error if invalid.
- **No placeholders:** every step contains the exact code, command, or expected output.
- **Known iteration risk:** ProPublica field names in real responses may differ from spec-documented names. Task 13 calls this out and tells the engineer where to adjust (`src/curation.ts:summarizeFiling`). This is the single expected real-world iteration point.
