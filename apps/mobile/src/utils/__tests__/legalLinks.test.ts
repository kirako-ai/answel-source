import { describe, expect, it } from "vitest";
import { DELETE_ACCOUNT_URL, PRIVACY_POLICY_URL, TERMS_OF_SERVICE_URL } from "../legalLinks";

describe("legal links", () => {
  it("point to answel.com over https", () => {
    for (const url of [PRIVACY_POLICY_URL, TERMS_OF_SERVICE_URL, DELETE_ACCOUNT_URL]) {
      expect(new URL(url).origin).toBe("https://answel.com");
    }
  });
});
