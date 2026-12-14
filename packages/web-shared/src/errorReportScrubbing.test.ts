import { describe, expect, it } from "vitest";
import { scrubErrorEvent, scrubText, scrubUrl, type ScrubbableEvent } from "./errorReportScrubbing";

describe("scrubErrorEvent (#55)", () => {
  it("keeps the error and stack, removes who, what and where", () => {
    const event: ScrubbableEvent = {
      message: "Failed for jane.doe@example.com",
      user: { id: "visitor_1", email: "jane.doe@example.com", ip_address: "203.0.113.7" },
      extra: { messageContent: "My card is 4242 4242 4242 4242" },
      breadcrumbs: [{ category: "ui.click", message: "button: Send to Jane" }],
      contexts: { browser: { name: "Chrome" }, os: { name: "macOS" }, state: { draft: "hello" } },
      request: {
        url: "https://shop.example.com/account?email=jane.doe@example.com#token=abc",
        headers: { Cookie: "session=secret", Referer: "https://shop.example.com/?q=jane" },
        cookies: { session: "secret" },
        query_string: "email=jane.doe@example.com",
      },
      exception: {
        values: [
          {
            value: "Cannot send to +33 6 12 34 56 78",
            stacktrace: {
              frames: [
                {
                  abs_path: "https://cdn.answel.com/widget/1.0.0/answel-widget.iife.js?v=1",
                  filename: "https://cdn.answel.com/widget/1.0.0/answel-widget.iife.js?v=1",
                  vars: { email: "jane.doe@example.com" },
                },
              ],
            },
          },
        ],
      },
    };

    const scrubbed = scrubErrorEvent(event);

    expect(JSON.stringify(scrubbed)).not.toMatch(/jane|4242|secret|203\.0\.113|12 34 56/);
    expect(scrubbed.message).toBe("Failed for [email]");
    expect(scrubbed.exception?.values?.[0].value).toBe("Cannot send to [number]");
    expect(scrubbed.request).toEqual({ url: "https://shop.example.com/account" });
    expect(scrubbed.contexts).toEqual({ browser: { name: "Chrome" }, os: { name: "macOS" } });
    expect(scrubbed.exception?.values?.[0].stacktrace?.frames?.[0]).toEqual({
      abs_path: "https://cdn.answel.com/widget/1.0.0/answel-widget.iife.js",
      filename: "https://cdn.answel.com/widget/1.0.0/answel-widget.iife.js",
    });
  });

  it("leaves ordinary error text and short numbers alone", () => {
    expect(scrubText("Cannot read properties of undefined (reading 'id') at line 42")).toBe(
      "Cannot read properties of undefined (reading 'id') at line 42"
    );
    expect(scrubUrl("https://app.answel.com/inbox")).toBe("https://app.answel.com/inbox");
  });

  it("truncates long texts", () => {
    expect(scrubText("a".repeat(600))).toHaveLength(503);
  });
});
