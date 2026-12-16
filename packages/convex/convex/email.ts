import { Resend } from "resend";
import { renderMemberEmail, type RenderedEmail } from "./lib/emailLayout";

const DEFAULT_EMAIL_FROM = "answel <noreply@answel.com>";

export type OutgoingEmail = { subject: string; html: string; text?: string };

/**
 * The sender of answel's e-mails (`EMAIL_FROM`), optionally under another display name: e-mails
 * to a customer's visitors carry the customer's name, never "answel" (#391).
 */
export function emailFrom(displayName?: string): string {
  const configured = process.env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM;
  const name = displayName?.replace(/["\\\r\n<>]/g, "").trim();
  if (!name) {
    return configured;
  }
  const address = configured.match(/<([^>]+)>/)?.[1] ?? configured;
  return `"${name}" <${address.trim()}>`;
}

export async function sendEmail(
  to: string,
  email: OutgoingEmail,
  options: { fromName?: string } = {}
): Promise<{ success: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY not configured");
    return { success: false, error: "Email service not configured" };
  }

  const resend = new Resend(apiKey);

  try {
    const response = await resend.emails.send({
      from: emailFrom(options.fromName),
      to,
      subject: email.subject,
      html: email.html,
      ...(email.text ? { text: email.text } : {}),
    });
    if (response?.error) {
      const errorMessage =
        typeof response.error === "object" &&
        "message" in response.error &&
        response.error.message
          ? String(response.error.message)
          : "Failed to send email";
      console.error("Failed to send email:", response.error);
      return { success: false, error: errorMessage };
    }
    return { success: true };
  } catch (error) {
    console.error("Failed to send email:", error);
    const errorMessage =
      error instanceof Error && error.message ? error.message : "Failed to send email";
    return { success: false, error: errorMessage };
  }
}

/** Sign-in code (Convex Auth, `ResendOTP` in authConvex.ts). */
export function buildSignInCodeEmail(code: string): RenderedEmail {
  return renderMemberEmail({
    subject: "Your answel verification code",
    preheader: `${code} is your answel code. It expires in 10 minutes.`,
    label: "Sign-in",
    title: "Sign in to answel",
    blocks: [
      {
        type: "paragraph",
        content: "Enter this code in the sign-in window. It expires in 10 minutes.",
      },
      { type: "code", label: "Verification code", code },
      {
        type: "paragraph",
        tone: "faint",
        content:
          "Didn't try to sign in? You can ignore this e-mail, nobody can get in without the code.",
      },
    ],
    footer: ["You get this e-mail because someone entered this address on answel."],
  });
}

/** Invitation of an address that has no account yet. */
export function buildInvitationEmail(
  workspaceName: string,
  inviterName: string,
  link: string
): RenderedEmail {
  return renderMemberEmail({
    subject: `You've been invited to ${workspaceName} on answel`,
    preheader: `${inviterName} invited you to join ${workspaceName}.`,
    label: "Invitation",
    title: `Join ${workspaceName} on answel`,
    blocks: [
      {
        type: "paragraph",
        content: [
          { strong: inviterName },
          " invited you to join ",
          { strong: workspaceName },
          ", to answer its customers from a shared inbox.",
        ],
      },
      { type: "button", label: "Accept invitation", url: link },
      {
        type: "paragraph",
        tone: "faint",
        content: "Didn't expect this invitation? You can ignore this e-mail.",
      },
    ],
    footer: [`You get this e-mail because ${inviterName} invited this address on answel.`],
  });
}

/** An address that already has an account is added to the workspace directly. */
export function buildWorkspaceAddedEmail(
  workspaceName: string,
  inviterName: string,
  appUrl: string
): RenderedEmail {
  return renderMemberEmail({
    subject: `You've been added to ${workspaceName} on answel`,
    preheader: `${inviterName} added you to ${workspaceName}.`,
    label: "Workspace",
    title: `You've joined ${workspaceName}`,
    blocks: [
      {
        type: "paragraph",
        content: [
          { strong: inviterName },
          " added you to ",
          { strong: workspaceName },
          ". It is now in your workspace list.",
        ],
      },
      { type: "button", label: "Open answel", url: appUrl },
    ],
    footer: [`You get this e-mail because ${inviterName} added you to ${workspaceName}.`],
  });
}
