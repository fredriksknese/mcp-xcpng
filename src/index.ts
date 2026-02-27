#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { XcpngClient } from "./xcpng-client.js";
import { registerVmTools } from "./tools/vms.js";
import { registerHostTools } from "./tools/hosts.js";
import { registerStorageTools } from "./tools/storage.js";
import { registerSnapshotTools } from "./tools/snapshots.js";

function getConfig() {
  const host = process.env.XO_HOST;
  const username = process.env.XO_USERNAME;
  const password = process.env.XO_PASSWORD;

  if (!host || !username || !password) {
    console.error(
      "Missing required environment variables: XO_HOST, XO_USERNAME, XO_PASSWORD",
    );
    process.exit(1);
  }

  return {
    host,
    username,
    password,
    allowSelfSigned: process.env.XO_ALLOW_SELF_SIGNED !== "false",
  };
}

async function main() {
  const config = getConfig();
  const client = new XcpngClient(config);

  const server = new McpServer({
    name: "xcpng",
    version: "1.0.0",
  });

  registerVmTools(server, client);
  registerHostTools(server, client);
  registerStorageTools(server, client);
  registerSnapshotTools(server, client);

  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error("XCP-ng MCP server running");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
