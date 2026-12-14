// Validation of the custom domain of a help center (#190), such as `help.client.com`.

/** Domains of answel itself: never accepted as a customer's custom domain. */
const RESERVED_DOMAINS = ["answel.com"];

/**
 * Common two-label public suffixes: `client.co.uk` is an apex domain, `help.client.co.uk` is
 * not. Without the full public suffix list, other countries' suffixes are treated like `.com`.
 */
const TWO_LABEL_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "me.uk",
  "ac.uk",
  "gov.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.nz",
  "org.nz",
  "co.jp",
  "ne.jp",
  "or.jp",
  "com.br",
  "com.mx",
  "com.ar",
  "co.za",
  "co.in",
  "co.il",
  "co.kr",
  "com.cn",
  "com.tw",
  "com.hk",
  "com.sg",
  "com.tr",
  "com.es",
  "com.pl",
  "gouv.fr",
  "asso.fr",
]);

const LABEL_PATTERN = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const TLD_PATTERN = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const MAX_HOSTNAME_LENGTH = 253;

export type HostnameValidation =
  | { valid: true; hostname: string }
  | { valid: false; reason: string };

/** Lowercases and trims a typed hostname; tolerates a pasted URL (`https://help.client.com/`). */
export function normalizeHostname(input: string): string {
  let value = input.trim().toLowerCase();
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  value = value.split(/[/?#]/)[0] ?? "";
  value = value.replace(/:\d+$/, "");
  return value.replace(/\.$/, "");
}

function isWithin(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/** Parent domain of a hostname (`customers.answel.com` -> `answel.com`), when it has one. */
function parentDomain(hostname: string): string | null {
  const labels = hostname.split(".");
  return labels.length > 2 ? labels.slice(1).join(".") : null;
}

/**
 * Validates a custom domain. It must be a subdomain (`help.client.com`, not `client.com`):
 * the customer points it with a CNAME, which an apex domain cannot hold. Non-ASCII names are
 * refused: they must be typed in their ASCII (punycode) form, `xn--...`.
 */
export function validateCustomHostname(
  input: string,
  options: { cnameTarget?: string | null } = {}
): HostnameValidation {
  const hostname = normalizeHostname(input);
  if (!hostname) {
    return { valid: false, reason: "Enter a domain such as help.example.com." };
  }
  // eslint-disable-next-line no-control-regex
  if (/[^\x00-\x7f]/.test(hostname)) {
    return {
      valid: false,
      reason: "Enter the domain in its ASCII form (punycode, starting with xn--).",
    };
  }
  if (hostname.length > MAX_HOSTNAME_LENGTH) {
    return { valid: false, reason: "This domain is too long." };
  }
  const labels = hostname.split(".");
  if (!labels.every((label) => LABEL_PATTERN.test(label))) {
    return {
      valid: false,
      reason: "Enter a valid domain: letters, digits, hyphens and dots only.",
    };
  }
  if (labels.length < 2 || !TLD_PATTERN.test(labels[labels.length - 1])) {
    return { valid: false, reason: "Enter a valid domain such as help.example.com." };
  }

  const reserved = [...RESERVED_DOMAINS];
  const target = options.cnameTarget ? normalizeHostname(options.cnameTarget) : "";
  if (target) {
    reserved.push(target);
    const parent = parentDomain(target);
    if (parent) {
      reserved.push(parent);
    }
  }
  if (reserved.some((domain) => isWithin(hostname, domain))) {
    return { valid: false, reason: "Use a domain of your own." };
  }

  const suffix = labels.slice(-2).join(".");
  const apexLabels = TWO_LABEL_SUFFIXES.has(suffix) ? 3 : 2;
  if (labels.length <= apexLabels) {
    return {
      valid: false,
      reason: `Use a subdomain such as help.${hostname}: a root domain cannot point to answel.`,
    };
  }
  return { valid: true, hostname };
}
