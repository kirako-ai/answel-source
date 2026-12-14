// Amazon SES (API v2) client for campaign and series e-mails (#25, decision of 2026-12-11).
// Requests are signed with aws4fetch (SigV4 over fetch), which runs in the Convex runtime.
// Each workspace is an SES tenant: its domain and the configuration set are associated with it,
// and every e-mail is sent on its behalf, so that SES tracks each workspace's reputation apart.

import { AwsClient } from "aws4fetch";

export type SesConfig = {
  client: AwsClient;
  region: string;
  accountId: string;
  configurationSet: string;
};

/** SES settings of this deployment, or null when e-mail sending is not configured. */
export function getSesConfig(): SesConfig | null {
  const region = process.env.SES_REGION?.trim() || "us-east-1";
  const accountId = process.env.SES_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.SES_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.SES_SECRET_ACCESS_KEY?.trim();
  const configurationSet = process.env.SES_CONFIGURATION_SET?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !configurationSet) {
    return null;
  }
  return {
    // No retries inside aws4fetch: throttled e-mails are rescheduled by the caller
    client: new AwsClient({ accessKeyId, secretAccessKey, service: "ses", region, retries: 0 }),
    region,
    accountId,
    configurationSet,
  };
}

export class SesError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

async function sesRequest<T>(
  config: SesConfig,
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown
): Promise<T> {
  const response = await config.client.fetch(
    `https://email.${config.region}.amazonaws.com${path}`,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }
  );
  const text = await response.text();
  if (!response.ok) {
    let payload: { message?: string; Message?: string; __type?: string } = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      // Not JSON: keep the status only
    }
    const rawCode = response.headers.get("x-amzn-ErrorType") ?? payload.__type ?? "";
    // "NotFoundException:http://..." or "com.amazon...#NotFoundException"
    const code = rawCode.split(":")[0].split("#").pop() ?? "";
    throw new SesError(
      response.status,
      code,
      payload.message ?? payload.Message ?? `SES answered ${response.status}`
    );
  }
  return (text ? JSON.parse(text) : {}) as T;
}

export function isSesThrottle(error: unknown): boolean {
  return (
    error instanceof SesError &&
    (error.status === 429 ||
      error.code === "TooManyRequestsException" ||
      error.code === "ThrottlingException" ||
      error.code === "Throttling" ||
      error.code === "LimitExceededException" ||
      // The documented messages, whatever the code: "Daily message quota exceeded",
      // "Maximum sending rate exceeded"
      /quota exceeded|rate exceeded/i.test(error.message))
  );
}

/** The account's 24-hour sending quota is used up: retrying within seconds is useless. */
export function isSesDailyQuotaExceeded(error: unknown): boolean {
  return error instanceof SesError && /daily message quota/i.test(error.message);
}

/** Sending is paused for the whole account or for the workspace's tenant. */
export function isSesSendingPaused(error: unknown): boolean {
  return (
    error instanceof SesError &&
    (error.code === "SendingPausedException" || error.code === "AccountSuspendedException")
  );
}

export function tenantName(workspaceId: string): string {
  return `answel-${workspaceId}`;
}

function identityArn(config: SesConfig, domain: string): string {
  return `arn:aws:ses:${config.region}:${config.accountId}:identity/${domain}`;
}

function configurationSetArn(config: SesConfig): string {
  return `arn:aws:ses:${config.region}:${config.accountId}:configuration-set/${config.configurationSet}`;
}

// ---------------------------------------------------------------------------
// Sending

export type OutgoingEmail = {
  from: string;
  to: string | string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string[];
  headers: Record<string, string>;
  tags: Array<{ name: string; value: string }>;
};

/** Sends one e-mail on behalf of the workspace's tenant and returns the SES message id. */
export async function sendSesEmail(
  config: SesConfig,
  workspaceId: string,
  email: OutgoingEmail
): Promise<string> {
  const result = await sesRequest<{ MessageId?: string }>(
    config,
    "POST",
    "/v2/email/outbound-emails",
    {
      FromEmailAddress: email.from,
      ...(email.replyTo?.length ? { ReplyToAddresses: email.replyTo } : {}),
      Destination: {
        ToAddresses: Array.isArray(email.to) ? email.to : [email.to],
        ...(email.cc?.length ? { CcAddresses: email.cc } : {}),
        ...(email.bcc?.length ? { BccAddresses: email.bcc } : {}),
      },
      Content: {
        Simple: {
          Subject: { Data: email.subject, Charset: "UTF-8" },
          Body: {
            Html: { Data: email.html, Charset: "UTF-8" },
            ...(email.text ? { Text: { Data: email.text, Charset: "UTF-8" } } : {}),
          },
          Headers: Object.entries(email.headers).map(([Name, Value]) => ({ Name, Value })),
        },
      },
      EmailTags: email.tags.map((tag) => ({ Name: tag.name, Value: tag.value })),
      ConfigurationSetName: config.configurationSet,
      TenantName: tenantName(workspaceId),
    }
  );
  if (!result.MessageId) {
    throw new SesError(500, "MissingMessageId", "SES returned no message id.");
  }
  return result.MessageId;
}

// ---------------------------------------------------------------------------
// Domains

export type SesDomainStatus =
  | "not_started"
  | "pending"
  | "verified"
  | "failed"
  | "temporary_failure";

export type SesDomainRecord = {
  record: string;
  type: string;
  name: string;
  value: string;
  status: string;
};

type SesIdentity = {
  VerificationStatus?: string;
  DkimAttributes?: { Status?: string; Tokens?: string[] };
};

export function toSesDomainStatus(status: string | undefined): SesDomainStatus {
  switch (status) {
    case "SUCCESS":
      return "verified";
    case "FAILED":
      return "failed";
    case "TEMPORARY_FAILURE":
      return "temporary_failure";
    case "NOT_STARTED":
      return "not_started";
    default:
      return "pending";
  }
}

/** Easy DKIM CNAME records, plus a DMARC record that Gmail and Yahoo expect from bulk senders. */
export function dkimRecords(
  domain: string,
  tokens: string[],
  verified: boolean
): SesDomainRecord[] {
  return [
    ...tokens.map((token) => ({
      record: "DKIM",
      type: "CNAME",
      name: `${token}._domainkey.${domain}`,
      value: `${token}.dkim.amazonses.com`,
      status: verified ? "verified" : "pending",
    })),
    {
      record: "DMARC",
      type: "TXT",
      name: `_dmarc.${domain}`,
      value: "v=DMARC1; p=none;",
      status: "recommended",
    },
  ];
}

export type SesDomainState = { status: SesDomainStatus; records: SesDomainRecord[] };

function domainState(domain: string, identity: SesIdentity): SesDomainState {
  const status = toSesDomainStatus(identity.VerificationStatus ?? identity.DkimAttributes?.Status);
  return {
    status,
    records: dkimRecords(domain, identity.DkimAttributes?.Tokens ?? [], status === "verified"),
  };
}

async function ignoring(codes: string[], task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch (error) {
    if (!(error instanceof SesError) || !codes.includes(error.code)) {
      throw error;
    }
  }
}

/**
 * Creates the domain identity (Easy DKIM) and associates it, with the configuration set, to the
 * workspace's tenant. An identity left in SES by an earlier attempt is reused.
 */
export async function createSesDomain(
  config: SesConfig,
  workspaceId: string,
  domain: string
): Promise<SesDomainState> {
  const tenant = tenantName(workspaceId);
  await ignoring(["AlreadyExistsException"], () =>
    sesRequest(config, "POST", "/v2/email/tenants", { TenantName: tenant })
  );

  let identity: SesIdentity;
  try {
    identity = await sesRequest<SesIdentity>(config, "POST", "/v2/email/identities", {
      EmailIdentity: domain,
      ConfigurationSetName: config.configurationSet,
    });
  } catch (error) {
    if (!(error instanceof SesError) || error.code !== "AlreadyExistsException") {
      throw error;
    }
    identity = await sesRequest<SesIdentity>(
      config,
      "GET",
      `/v2/email/identities/${encodeURIComponent(domain)}`
    );
  }

  for (const resourceArn of [identityArn(config, domain), configurationSetArn(config)]) {
    await ignoring(["AlreadyExistsException"], () =>
      sesRequest(config, "POST", "/v2/email/tenants/resources", {
        TenantName: tenant,
        ResourceArn: resourceArn,
      })
    );
  }
  return domainState(domain, identity);
}

export async function getSesDomain(config: SesConfig, domain: string): Promise<SesDomainState> {
  const identity = await sesRequest<SesIdentity>(
    config,
    "GET",
    `/v2/email/identities/${encodeURIComponent(domain)}`
  );
  return domainState(domain, identity);
}

/** Removes the identity from the tenant, then from SES. The tenant itself is kept. */
export async function deleteSesDomain(
  config: SesConfig,
  workspaceId: string,
  domain: string
): Promise<void> {
  await ignoring(["NotFoundException"], () =>
    sesRequest(config, "POST", "/v2/email/tenants/resources/delete", {
      TenantName: tenantName(workspaceId),
      ResourceArn: identityArn(config, domain),
    })
  );
  await ignoring(["NotFoundException"], () =>
    sesRequest(config, "DELETE", `/v2/email/identities/${encodeURIComponent(domain)}`)
  );
}
