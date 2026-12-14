// Cloudflare for SaaS client: custom hostnames of the help centers (#190).
// The customer points `help.client.com` with a CNAME to HELP_CENTER_CNAME_TARGET; Cloudflare
// issues and renews the certificate and proxies the traffic to the zone's fallback origin,
// the web app. API v4, authenticated with a token limited to the zone's SSL and certificates.
// The token is never logged nor returned.

const API_BASE = "https://api.cloudflare.com/client/v4";

export type CloudflareConfig = {
  apiToken: string;
  zoneId: string;
  /** Hostname the customers' CNAME records point to, such as `customers.answel.com`. */
  cnameTarget: string;
};

/** Cloudflare settings of this deployment, or null when custom domains are not configured. */
export function getCloudflareConfig(): CloudflareConfig | null {
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const zoneId = process.env.CLOUDFLARE_ZONE_ID?.trim();
  const cnameTarget = process.env.HELP_CENTER_CNAME_TARGET?.trim().toLowerCase();
  if (!apiToken || !zoneId || !cnameTarget) {
    return null;
  }
  return { apiToken, zoneId, cnameTarget };
}

export class CloudflareError extends Error {
  constructor(
    readonly status: number,
    readonly codes: number[],
    message: string
  ) {
    super(message);
  }
}

/** DNS record the customer creates, as shown in the settings. */
export type CustomHostnameRecord = {
  purpose: "routing" | "ownership" | "certificate";
  type: "CNAME" | "TXT";
  name: string;
  value: string;
};

export type CustomHostnameState = {
  cloudflareId: string;
  status: string;
  sslStatus: string;
  records: CustomHostnameRecord[];
  verificationErrors: string[];
};

type ApiEnvelope<T> = {
  success?: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: T;
};

type CustomHostnameResult = {
  id?: string;
  hostname?: string;
  status?: string;
  ssl?: {
    status?: string;
    validation_records?: Array<{ txt_name?: string; txt_value?: string }>;
    validation_errors?: Array<{ message?: string }>;
  };
  ownership_verification?: { type?: string; name?: string; value?: string };
  verification_errors?: string[];
};

async function cloudflareRequest<T>(
  config: CloudflareConfig,
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown
): Promise<T> {
  const response = await fetch(`${API_BASE}/zones/${config.zoneId}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.apiToken}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload: ApiEnvelope<T> = {};
  try {
    payload = text ? (JSON.parse(text) as ApiEnvelope<T>) : {};
  } catch {
    // Not JSON: keep the status only
  }
  if (!response.ok || payload.success === false) {
    const errors = payload.errors ?? [];
    throw new CloudflareError(
      response.status,
      errors.map((error) => error.code ?? 0),
      errors
        .map((error) => error.message)
        .filter(Boolean)
        .join(" ") || `Cloudflare answered ${response.status}`
    );
  }
  return payload.result as T;
}

function toState(config: CloudflareConfig, result: CustomHostnameResult): CustomHostnameState {
  if (!result.id || !result.hostname) {
    throw new CloudflareError(500, [], "Cloudflare returned no custom hostname.");
  }
  const records: CustomHostnameRecord[] = [
    { purpose: "routing", type: "CNAME", name: result.hostname, value: config.cnameTarget },
  ];
  const ownership = result.ownership_verification;
  if (ownership?.type === "txt" && ownership.name && ownership.value) {
    records.push({ purpose: "ownership", type: "TXT", name: ownership.name, value: ownership.value });
  }
  for (const record of result.ssl?.validation_records ?? []) {
    if (record.txt_name && record.txt_value) {
      records.push({
        purpose: "certificate",
        type: "TXT",
        name: record.txt_name,
        value: record.txt_value,
      });
    }
  }
  const verificationErrors = [
    ...(result.verification_errors ?? []),
    ...(result.ssl?.validation_errors ?? []).flatMap((error) =>
      error.message ? [error.message] : []
    ),
  ];
  return {
    cloudflareId: result.id,
    status: result.status ?? "pending",
    sslStatus: result.ssl?.status ?? "initializing",
    records,
    verificationErrors,
  };
}

/** Registers a custom hostname; Cloudflare validates it over HTTP once the CNAME is in place. */
export async function createCustomHostname(
  config: CloudflareConfig,
  hostname: string
): Promise<CustomHostnameState> {
  const result = await cloudflareRequest<CustomHostnameResult>(config, "POST", "/custom_hostnames", {
    hostname,
    ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } },
  });
  return toState(config, result);
}

export async function getCustomHostname(
  config: CloudflareConfig,
  cloudflareId: string
): Promise<CustomHostnameState> {
  const result = await cloudflareRequest<CustomHostnameResult>(
    config,
    "GET",
    `/custom_hostnames/${encodeURIComponent(cloudflareId)}`
  );
  return toState(config, result);
}

/** Deletes a custom hostname. Already deleted counts as done. */
export async function deleteCustomHostname(
  config: CloudflareConfig,
  cloudflareId: string
): Promise<void> {
  try {
    await cloudflareRequest<unknown>(
      config,
      "DELETE",
      `/custom_hostnames/${encodeURIComponent(cloudflareId)}`
    );
  } catch (error) {
    if (error instanceof CloudflareError && error.status === 404) {
      return;
    }
    throw error;
  }
}

/** Active: the hostname is routed and its certificate is deployed. */
export function isCustomHostnameActive(state: { status: string; sslStatus: string }): boolean {
  return state.status === "active" && state.sslStatus === "active";
}

const FAILED_STATUSES = new Set(["blocked", "moved", "deleted", "pending_deletion"]);
const FAILED_SSL_STATUSES = new Set([
  "validation_timed_out",
  "issuance_timed_out",
  "deployment_timed_out",
  "initializing_timed_out",
  "expired",
  "deleted",
]);

export type CustomDomainState = "pending" | "active" | "failed";

export function customDomainState(state: { status: string; sslStatus: string }): CustomDomainState {
  if (isCustomHostnameActive(state)) {
    return "active";
  }
  if (FAILED_STATUSES.has(state.status) || FAILED_SSL_STATUSES.has(state.sslStatus)) {
    return "failed";
  }
  return "pending";
}
