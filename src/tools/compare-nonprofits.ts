import { z } from "zod";

import type {
  ProPublicaApiError,
  ProPublicaClient,
  ProPublicaNotFoundError,
} from "../client.js";
import { summarizeFiling } from "../curation.js";
import type { FilingWithData } from "../types.js";
import { errorResult, jsonResult } from "./shared.js";

export const name = "compare_nonprofits";
export const description =
  "Compare 2-5 nonprofits side by side on key financial metrics from their most recent filing with data.";

export const inputSchema = {
  eins: z
    .array(z.string().min(1))
    .min(2)
    .max(5)
    .describe("A list of 2-5 nonprofit EINs, each with or without punctuation."),
};

function filingTaxPeriod(filing: FilingWithData): number {
  return filing.tax_prd ?? filing.tax_prd_yr ?? 0;
}

export async function handler(
  client: ProPublicaClient,
  args: z.infer<z.ZodObject<typeof inputSchema>>,
) {
  try {
    const results = await Promise.all(
      args.eins.map(async (ein) => {
        try {
          const organization = await client.getOrganization(ein);
          const latestFiling = [...organization.filings_with_data].sort(
            (a, b) => filingTaxPeriod(b) - filingTaxPeriod(a),
          )[0];

          if (!latestFiling) {
            return {
              ein: String(organization.organization.ein).replace(/\D/g, ""),
              error: "No filings with data are available for this organization.",
            };
          }

          const summary = summarizeFiling(latestFiling);
          return {
            ein: String(organization.organization.ein).replace(/\D/g, ""),
            name: organization.organization.name,
            latest_filing_year: summary.tax_period,
            total_revenue: summary.total_revenue,
            total_expenses: summary.total_expenses,
            total_assets: summary.total_assets,
            net_assets: summary.net_assets,
            ceo_compensation: summary.ceo_compensation,
            employees: summary.employees,
            ntee_code: organization.organization.ntee_code ?? null,
          };
        } catch (error) {
          if (error?.constructor?.name === "ProPublicaNotFoundError") {
            return {
              ein: String(ein).replace(/\D/g, ""),
              error:
                "EIN not found in ProPublica's database. Verify the EIN or search by name first.",
            };
          }

          throw error;
        }
      }),
    );

    const successful = results.filter((row) => !("error" in row));
    if (successful.length === 0) {
      throw new Error("None of the requested EINs could be compared.");
    }

    return jsonResult({ comparison: results });
  } catch (error) {
    return errorResult(error);
  }
}
