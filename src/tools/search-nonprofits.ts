import { z } from "zod";

import type { ProPublicaClient } from "../client.js";
import type { SearchOrganizationHit } from "../types.js";
import { errorResult, jsonResult } from "./shared.js";

export const name = "search_nonprofits";
export const description =
  "Search US nonprofits in the ProPublica Nonprofit Explorer database by name or keyword, with optional filters for state, NTEE major category, and 501(c) subtype.";

export const inputSchema = {
  query: z.string().min(1).describe("Name or keyword to search for."),
  state: z
    .string()
    .length(2)
    .optional()
    .describe('Optional 2-letter US state code, for example "CA".'),
  ntee_category: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .describe(
      "Optional NTEE major category from 1-10. 1=Arts, 2=Education, 3=Environment, 4=Health, 5=Human Services, 6=International, 7=Public Benefit, 8=Religion, 9=Membership Benefit, 10=Unknown.",
    ),
  c_code: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Optional 501(c) subtype code, for example 3 or 4."),
  page: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Optional zero-based page number. ProPublica returns 100 results per page."),
};

function curateOrganization(org: SearchOrganizationHit) {
  return {
    ein: String(org.ein).replace(/\D/g, ""),
    name: org.name,
    city: org.city ?? null,
    state: org.state ?? null,
    ntee_code: org.ntee_code ?? null,
    subseccd: org.subseccd ?? null,
    score: org.score ?? null,
  };
}

export async function handler(
  client: ProPublicaClient,
  args: z.infer<z.ZodObject<typeof inputSchema>>,
) {
  try {
    const result = await client.search(args);
    return jsonResult({
      total_results: result.total_results,
      num_pages: result.num_pages,
      current_page: result.cur_page,
      organizations: result.organizations.map((org) => curateOrganization(org)),
    });
  } catch (error) {
    return errorResult(error);
  }
}
