export const appName = "answel";
export const docsRoute = "/docs";

// Public address of the site, used for canonical URLs, Open Graph and the sitemap.
export const siteUrl = "https://answel.com";

// Public addresses shown on the site, in the docs and in the navigation.
export const links = {
  app: "https://app.answel.com",
  signup: "https://app.answel.com/signup",
  login: "https://app.answel.com/login",
  status: "https://status.answel.com",
  support: "mailto:support@answel.com",
  supportEmail: "support@answel.com",
  privacyEmail: "privacy@answel.com",
  // The public mirror of the deployed code (AGPL). The working repository stays private.
  github: "https://github.com/kirako-ai/answel-source",
};

// "Edit on GitHub" links point at the MDX source of each page.
export const gitConfig = {
  user: "kirako-ai",
  repo: "answel-source",
  branch: "main",
  contentDir: "apps/site/content/docs",
};

// What we promise for support (decision of 2026-12-06, #56): a goal, not a contractual SLA.
export const supportReplyPromise = "Human reply within 1 business day, no contractual SLA.";
