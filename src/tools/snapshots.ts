import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { XcpngClient, formatBytes } from "../xcpng-client.js";

function toolResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], isError };
}

export function registerSnapshotTools(
  server: McpServer,
  client: XcpngClient,
) {
  // ── List Snapshots ──────────────────────────────────────────────────
  server.tool(
    "list_snapshots",
    "List VM snapshots. Optionally filter by VM to get snapshots for a specific virtual machine.",
    {
      vm_id: z
        .string()
        .optional()
        .describe(
          "VM UUID or Xen Orchestra object ID. Omit to list all snapshots across all VMs.",
        ),
      name_filter: z
        .string()
        .optional()
        .describe(
          "Filter snapshots by name (case-insensitive substring match)",
        ),
    },
    async ({ vm_id, name_filter }) => {
      try {
        const snapshots = await client.listSnapshots(vm_id);

        let filtered = snapshots;

        if (name_filter) {
          const lc = name_filter.toLowerCase();
          filtered = filtered.filter((s) =>
            s.name_label?.toLowerCase().includes(lc),
          );
        }

        const summary = filtered.map((snap) => ({
          id: snap.id,
          uuid: snap.uuid,
          name: snap.name_label,
          description: snap.name_description,
          snapshot_of: snap.snapshot_of ?? null,
          snapshot_time: snap.snapshot_time
            ? new Date(snap.snapshot_time * 1000).toISOString()
            : null,
          size: formatBytes(snap.virtual_size ?? snap.size ?? 0),
          usage: formatBytes(snap.usage ?? 0),
          sr: snap.SR,
        }));

        const scope = vm_id ? `VM ${vm_id}` : "all VMs";
        return toolResult(
          `Found ${summary.length} snapshot(s) for ${scope}:\n\n${JSON.stringify(summary, null, 2)}`,
        );
      } catch (error) {
        return toolResult(`Error listing snapshots: ${error}`, true);
      }
    },
  );

  // ── Create Snapshot ─────────────────────────────────────────────────
  server.tool(
    "create_snapshot",
    "Create a snapshot of a VM. The snapshot captures the current disk and memory state.",
    {
      vm_id: z
        .string()
        .describe("VM UUID or Xen Orchestra object ID"),
      name: z
        .string()
        .describe(
          "Name for the snapshot (e.g., 'pre-upgrade-2026-02-27' or 'baseline')",
        ),
    },
    async ({ vm_id, name }) => {
      try {
        const result = await client.createSnapshot(vm_id, name);
        return toolResult(
          `Snapshot '${name}' created successfully for VM ${vm_id}.\n\n${JSON.stringify(result, null, 2)}`,
        );
      } catch (error) {
        return toolResult(`Error creating snapshot: ${error}`, true);
      }
    },
  );

  // ── Delete Snapshot ─────────────────────────────────────────────────
  server.tool(
    "delete_snapshot",
    "Delete a VM snapshot by its UUID or Xen Orchestra object ID. This action is irreversible.",
    {
      snapshot_id: z
        .string()
        .describe(
          "Snapshot VDI UUID or Xen Orchestra object ID. Get this from list_snapshots.",
        ),
    },
    async ({ snapshot_id }) => {
      try {
        await client.deleteSnapshot(snapshot_id);
        return toolResult(
          `Snapshot ${snapshot_id} deleted successfully.`,
        );
      } catch (error) {
        return toolResult(`Error deleting snapshot: ${error}`, true);
      }
    },
  );

  // ── Revert to Snapshot ──────────────────────────────────────────────
  server.tool(
    "revert_vm_to_snapshot",
    "Revert a VM to a previous snapshot. WARNING: This will discard all changes made since the snapshot was taken. The VM must be halted first.",
    {
      vm_id: z
        .string()
        .describe("VM UUID or Xen Orchestra object ID"),
      snapshot_id: z
        .string()
        .describe(
          "Snapshot VDI UUID or Xen Orchestra object ID to revert to. Get this from list_snapshots.",
        ),
    },
    async ({ vm_id, snapshot_id }) => {
      try {
        const result = await client.post<unknown>(
          `vms/${vm_id}/actions/revert`,
          { snapshotId: snapshot_id },
        );
        return toolResult(
          `VM ${vm_id} reverted to snapshot ${snapshot_id} successfully.\n\n${JSON.stringify(result, null, 2)}`,
        );
      } catch (error) {
        return toolResult(`Error reverting VM to snapshot: ${error}`, true);
      }
    },
  );
}
