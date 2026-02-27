import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { XcpngClient, formatBytes } from "../xcpng-client.js";

function toolResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], isError };
}

export function registerStorageTools(server: McpServer, client: XcpngClient) {
  // ── List SRs ────────────────────────────────────────────────────────
  server.tool(
    "list_srs",
    "List all Storage Repositories (SRs) managed by Xen Orchestra / XCP-ng. Returns SR name, type, total size, used space, free space, and sharing mode.",
    {
      type_filter: z
        .string()
        .optional()
        .describe(
          "Filter by SR type (e.g., 'ext', 'lvm', 'nfs', 'smb', 'iso', 'udev')",
        ),
      name_filter: z
        .string()
        .optional()
        .describe("Filter SRs by name (case-insensitive substring match)"),
      shared_only: z
        .boolean()
        .optional()
        .default(false)
        .describe("Only return shared SRs (accessible from multiple hosts)"),
    },
    async ({ type_filter, name_filter, shared_only }) => {
      try {
        const srs = await client.listSRs();

        let filtered = srs;

        if (type_filter) {
          const lc = type_filter.toLowerCase();
          filtered = filtered.filter((sr) =>
            sr.SR_type?.toLowerCase().includes(lc),
          );
        }

        if (name_filter) {
          const lc = name_filter.toLowerCase();
          filtered = filtered.filter((sr) =>
            sr.name_label?.toLowerCase().includes(lc),
          );
        }

        if (shared_only) {
          filtered = filtered.filter((sr) => sr.shared);
        }

        const summary = filtered.map((sr) => {
          const total = sr.physical_size ?? 0;
          const used = sr.physical_utilisation ?? 0;
          const free = total - used;
          const usedPct = total > 0 ? ((used / total) * 100).toFixed(1) : "0";

          return {
            id: sr.id,
            uuid: sr.uuid,
            name: sr.name_label,
            description: sr.name_description,
            type: sr.SR_type,
            shared: sr.shared,
            total_size: formatBytes(total),
            used_space: formatBytes(used),
            free_space: formatBytes(free),
            used_percent: `${usedPct}%`,
            virtual_allocation: formatBytes(sr.virtual_allocation ?? 0),
            vdi_count: (sr.VDIs ?? []).length,
          };
        });

        return toolResult(
          `Found ${summary.length} storage repository(ies):\n\n${JSON.stringify(summary, null, 2)}`,
        );
      } catch (error) {
        return toolResult(`Error listing SRs: ${error}`, true);
      }
    },
  );

  // ── Get SR ──────────────────────────────────────────────────────────
  server.tool(
    "get_sr",
    "Get detailed information about a specific Storage Repository including free and total space.",
    {
      id: z
        .string()
        .describe("SR UUID or Xen Orchestra object ID"),
    },
    async ({ id }) => {
      try {
        const sr = await client.getSR(id);

        const total = (sr.physical_size as number) ?? 0;
        const used = (sr.physical_utilisation as number) ?? 0;
        const free = total - used;

        const enriched = {
          ...sr,
          _computed: {
            total_size_human: formatBytes(total),
            used_space_human: formatBytes(used),
            free_space_human: formatBytes(free),
            used_percent:
              total > 0 ? `${((used / total) * 100).toFixed(1)}%` : "0%",
            virtual_allocation_human: formatBytes(
              (sr.virtual_allocation as number) ?? 0,
            ),
          },
        };

        return toolResult(JSON.stringify(enriched, null, 2));
      } catch (error) {
        return toolResult(`Error fetching SR: ${error}`, true);
      }
    },
  );

  // ── List VDIs ───────────────────────────────────────────────────────
  server.tool(
    "list_vdis",
    "List Virtual Disk Images (VDIs) in a specific Storage Repository. Returns disk name, size, usage, and whether it is a snapshot.",
    {
      sr_id: z
        .string()
        .describe("Storage Repository UUID or Xen Orchestra object ID"),
      snapshots_only: z
        .boolean()
        .optional()
        .default(false)
        .describe("Only return VDIs that are snapshots"),
      name_filter: z
        .string()
        .optional()
        .describe("Filter VDIs by name (case-insensitive substring match)"),
    },
    async ({ sr_id, snapshots_only, name_filter }) => {
      try {
        const vdis = await client.listVDIsInSR(sr_id);

        let filtered = vdis;

        if (snapshots_only) {
          filtered = filtered.filter((v) => v.is_a_snapshot);
        }

        if (name_filter) {
          const lc = name_filter.toLowerCase();
          filtered = filtered.filter((v) =>
            v.name_label?.toLowerCase().includes(lc),
          );
        }

        const summary = filtered.map((vdi) => ({
          id: vdi.id,
          uuid: vdi.uuid,
          name: vdi.name_label,
          description: vdi.name_description,
          virtual_size: formatBytes(vdi.virtual_size ?? vdi.size ?? 0),
          usage: formatBytes(vdi.usage ?? 0),
          is_snapshot: vdi.is_a_snapshot,
          snapshot_of: vdi.snapshot_of ?? null,
          snapshot_time: vdi.snapshot_time
            ? new Date(vdi.snapshot_time * 1000).toISOString()
            : null,
          sr: vdi.SR,
        }));

        return toolResult(
          `Found ${summary.length} VDI(s) in SR ${sr_id}:\n\n${JSON.stringify(summary, null, 2)}`,
        );
      } catch (error) {
        return toolResult(`Error listing VDIs: ${error}`, true);
      }
    },
  );
}
