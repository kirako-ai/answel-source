import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";

/**
 * Public help center identifier of a workspace: the `<identifier>` in
 * `help.answel.com/<identifier>` (#188). Lowercase letters, digits and single hyphens.
 */

export const HELP_CENTER_SLUG_MIN_LENGTH = 3;
export const HELP_CENTER_SLUG_MAX_LENGTH = 48;

const HELP_CENTER_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FALLBACK_HELP_CENTER_SLUG = "help-center";
const MAX_NUMBERED_ATTEMPTS = 50;

/**
 * Identifiers that would clash with routes of the help host, the app, or that could
 * mislead visitors. Compared after normalization.
 */
export const RESERVED_HELP_CENTER_SLUGS: ReadonlySet<string> = new Set([
  "about",
  "account",
  "admin",
  "administrator",
  "answel",
  "api",
  "app",
  "articles",
  "assets",
  "auth",
  "billing",
  "blog",
  "cdn",
  "collections",
  "contact",
  "custom",
  "dashboard",
  "demo",
  "docs",
  "favicon",
  "hc",
  "help",
  "home",
  "kirako",
  "legal",
  "login",
  "logout",
  "mail",
  "new",
  "null",
  "privacy",
  "public",
  "robots",
  "root",
  "search",
  "security",
  "settings",
  "signin",
  "signup",
  "sitemap",
  "static",
  "status",
  "support",
  "system",
  "terms",
  "undefined",
  "well-known",
  "widget",
  "www",
]);

export type HelpCenterSlugValidation =
  | { valid: true; slug: string }
  | { valid: false; slug: string; reason: string };

export function normalizeHelpCenterSlug(value: string): string {
  return value.trim().toLowerCase();
}

/** Checks an identifier typed by an admin. Does not check uniqueness. */
export function validateHelpCenterSlug(value: string): HelpCenterSlugValidation {
  const slug = normalizeHelpCenterSlug(value);
  if (slug.length < HELP_CENTER_SLUG_MIN_LENGTH || slug.length > HELP_CENTER_SLUG_MAX_LENGTH) {
    return {
      valid: false,
      slug,
      reason: `The address must be ${HELP_CENTER_SLUG_MIN_LENGTH} to ${HELP_CENTER_SLUG_MAX_LENGTH} characters long.`,
    };
  }
  if (!HELP_CENTER_SLUG_PATTERN.test(slug)) {
    return {
      valid: false,
      slug,
      reason:
        "Use lowercase letters, digits and single hyphens, without a hyphen at the start or end.",
    };
  }
  if (RESERVED_HELP_CENTER_SLUGS.has(slug)) {
    return { valid: false, slug, reason: "This address is reserved. Choose another one." };
  }
  return { valid: true, slug };
}

/** Turns a workspace name into a candidate identifier ("Société Générale" -> "societe-generale"). */
export function slugifyHelpCenterName(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, HELP_CENTER_SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");

  if (!slug) {
    return FALLBACK_HELP_CENTER_SLUG;
  }
  const validation = validateHelpCenterSlug(slug);
  if (validation.valid) {
    return slug;
  }
  // Too short or reserved: keep the name recognizable and make it valid.
  return `${slug}-help`.slice(0, HELP_CENTER_SLUG_MAX_LENGTH);
}

type DatabaseReader = GenericDatabaseReader<DataModel>;

export async function getWorkspaceByHelpCenterSlug(
  db: DatabaseReader,
  slug: string
): Promise<Doc<"workspaces"> | null> {
  return await db
    .query("workspaces")
    .withIndex("by_help_center_slug", (q) => q.eq("helpCenterSlug", slug))
    .first();
}

export async function isHelpCenterSlugTaken(
  db: DatabaseReader,
  slug: string,
  excludeWorkspaceId?: Id<"workspaces">
): Promise<boolean> {
  const existing = await getWorkspaceByHelpCenterSlug(db, slug);
  return Boolean(existing && existing._id !== excludeWorkspaceId);
}

function withSuffix(base: string, suffix: string): string {
  const head = base
    .slice(0, HELP_CENTER_SLUG_MAX_LENGTH - suffix.length - 1)
    .replace(/-+$/g, "");
  return `${head}-${suffix}`;
}

/** Generates a free identifier from a workspace name: `acme`, then `acme-2`, `acme-3`... */
export async function generateUniqueHelpCenterSlug(
  db: DatabaseReader,
  workspaceName: string,
  excludeWorkspaceId?: Id<"workspaces">
): Promise<string> {
  const base = slugifyHelpCenterName(workspaceName);
  if (!(await isHelpCenterSlugTaken(db, base, excludeWorkspaceId))) {
    return base;
  }
  for (let counter = 2; counter <= MAX_NUMBERED_ATTEMPTS; counter++) {
    const candidate = withSuffix(base, String(counter));
    if (!(await isHelpCenterSlugTaken(db, candidate, excludeWorkspaceId))) {
      return candidate;
    }
  }
  for (;;) {
    const candidate = withSuffix(base, Math.random().toString(36).slice(2, 8));
    if (!(await isHelpCenterSlugTaken(db, candidate, excludeWorkspaceId))) {
      return candidate;
    }
  }
}

const DEFAULT_HELP_CENTER_SLUG_PREFIX = "workspace";

/**
 * Identifier for a workspace that has no name of its own yet (sign-up): `workspace-k3j9x2`.
 * Never built from the default name, which holds the creator's name or e-mail address (#470).
 */
export async function generateDefaultHelpCenterSlug(db: DatabaseReader): Promise<string> {
  for (;;) {
    const candidate = withSuffix(
      DEFAULT_HELP_CENTER_SLUG_PREFIX,
      Math.random().toString(36).slice(2, 8).padEnd(6, "0")
    );
    if (!(await isHelpCenterSlugTaken(db, candidate))) {
      return candidate;
    }
  }
}
