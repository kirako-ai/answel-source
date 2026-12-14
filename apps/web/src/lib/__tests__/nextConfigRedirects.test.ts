import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

describe("apps/web next.config redirects", () => {
  it("permanently redirects /visitors and /visitors/:id to /contacts", async () => {
    const redirects = await nextConfig.redirects();

    expect(redirects).toEqual(
      expect.arrayContaining([
        {
          source: "/visitors",
          destination: "/contacts",
          permanent: true,
        },
        {
          source: "/visitors/:id",
          destination: "/contacts/:id",
          permanent: true,
        },
      ])
    );
  });
});
