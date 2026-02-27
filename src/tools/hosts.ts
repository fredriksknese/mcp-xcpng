import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { XcpngClient, formatBytes } from "../xcpng-client.js";

function toolResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], isError };
}

export function registerHostTools(server: McpServer, client: XcpngClient) {
  // ── List Hosts ──────────────────────────────────────────────────────
  server.tool(
    "list_hosts",
    "List all XCP-ng hypervisor hosts managed by Xen Orchestra. Returns hostname, address, CPU info, memory, software version, and enabled state.",
    {
      name_filter: z
        .string()
        .optional()
        .describe("Filter hosts by name (case-insensitive substring match)"),
      enabled_only: z
        .boolean()
        .optional()
        .default(false)
        .describe("Only return enabled (active) hosts"),
    },
    async ({ name_filter, enabled_only }) => {
      try {
        const hosts = await client.listHosts();

        let filtered = hosts;

        if (name_filter) {
          const lc = name_filter.toLowerCase();
          filtered = filtered.filter((h) =>
            h.name_label?.toLowerCase().includes(lc),
          );
        }

        if (enabled_only) {
          filtered = filtered.filter((h) => h.enabled);
        }

        const summary = filtered.map((h) => ({
          id: h.id,
          uuid: h.uuid,
          name: h.name_label,
          description: h.name_description,
          address: h.address,
          enabled: h.enabled,
          power_state: h.power_state,
          version: h.version,
          product: h.productBrand,
          cpus: h.cpus,
          memory_total: formatBytes(h.memory?.size ?? 0),
          memory_used: formatBytes(h.memory?.usage ?? 0),
          memory_free: formatBytes(
            (h.memory?.size ?? 0) - (h.memory?.usage ?? 0),
          ),
          tags: h.tags ?? [],
        }));

        return toolResult(
          `Found ${summary.length} host(s):\n\n${JSON.stringify(summary, null, 2)}`,
        );
      } catch (error) {
        return toolResult(`Error listing hosts: ${error}`, true);
      }
    },
  );

  // ── Get Host ────────────────────────────────────────────────────────
  server.tool(
    "get_host",
    "Get detailed information about a specific XCP-ng host by its UUID or XO object ID.",
    {
      id: z
        .string()
        .describe("Host UUID or Xen Orchestra object ID"),
    },
    async ({ id }) => {
      try {
        const host = await client.getHost(id);
        return toolResult(JSON.stringify(host, null, 2));
      } catch (error) {
        return toolResult(`Error fetching host: ${error}`, true);
      }
    },
  );

  // ── Get Host Stats ──────────────────────────────────────────────────
  server.tool(
    "get_host_stats",
    "Get CPU and memory usage statistics for an XCP-ng host over a time period. Useful for capacity planning and performance monitoring.",
    {
      id: z
        .string()
        .describe("Host UUID or Xen Orchestra object ID"),
      granularity: z
        .enum(["seconds", "minutes", "hours", "days"])
        .optional()
        .default("minutes")
        .describe(
          "Time granularity for statistics. 'seconds' = last 10 min, 'minutes' = last 2 hrs, 'hours' = last 1 week, 'days' = last year. Default: minutes.",
        ),
    },
    async ({ id, granularity }) => {
      try {
        const stats = await client.getHostStats(id, granularity);
        return toolResult(JSON.stringify(stats, null, 2));
      } catch (error) {
        return toolResult(`Error fetching host stats: ${error}`, true);
      }
    },
  );
}
