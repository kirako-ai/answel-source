import { describe, expect, it } from "vitest";
import { toApnsEnvironment } from "../apnsEnvironment";

describe("toApnsEnvironment", () => {
  it("maps development builds to the APNs sandbox and production builds to production", () => {
    expect(toApnsEnvironment("development")).toBe("sandbox");
    expect(toApnsEnvironment("production")).toBe("production");
  });

  it("leaves the choice to the backend when the environment is unknown", () => {
    expect(toApnsEnvironment(null)).toBeUndefined();
    expect(toApnsEnvironment(undefined)).toBeUndefined();
  });
});
