export interface XcpngConfig {
  host: string;
  username: string;
  password: string;
  allowSelfSigned: boolean;
}

export interface XoVM {
  id: string;
  uuid: string;
  name_label: string;
  power_state: string;
  memory: {
    size: number;
    dynamic: [number, number];
    static: [number, number];
  };
  CPUs: {
    number: number;
    max: number;
  };
  $container: string;
  os_version?: Record<string, string>;
  addresses?: Record<string, string>;
  snapshots?: string[];
  tags?: string[];
  [key: string]: unknown;
}

export interface XoHost {
  id: string;
  uuid: string;
  name_label: string;
  name_description: string;
  address: string;
  enabled: boolean;
  version: string;
  productBrand: string;
  cpus: {
    cores: number;
    sockets: number;
  };
  memory: {
    size: number;
    usage: number;
  };
  power_state: string;
  tags?: string[];
  [key: string]: unknown;
}

export interface XoSR {
  id: string;
  uuid: string;
  name_label: string;
  name_description: string;
  SR_type: string;
  size: number;
  physical_size: number;
  physical_utilisation: number;
  virtual_allocation: number;
  shared: boolean;
  VDIs?: string[];
  [key: string]: unknown;
}

export interface XoVDI {
  id: string;
  uuid: string;
  name_label: string;
  name_description: string;
  size: number;
  virtual_size: number;
  usage: number;
  SR: string;
  VBDs?: string[];
  snapshot_of?: string;
  is_a_snapshot: boolean;
  snapshot_time?: number;
  [key: string]: unknown;
}

export class XcpngClient {
  private baseUrl: string;
  private cookie: string | null = null;

  constructor(private config: XcpngConfig) {
    this.baseUrl = `https://${config.host}/rest/v0`;

    if (config.allowSelfSigned) {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    }
  }

  async login(): Promise<void> {
    if (this.cookie) {
      return;
    }

    const response = await fetch(`${this.baseUrl}/session`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: this.config.username,
        password: this.config.password,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `XO authentication failed (${response.status}): ${errorText}`,
      );
    }

    const setCookie = response.headers.get("set-cookie");
    if (!setCookie) {
      throw new Error("XO authentication succeeded but no session cookie returned");
    }

    // Extract the cookie value (typically "authenticationToken=..." or "session=...")
    this.cookie = setCookie.split(";")[0];
  }

  private async request<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    params?: Record<string, string>,
  ): Promise<T> {
    await this.login();

    const url = new URL(`${this.baseUrl}/${path}`);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
      }
    }

    const options: RequestInit = {
      method,
      headers: {
        Cookie: this.cookie!,
        "Content-Type": "application/json",
      },
    };

    if (body && (method === "POST" || method === "PUT" || method === "PATCH")) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(url.toString(), options);

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `XO API error (${response.status}): ${errorText}`,
      );
    }

    // 204 No Content
    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get("content-type");
    if (contentType?.includes("application/json")) {
      return response.json() as Promise<T>;
    }
    return response.text() as Promise<T>;
  }

  async get<T = unknown>(
    path: string,
    params?: Record<string, string>,
  ): Promise<T> {
    return this.request<T>("GET", path, undefined, params);
  }

  async post<T = unknown>(
    path: string,
    body?: unknown,
    params?: Record<string, string>,
  ): Promise<T> {
    return this.request<T>("POST", path, body, params);
  }

  async delete<T = unknown>(
    path: string,
    params?: Record<string, string>,
  ): Promise<T> {
    return this.request<T>("DELETE", path, undefined, params);
  }

  // ── VM helpers ────────────────────────────────────────────────────────

  async listVMs(): Promise<XoVM[]> {
    // XO REST returns an object keyed by ID or an array depending on version
    const result = await this.get<Record<string, XoVM> | XoVM[]>("vms");
    return normalizeCollection<XoVM>(result);
  }

  async getVM(id: string): Promise<XoVM> {
    return this.get<XoVM>(`vms/${id}`);
  }

  async vmAction(id: string, action: string): Promise<void> {
    await this.post<void>(`vms/${id}/actions/${action}`);
  }

  // ── Host helpers ──────────────────────────────────────────────────────

  async listHosts(): Promise<XoHost[]> {
    const result = await this.get<Record<string, XoHost> | XoHost[]>("hosts");
    return normalizeCollection<XoHost>(result);
  }

  async getHost(id: string): Promise<XoHost> {
    return this.get<XoHost>(`hosts/${id}`);
  }

  async getHostStats(id: string, granularity: string): Promise<unknown> {
    return this.get<unknown>(`hosts/${id}/stats`, { granularity });
  }

  // ── SR helpers ────────────────────────────────────────────────────────

  async listSRs(): Promise<XoSR[]> {
    const result = await this.get<Record<string, XoSR> | XoSR[]>("srs");
    return normalizeCollection<XoSR>(result);
  }

  async getSR(id: string): Promise<XoSR> {
    return this.get<XoSR>(`srs/${id}`);
  }

  async listVDIsInSR(srId: string): Promise<XoVDI[]> {
    const result = await this.get<Record<string, XoVDI> | XoVDI[]>(
      `srs/${srId}/vdis`,
    );
    return normalizeCollection<XoVDI>(result);
  }

  // ── Snapshot helpers ──────────────────────────────────────────────────

  async listSnapshots(vmId?: string): Promise<XoVDI[]> {
    if (vmId) {
      const result = await this.get<Record<string, XoVDI> | XoVDI[]>(
        `vms/${vmId}/snapshots`,
      );
      return normalizeCollection<XoVDI>(result);
    }
    // List all snapshots across all VMs via VDIs filtered by is_a_snapshot
    const result = await this.get<Record<string, XoVDI> | XoVDI[]>("vdis");
    const all = normalizeCollection<XoVDI>(result);
    return all.filter((v) => v.is_a_snapshot);
  }

  async createSnapshot(vmId: string, name: string): Promise<unknown> {
    return this.post<unknown>(`vms/${vmId}/actions/snapshot`, {
      name_label: name,
    });
  }

  async deleteSnapshot(snapshotId: string): Promise<void> {
    await this.delete<void>(`vdis/${snapshotId}`);
  }
}

// ── Utility ────────────────────────────────────────────────────────────────

function normalizeCollection<T>(
  data: Record<string, T> | T[],
): T[] {
  if (Array.isArray(data)) {
    return data;
  }
  if (data && typeof data === "object") {
    return Object.values(data);
  }
  return [];
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${units[i]}`;
}
