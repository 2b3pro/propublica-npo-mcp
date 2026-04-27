import { LRUCache } from "lru-cache";

import type {
  OrganizationResponse,
  SearchParams,
  SearchResponse,
} from "./types.js";

const BASE_URL = "https://projects.propublica.org/nonprofits/api/v2/";
const REQUEST_TIMEOUT_MS = 15_000;
const RETRY_BACKOFF_MS = 500;

export class ProPublicaInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProPublicaInputError";
  }
}

export class ProPublicaNotFoundError extends Error {
  readonly ein: string;

  constructor(ein: string) {
    super(
      `EIN ${formatEin(ein)} not found in ProPublica's database. Verify the EIN or search by name with search_nonprofits first.`,
    );
    this.name = "ProPublicaNotFoundError";
    this.ein = ein;
  }
}

export class ProPublicaApiError extends Error {
  readonly status?: number;
  readonly body?: string;

  constructor(message: string, options?: { status?: number; body?: string }) {
    super(message);
    this.name = "ProPublicaApiError";
    this.status = options?.status;
    this.body = options?.body;
  }
}

export interface ProPublicaClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  retryBackoffMs?: number;
  cache?: LRUCache<string, SearchResponse | OrganizationResponse>;
}

export class ProPublicaClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly retryBackoffMs: number;
  private readonly cache: LRUCache<string, SearchResponse | OrganizationResponse>;

  constructor(options: ProPublicaClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? BASE_URL;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    this.retryBackoffMs = options.retryBackoffMs ?? RETRY_BACKOFF_MS;
    this.cache =
      options.cache ??
      new LRUCache<string, SearchResponse | OrganizationResponse>({
        max: 100,
        ttl: 1000 * 60 * 60,
      });
  }

  async search(params: SearchParams): Promise<SearchResponse> {
    const normalized = normalizeSearchParams(params);
    const cacheKey = `search:${stableStringify(normalized)}`;

    return this.getOrSet<SearchResponse>(cacheKey, async () => {
      const searchParams = new URLSearchParams({
        q: normalized.query,
        page: String(normalized.page ?? 0),
      });

      if (normalized.state) {
        searchParams.set("state[id]", normalized.state);
      }

      if (normalized.ntee_category !== undefined) {
        searchParams.set("ntee[id]", String(normalized.ntee_category));
      }

      if (normalized.c_code !== undefined) {
        searchParams.set("c_code[id]", String(normalized.c_code));
      }

      return this.fetchJson<SearchResponse>(
        `search.json?${searchParams.toString()}`,
        {
          logContext: `search ${cacheKey}`,
        },
      );
    });
  }

  async getOrganization(ein: string): Promise<OrganizationResponse> {
    const normalizedEin = normalizeEin(ein);
    const cacheKey = `org:${normalizedEin}`;

    return this.getOrSet<OrganizationResponse>(cacheKey, async () =>
      this.fetchJson<OrganizationResponse>(`organizations/${normalizedEin}.json`, {
        normalizedEin,
        logContext: `getOrganization ${normalizedEin}`,
      }),
    );
  }

  private async getOrSet<T extends SearchResponse | OrganizationResponse>(
    key: string,
    load: () => Promise<T>,
  ): Promise<T> {
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return cached as T;
    }

    const value = await load();
    this.cache.set(key, value);
    return value;
  }

  private async fetchJson<T>(
    path: string,
    options: {
      normalizedEin?: string;
      logContext: string;
    },
  ): Promise<T> {
    let lastError: ProPublicaApiError | undefined;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await this.fetchOnce(path);
        if (response.status === 404 && options.normalizedEin) {
          throw new ProPublicaNotFoundError(options.normalizedEin);
        }

        if (!response.ok) {
          const body = await response.text();
          const message =
            response.status === 429
              ? "ProPublica rate limit hit. Wait and retry."
              : `ProPublica API request failed with status ${response.status}.`;
          throw new ProPublicaApiError(message, {
            status: response.status,
            body,
          });
        }

        return (await response.json()) as T;
      } catch (error) {
        if (error instanceof ProPublicaInputError) {
          throw error;
        }

        if (error instanceof ProPublicaNotFoundError) {
          this.logError(options.logContext, error);
          throw error;
        }

        const apiError =
          error instanceof ProPublicaApiError
            ? error
            : new ProPublicaApiError("ProPublica API request failed.", {
                body: error instanceof Error ? error.message : String(error),
              });

        const shouldRetry =
          attempt === 0 &&
          (apiError.status === undefined ||
            (apiError.status >= 500 && apiError.status <= 599));

        if (!shouldRetry) {
          this.logError(options.logContext, apiError);
          throw apiError;
        }

        lastError = apiError;
        await sleep(this.retryBackoffMs);
      }
    }

    this.logError(options.logContext, lastError);
    throw lastError ?? new ProPublicaApiError("ProPublica API request failed.");
  }

  private async fetchOnce(path: string): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      return await this.fetchImpl(new URL(path, this.baseUrl), {
        signal: controller.signal,
        headers: {
          accept: "application/json",
          "user-agent": "propublica-npo-mcp/0.1.0",
        },
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new ProPublicaApiError("ProPublica API request timed out.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  private logError(context: string, error?: Error): void {
    if (!error) {
      return;
    }

    const status =
      error instanceof ProPublicaApiError && error.status !== undefined
        ? ` status=${error.status}`
        : "";
    console.error(`[propublica] ${context}${status} ${error.message}`);
  }
}

function normalizeSearchParams(params: SearchParams): SearchParams {
  const query = params.query.trim();
  if (!query) {
    throw new ProPublicaInputError("Search query must not be empty.");
  }

  const normalized: SearchParams = { query };

  if (params.state !== undefined) {
    const state = params.state.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(state)) {
      throw new ProPublicaInputError(
        `State must be a 2-letter code. Received "${params.state}".`,
      );
    }
    normalized.state = state;
  }

  if (params.ntee_category !== undefined) {
    if (!Number.isInteger(params.ntee_category) || params.ntee_category < 1 || params.ntee_category > 10) {
      throw new ProPublicaInputError(
        "ntee_category must be an integer between 1 and 10.",
      );
    }
    normalized.ntee_category = params.ntee_category;
  }

  if (params.c_code !== undefined) {
    if (!Number.isInteger(params.c_code) || params.c_code < 1) {
      throw new ProPublicaInputError("c_code must be a positive integer.");
    }
    normalized.c_code = params.c_code;
  }

  if (params.page !== undefined) {
    if (!Number.isInteger(params.page) || params.page < 0) {
      throw new ProPublicaInputError("page must be an integer greater than or equal to 0.");
    }
    normalized.page = params.page;
  }

  return normalized;
}

export function normalizeEin(ein: string): string {
  const normalized = ein.replace(/\D/g, "");
  if (!/^\d{9}$/.test(normalized)) {
    throw new ProPublicaInputError(
      `EIN must contain exactly 9 digits. Received "${ein}".`,
    );
  }
  return normalized;
}

function stableStringify<T extends object>(value: T): string {
  return JSON.stringify(
    Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((accumulator, key) => {
        const nextValue = (value as Record<string, unknown>)[key];
        if (nextValue !== undefined) {
          accumulator[key] = nextValue;
        }
        return accumulator;
      }, {}),
  );
}

function formatEin(ein: string): string {
  return `${ein.slice(0, 2)}-${ein.slice(2)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
