import { ProPublicaClient } from "../src/client.js";
import { summarizeFiling, summarizeOrganization } from "../src/curation.js";

async function main(): Promise<void> {
  const client = new ProPublicaClient();
  const ein = "530196605";

  const search = await client.search({ query: "red cross", page: 0 });
  console.log(
    "search_nonprofits",
    JSON.stringify(
      {
        total_results: search.total_results,
        organizations: search.organizations.slice(0, 2).map((org) => ({
          ein: String(org.ein).replace(/\D/g, ""),
          name: org.name,
          city: org.city ?? null,
          state: org.state ?? null,
        })),
      },
      null,
      2,
    ),
  );

  const organization = await client.getOrganization(ein);
  console.log(
    "get_organization",
    JSON.stringify(summarizeOrganization(organization), null, 2),
  );

  console.log(
    "list_organization_filings",
    JSON.stringify(
      [
        ...organization.filings_with_data,
        ...organization.filings_without_data,
      ]
        .sort((a, b) => (b.tax_prd ?? b.tax_prd_yr ?? 0) - (a.tax_prd ?? a.tax_prd_yr ?? 0))
        .map((filing) => summarizeFiling(filing))
        .slice(0, 5),
      null,
      2,
    ),
  );

  console.log(
    "compare_nonprofits",
    JSON.stringify(
      {
        comparison: [
          {
            ein,
            name: organization.organization.name,
            latest_filing_year:
              organization.filings_with_data[0]?.tax_prd ??
              organization.filings_with_data[0]?.tax_prd_yr ??
              null,
          },
        ],
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
