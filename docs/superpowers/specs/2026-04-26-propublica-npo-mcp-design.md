# ProPublica Nonprofit Explorer MCP — Design Spec

**Date:** 2026-04-26
**Status:** Approved (pending user review of this document)
**Author:** Ian Ashen + Nova

## 1. Purpose

A Model Context Protocol (MCP) server exposing the [ProPublica Nonprofit Explorer API](https://projects.propublica.org/nonprofits/api) so that LLM clients (Cline, Claude Desktop, etc.) can search US nonprofits and inspect their IRS Form 990 filings without each conversation re-implementing the HTTP plumbing.

The ProPublica API is public, unauthenticated, and free. This server's value-add is:
- **Curation** of the heavy raw 990 filing payload into a small, readable summary by default, with a `verbose` escape hatch for full fidelity
- **Caching** to avoid hammering the upstream API during multi-turn LLM workflows
- **Tool ergonomics** — four narrow tools whose schemas guide the LLM to the right call

## 2. Scope

### In scope
- Four tools: `search_nonprofits`, `get_organization`, `list_organization_filings`, `compare_nonprofits`
- TypeScript implementation using `@modelcontextprotocol/sdk`
- `stdio` transport (the MCP standard for local clients)
- In-memory LRU cache (1-hour TTL, 100 entries)
- Curated default output + `verbose: true` escape hatch on the two filing-heavy tools
- Unit tests for curation + client; a manual smoke script for live-API sanity checks

### Out of scope (explicit YAGNI)
- Authentication (API is public)
- Persistent / disk-backed cache
- HTTP / SSE transport
- 990 PDF parsing — we return the PDF URL, not extracted contents
- NTEE / state-code lookup tools — embedded in tool descriptions instead

## 3. Architecture

### Module layout

```
propublic-npo-mcp/
├── package.json
├── tsconfig.json
├── README.md
├── .gitignore
├── docs/superpowers/specs/   ← this document
└── src/
    ├── index.ts              # MCP server boot, stdio transport, tool registration
    ├── client.ts             # ProPublicaClient: fetch + LRU cache + error mapping
    ├── curation.ts           # Pure functions: summarize org / summarize filing
    ├── types.ts              # ProPublica API response types (handwritten, narrow)
    └── tools/
        ├── search-nonprofits.ts
        ├── get-organization.ts
        ├── list-organization-filings.ts
        └── compare-nonprofits.ts
```

### Dependencies

**Runtime:**
- `@modelcontextprotocol/sdk` — MCP server + stdio transport
- `zod` — input validation; also the source of JSON Schema for tool registration
- `lru-cache` — the cache

**Dev:**
- `typescript`, `@types/node`
- `tsx` (for local `bun run dev` / `npx tsx watch`)
- `vitest` (unit tests)

### Boot flow
`src/index.ts` instantiates one `ProPublicaClient`, imports each tool module's `{ name, description, inputSchema, handler }`, registers all four with the MCP `Server`, and starts a `StdioServerTransport`.

### Key invariant
Tool handlers are thin: parse input via zod → call client → optionally summarize via curator → return MCP text content. No business logic in handlers. Curation is the only place real logic lives, and it is pure-function.

## 4. Tool Surface

### 4.1 `search_nonprofits`

**Description (LLM-facing):** Search US nonprofits in the ProPublica Nonprofit Explorer database by name or keyword, with optional filters for state, NTEE major category, and 501(c) subtype. Returns a paginated list of matching organizations.

**Input:**
| Field | Type | Required | Notes |
|---|---|---|---|
| `query` | string | yes | Name or keyword |
| `state` | string | no | 2-letter US state code (e.g., `"CA"`) |
| `ntee_category` | integer 1-10 | no | NTEE major category. 1=Arts/Culture/Humanities, 2=Education, 3=Environment/Animals, 4=Health, 5=Human Services, 6=International/Foreign Affairs, 7=Public/Societal Benefit, 8=Religion-Related, 9=Mutual/Membership Benefit, 10=Unknown |
| `c_code` | integer | no | 501(c) subtype (3=charity, 4=social welfare, 6=trade assoc, etc.) |
| `page` | integer ≥ 0 | no | Default 0; ProPublica returns 100 per page |

**Returns:**
```jsonc
{
  "total_results": 1247,
  "num_pages": 13,
  "current_page": 0,
  "organizations": [
    {
      "ein": "530196605",
      "name": "AMERICAN NATIONAL RED CROSS",
      "city": "WASHINGTON",
      "state": "DC",
      "ntee_code": "M20",
      "subseccd": 3,
      "score": 19.83
    }
    // ...
  ]
}
```

### 4.2 `get_organization`

**Description (LLM-facing):** Get full details for a single nonprofit by its EIN, including organization metadata and a summary of the most recent IRS Form 990 filings. Pass `verbose: true` for the complete raw payload (warning: large).

**Input:**
| Field | Type | Required | Notes |
|---|---|---|---|
| `ein` | string | yes | 9 digits, with or without dash; normalized internally |
| `verbose` | boolean | no | Default `false`. `true` returns raw ProPublica payload |

**Returns (default):**
```jsonc
{
  "ein": "530196605",
  "name": "AMERICAN NATIONAL RED CROSS",
  "address": "...",
  "city": "WASHINGTON",
  "state": "DC",
  "zip": "...",
  "ntee_code": "M20",
  "ntee_classification": "...",
  "subsection_code": 3,
  "ruling_date": "...",
  "has_filings": true,
  "filings_summary": [
    {
      "tax_period": 202206,
      "total_revenue": 3500000000,
      "total_expenses": 3300000000,
      "total_assets": 4200000000,
      "net_assets": 1800000000,
      "ceo_compensation": 750000,
      "employees": 18000,
      "source": "https://projects.propublica.org/nonprofits/download-filing?path=..."
    }
    // up to 5 most recent filings
  ]
}
```

**Returns (verbose):** raw `/organizations/{ein}.json` payload, untouched.

### 4.3 `list_organization_filings`

**Description (LLM-facing):** List all IRS Form 990 filings on file for a nonprofit, sorted newest first. By default returns a curated summary per filing; `verbose: true` returns raw filing records.

**Input:** same as `get_organization` (`ein`, `verbose`).

**Returns (default):** array of summarized filings (same shape as `filings_summary` above), merging both `filings_with_data` and `filings_without_data` from the source response, sorted by `tax_period` descending. Filings-without-data return `{ tax_period, source: pdf_url, has_data: false }`.

**Returns (verbose):** `{ filings_with_data: [...], filings_without_data: [...] }` — both raw arrays from the source response.

### 4.4 `compare_nonprofits`

**Description (LLM-facing):** Compare 2-5 nonprofits side by side on key financial metrics from their most recent filing-with-data.

**Input:**
| Field | Type | Required | Notes |
|---|---|---|---|
| `eins` | string[] (length 2-5) | yes | Each EIN normalized internally |

**Returns:**
```jsonc
{
  "comparison": [
    {
      "ein": "530196605",
      "name": "AMERICAN NATIONAL RED CROSS",
      "latest_filing_year": 202206,
      "total_revenue": 3500000000,
      "total_expenses": 3300000000,
      "total_assets": 4200000000,
      "net_assets": 1800000000,
      "ceo_compensation": 750000,
      "employees": 18000,
      "ntee_code": "M20"
    },
    { "ein": "999999999", "error": "EIN not found in ProPublica's database" }
  ]
}
```

**Partial failure semantics:** an individual EIN that 404s contributes an `{ ein, error }` row but does NOT fail the call. The whole call only fails if (a) all EINs error, or (b) any non-404 error occurs (network, 5xx).

## 5. Data Flow

### Per-request lifecycle
1. Tool handler validates input via zod → typed args
2. Calls a method on `ProPublicaClient`, which checks LRU then fetches if needed
3. If `verbose: true`, returns raw response. Else passes through `curation.ts`.
4. Wraps result in `{ content: [{ type: "text", text: JSON.stringify(result, null, 2) }] }` and returns to MCP transport.

### `ProPublicaClient` surface
```ts
class ProPublicaClient {
  search(params: SearchParams): Promise<SearchResponse>
  getOrganization(ein: string): Promise<OrganizationResponse>
}
```

`list_organization_filings` reuses `getOrganization` — the `/organizations/{ein}.json` response already contains both filings arrays. The cache makes re-use free.

### Cache strategy
- Library: `lru-cache`
- Max entries: 100
- TTL: 1 hour
- Keys:
  - `search:` + canonical-JSON of sorted-key params
  - `org:` + normalized EIN

### EIN normalization
At the edge of the client: strip non-digits, validate 9-digit length, throw `ProPublicaInputError` otherwise. All other layers assume normalized input.

### Curation rules (`curation.ts`, pure functions)

`summarizeFiling(filing)`:
| Output field | ProPublica source | Notes |
|---|---|---|
| `tax_period` | `tax_prd` ?? `tax_prd_yr` | `YYYYMM` or `YYYY` |
| `total_revenue` | `totrevenue` | null-safe |
| `total_expenses` | `totfuncexpns` | |
| `total_assets` | `totassetsend` | end-of-year |
| `net_assets` | `totnetassetend` | |
| `ceo_compensation` | `compnsatncurrofcr` | |
| `employees` | `noemplyeesw3cnt` | filings-with-data only |
| `source` | `pdf_url` ?? `formtype` | direct PDF link when available |

Missing fields return `null` (not omitted) so the LLM can see gaps. Filings-without-data become `{ tax_period, source: pdf_url, has_data: false }`.

`summarizeOrganization(orgResponse)` flattens the top-level org metadata + calls `summarizeFiling` on the 5 most recent filings (mixed `with_data` + `without_data`, sorted by `tax_period` descending).

## 6. Error Handling

### Error classes (`client.ts`)
- `ProPublicaNotFoundError` — 404 from `/organizations/{ein}.json`
- `ProPublicaApiError` — non-2xx, non-404 (5xx, 429, etc.); carries status code + response body
- `ProPublicaInputError` — malformed EIN, bad state code, etc. (pre-network)

### LLM-facing surface
Each tool handler `try/catch`es and returns:
```jsonc
{ "content": [{ "type": "text", "text": "<message>" }], "isError": true }
```
Messages include actionable next-step hints, e.g.:
> "EIN 12-3456789 not found in ProPublica's database. Verify the EIN or search by name with `search_nonprofits` first."

Errors are never swallowed silently and never returned as fake data.

### `compare_nonprofits` partial failure
404 on individual EINs becomes a per-row `error` field. The whole call only fails if all EINs fail or a non-404 error occurs.

### Network / timeout
- 15-second timeout per HTTP request via `AbortController`
- One automatic retry on 5xx or network error, with 500 ms backoff
- No retry on 4xx
- 429 surfaces as `ProPublicaApiError` with a "rate limit hit, wait and retry" message — no internal backoff loop

### Logging
All errors written to `stderr` (stdout is the MCP transport). One line per failure: method, params, status, message. No verbose request logging by default.

## 7. Testing

### Unit tests (`vitest`)

**`curation.test.ts`:**
- `summarizeFiling` produces exact expected output for a normal filing fixture
- `summarizeFiling` returns `null` for missing fields (not omitted)
- `summarizeFiling` handles filings-without-data correctly
- `summarizeOrganization` returns the top 5 filings sorted descending

**`client.test.ts` (mocking `fetch`):**
- EIN normalization handles `"53-0196605"` and `"530196605"` identically
- Invalid EINs throw `ProPublicaInputError` before any network call
- LRU hit returns cached response (assert no second `fetch` call)
- 404 → `ProPublicaNotFoundError`
- 500 → one retry, then `ProPublicaApiError` if still failing
- Timeout → `ProPublicaApiError`

### Smoke test (`scripts/smoke.ts`)
A standalone, non-CI script that runs all four tools against the live API using a known EIN (American Red Cross `530196605`) and prints trimmed output. Sanity check after dependency upgrades.

### Not tested
MCP wiring itself — the SDK is well-tested upstream; tool handlers are thin enough that unit-testing curation + client covers real risk.

## 8. README Contents
- One-line description
- Install (`bun install` or `npm install`)
- Run (`bun run start` or `npx tsx src/index.ts`)
- Cline / Claude Desktop config snippet
- Tool reference (one paragraph each)
- Notes on rate limits and curated/verbose default

## 9. Open Questions
None at design time. Implementation may surface questions about the exact ProPublica field names (the docs are sometimes out of date vs. live response shape) — those will be resolved by hitting the live API during the smoke test and adjusting curation field mappings if needed.
