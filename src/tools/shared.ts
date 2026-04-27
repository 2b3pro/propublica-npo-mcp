import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import {
  ProPublicaApiError,
  ProPublicaInputError,
  ProPublicaNotFoundError,
} from "../client.js";

export function jsonResult(value: unknown): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(value, null, 2),
      },
    ],
    structuredContent: value as Record<string, unknown>,
  };
}

export function errorResult(error: unknown): CallToolResult {
  if (error instanceof ProPublicaInputError) {
    return {
      content: [{ type: "text", text: error.message }],
      isError: true,
    };
  }

  if (error instanceof ProPublicaNotFoundError) {
    return {
      content: [{ type: "text", text: error.message }],
      isError: true,
    };
  }

  if (error instanceof ProPublicaApiError) {
    return {
      content: [{ type: "text", text: error.message }],
      isError: true,
    };
  }

  const message = error instanceof Error ? error.message : String(error);
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}
