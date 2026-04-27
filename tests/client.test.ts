import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  ProPublicaApiError,
  ProPublicaClient,
  ProPublicaInputError,
  ProPublicaNotFoundError,
} from "../src/client.js";
import orgFixture from "./fixtures/org-response.json" with { type: "json" };
import searchFixture from "./fixtures/search-response.json" with { type: "json" };

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

describe("ProPublicaClient", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
  });

  it("normalizes dashed and undashed EINs identically", async () => {
    fetchMock.mockResolvedValue(jsonResponse(orgFixture));
    const client = new ProPublicaClient({ fetchImpl: fetchMock as typeof fetch });

    await client.getOrganization("53-0196605");
    await client.getOrganization("530196605");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/organizations/530196605.json");
  });

  it("rejects invalid EINs before making a network request", async () => {
    const client = new ProPublicaClient({ fetchImpl: fetchMock as typeof fetch });

    await expect(client.getOrganization("123")).rejects.toBeInstanceOf(
      ProPublicaInputError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns cached search responses without a second fetch", async () => {
    fetchMock.mockResolvedValue(jsonResponse(searchFixture));
    const client = new ProPublicaClient({ fetchImpl: fetchMock as typeof fetch });

    const first = await client.search({ query: "red cross", state: "dc" });
    const second = await client.search({ query: "red cross", state: "DC" });

    expect(first).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps 404 responses to ProPublicaNotFoundError", async () => {
    fetchMock.mockResolvedValue(new Response("missing", { status: 404 }));
    const client = new ProPublicaClient({ fetchImpl: fetchMock as typeof fetch });

    await expect(client.getOrganization("530196605")).rejects.toBeInstanceOf(
      ProPublicaNotFoundError,
    );
  });

  it("retries once on a 500 before failing", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("server error", { status: 500 }))
      .mockResolvedValueOnce(new Response("still bad", { status: 500 }));

    const client = new ProPublicaClient({
      fetchImpl: fetchMock as typeof fetch,
      retryBackoffMs: 0,
    });

    await expect(client.search({ query: "red cross" })).rejects.toBeInstanceOf(
      ProPublicaApiError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("wraps timeouts as ProPublicaApiError", async () => {
    fetchMock.mockImplementation(async (_input: RequestInfo | URL, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });
    });

    const client = new ProPublicaClient({
      fetchImpl: fetchMock as typeof fetch,
      timeoutMs: 1,
      retryBackoffMs: 0,
    });

    await expect(client.search({ query: "red cross" })).rejects.toBeInstanceOf(
      ProPublicaApiError,
    );
  });
});
