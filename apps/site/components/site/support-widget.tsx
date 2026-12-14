import Script from "next/script";

/*
 * answel supports its own customers with the answel widget (decision of 2026-12-06).
 * Loaded only when both values are set at build time, so a local or preview build shows no chat.
 */
const convexUrl = process.env.NEXT_PUBLIC_ANSWEL_CONVEX_URL;
const workspaceId = process.env.NEXT_PUBLIC_ANSWEL_SUPPORT_WORKSPACE_ID;

export function SupportWidget() {
  if (!convexUrl || !workspaceId) return null;
  return (
    <Script
      id="answel-widget-loader"
      src="https://cdn.answel.com/widget.js"
      strategy="lazyOnload"
      data-answel-convex-url={convexUrl}
      data-answel-workspace-id={workspaceId}
    />
  );
}
