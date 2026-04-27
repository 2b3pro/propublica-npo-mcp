import { z } from "zod";

import type { ProPublicaClient } from "../client.js";
import { summarizeOrganization } from "../curation.js";
import { errorResult, jsonResult } from "./shared.js";

export const name = "get_organization";
export const description =
  "Get full details for a single nonprofit by EIN, including organization metadata and a summary of the most recent IRS Form 990 filings. Pass verbose=true for the raw upstream payload.";

export const inputSchema = {
  ein: z
    .string()
    .min(1)
    .describe("The nonprofit EIN, with or without punctuation."),
  verbose: z
    .boolean()
    .optional()
    .describe("Return the full raw ProPublica payload when true."),
};

export async function handler(
  client: ProPublicaClient,
  args: z.infer<z.ZodObject<typeof inputSchema>>,
) {
  try {
    const result = await client.getOrganization(args.ein);
    return jsonResult(args.verbose ? result : summarizeOrganization(result));
  } catch (error) {
    return errorResult(error);
  }
}
