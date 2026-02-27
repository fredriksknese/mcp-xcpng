import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { XcpngClient, formatBytes } from "../xcpng-client.js";

function toolResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], isError };
}

export function registerVmTools(server: McpServer, client: XcpngClient) {
  // ── List VMs ────────────────────────────────────────────────────────
  server.tool(
    "list_vms",
    "List all virtual machines managed by Xen Orchestra / XCP-ng. Returns name, power state, memory, CPU count, and host placement.",
    {
      power_state: z
        .enum(["Running", "Halted", "Suspended", "Paused"])
        .optional()
        .describe("Filter by power state"),
      name_filter: z
        .string()
        .optional()
        .describe("Filter VMs by name (case-insensitive substring match)"),
    },
    async ({ power_state, name_filter }) => {
      try {
        const vms = await client.listVMs();

        let filtered = vms;

        if (power_state) {
          filtered = filtered.filter(
            (vm) =>
              vm.power_state?.toLowerCase() === power_state.toLowerCase(),
          );
        }

        if (name_filter) {
          const lc = name_filter.toLowerCase();
          filtered = filtered.filter((vm) =>
            vm.name_label?.toLowerCase().includes(lc),
          );
        }

        const summary = filtered.map((vm) => ({
          id: vm.id,
          uuid: vm.uuid,
          name: vm.name_label,
          power_state: vm.power_state,
          memory_total: formatBytes(vm.memory?.size ?? 0),
          cpus: vm.CPUs?.number ?? 0,
          host: vm.$container,
          os: vm.os_version?.name ?? "Unknown",
          addresses: vm.addresses ?? {},
          tags: vm.tags ?? [],
        }));

        return toolResult(
          `Found ${summary.length} VM(s):\n\n${JSON.stringify(summary, null, 2)}`,
        );
      } catch (error) {
        return toolResult(`Error listing VMs: ${error}`, true);
      }
    },
  );

  // ── Get VM ──────────────────────────────────────────────────────────
  server.tool(
    "get_vm",
    "Get detailed information about a specific VM by its UUID or XO object ID.",
    {
      id: z
        .string()
        .describe("VM UUID or Xen Orchestra object ID"),
    },
    async ({ id }) => {
      try {
        const vm = await client.getVM(id);
        return toolResult(JSON.stringify(vm, null, 2));
      } catch (error) {
        return toolResult(`Error fetching VM: ${error}`, true);
      }
    },
  );

  // ── Start VM ────────────────────────────────────────────────────────
  server.tool(
    "start_vm",
    "Start a halted or suspended VM. The VM must be in a Halted or Suspended state.",
    {
      id: z
        .string()
        .describe("VM UUID or Xen Orchestra object ID"),
    },
    async ({ id }) => {
      try {
        await client.vmAction(id, "start");
        return toolResult(`VM ${id} start action triggered successfully.`);
      } catch (error) {
        return toolResult(`Error starting VM: ${error}`, true);
      }
    },
  );

  // ── Stop VM ─────────────────────────────────────────────────────────
  server.tool(
    "stop_vm",
    "Stop (shut down) a running VM. Use force=true for a hard power-off if the clean shutdown fails.",
    {
      id: z
        .string()
        .describe("VM UUID or Xen Orchestra object ID"),
      force: z
        .boolean()
        .optional()
        .default(false)
        .describe(
          "Force hard power-off instead of clean shutdown. Default: false (clean shutdown).",
        ),
    },
    async ({ id, force }) => {
      try {
        const action = force ? "hard_shutdown" : "clean_shutdown";
        await client.vmAction(id, action);
        return toolResult(
          `VM ${id} ${force ? "hard power-off" : "clean shutdown"} action triggered successfully.`,
        );
      } catch (error) {
        return toolResult(`Error stopping VM: ${error}`, true);
      }
    },
  );

  // ── Suspend VM ──────────────────────────────────────────────────────
  server.tool(
    "suspend_vm",
    "Suspend a running VM, saving its memory state to disk. The VM must be in Running state.",
    {
      id: z
        .string()
        .describe("VM UUID or Xen Orchestra object ID"),
    },
    async ({ id }) => {
      try {
        await client.vmAction(id, "suspend");
        return toolResult(`VM ${id} suspend action triggered successfully.`);
      } catch (error) {
        return toolResult(`Error suspending VM: ${error}`, true);
      }
    },
  );

  // ── Resume VM ───────────────────────────────────────────────────────
  server.tool(
    "resume_vm",
    "Resume a suspended VM, restoring it to running state from its saved memory.",
    {
      id: z
        .string()
        .describe("VM UUID or Xen Orchestra object ID"),
    },
    async ({ id }) => {
      try {
        await client.vmAction(id, "resume");
        return toolResult(`VM ${id} resume action triggered successfully.`);
      } catch (error) {
        return toolResult(`Error resuming VM: ${error}`, true);
      }
    },
  );

  // ── Reboot VM ───────────────────────────────────────────────────────
  server.tool(
    "reboot_vm",
    "Reboot a running VM. Use force=true for a hard reboot if the clean reboot fails.",
    {
      id: z
        .string()
        .describe("VM UUID or Xen Orchestra object ID"),
      force: z
        .boolean()
        .optional()
        .default(false)
        .describe(
          "Force hard reboot instead of clean reboot. Default: false (clean reboot).",
        ),
    },
    async ({ id, force }) => {
      try {
        const action = force ? "hard_reboot" : "clean_reboot";
        await client.vmAction(id, action);
        return toolResult(
          `VM ${id} ${force ? "hard reboot" : "clean reboot"} action triggered successfully.`,
        );
      } catch (error) {
        return toolResult(`Error rebooting VM: ${error}`, true);
      }
    },
  );
}
