#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { ProPublicaClient } from "./client.js";
import * as compareNonprofits from "./tools/compare-nonprofits.js";
import * as getOrganization from "./tools/get-organization.js";
import * as listOrganizationFilings from "./tools/list-organization-filings.js";
import * as searchNonprofits from "./tools/search-nonprofits.js";

const server = new McpServer(
  {
    name: "propublica-npo-mcp",
    version: "0.1.0",
  },
  {
    capabilities: {
      logging: {},
    },
  },
);

const client = new ProPublicaClient();

server.registerTool(
  searchNonprofits.name,
  {
    description: searchNonprofits.description,
    inputSchema: searchNonprofits.inputSchema,
  },
  (args) => searchNonprofits.handler(client, args),
);

server.registerTool(
  getOrganization.name,
  {
    description: getOrganization.description,
    inputSchema: getOrganization.inputSchema,
  },
  (args) => getOrganization.handler(client, args),
);

server.registerTool(
  listOrganizationFilings.name,
  {
    description: listOrganizationFilings.description,
    inputSchema: listOrganizationFilings.inputSchema,
  },
  (args) => listOrganizationFilings.handler(client, args),
);

server.registerTool(
  compareNonprofits.name,
  {
    description: compareNonprofits.description,
    inputSchema: compareNonprofits.inputSchema,
  },
  (args) => compareNonprofits.handler(client, args),
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("propublica-npo-mcp running on stdio");
}

main().catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});
