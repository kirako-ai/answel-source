import { beforeEach } from "vitest";
import { setHostResolverForTests } from "../convex/lib/egressGuard";

// The egress guard (#267) resolves host names over DNS over HTTPS. Tests have no network:
// every name resolves to a public documentation-free address, unless a test sets its own resolver.
export const PUBLIC_TEST_ADDRESS = "93.184.215.14";

beforeEach(() => {
  setHostResolverForTests(async () => [PUBLIC_TEST_ADDRESS]);
});
