import { z } from "zod";

import type { ProPublicaClient } from "../client.js";
import { summarizeFiling } from "../curation.js";
import type { FilingWithData, FilingWithoutData } from "../types.js";
import { errorResult, jsonResult } from "./shared.js";

export const name = "list_organization_filings";
export const description =
  "List all IRS Form 990 filings on file for a nonprofit, newest first. By default returns curated summaries; pass verbose=true for the raw filing arrays.";

export const inputSchema = {
  ein: z
    .string()
    .min(1)
    .describe("The nonprofit EIN, with or without punctuation."),
  verbose: z
    .boolean()
    .optional()
    .describe("Return the raw filings_with_data and filings_without_data arrays when true."),
};

function filingTaxPeriod(filing: FilingWithData | FilingWithoutData): number {
  return filing.tax_prd ?? filing.tax_prd_yr ?? 0;
}

export async function handler(
  client: ProPublicaClient,
  args: z.infer<z.ZodObject<typeof inputSchema>>,
) {
  try {
    const result = await client.getOrganization(args.ein);

    if (args.verbose) {
      return jsonResult({
        filings_with_data: result.filings_with_data,
        filings_without_data: result.filings_without_data,
      });
    }

    const filings = [...result.filings_with_data, ...result.filings_without_data]
      .sort((a, b) => filingTaxPeriod(b) - filingTaxPeriod(a))
      .map((filing) => summarizeFiling(filing));

    return jsonResult(filings);
  } catch (error) {
    return errorResult(error);
  }
}
