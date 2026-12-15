export type WidgetDemoUser = {
  email: string;
  name: string;
  customAttributes: {
    plan: string;
    source: string;
  };
};

/**
 * Only identify the demo visitor as an E2E test contact when an explicit test flag is present
 * (`?e2e=1`, `?visitorKey=...`, or `NEXT_PUBLIC_TEST_WORKSPACE_ID`). Production visits to
 * `/widget-demo` load the widget anonymously so they do not create fake contacts (#387).
 */
export function resolveWidgetDemoUser(args: {
  e2eParam: string | null;
  visitorKeyParam: string | null;
  testWorkspaceId?: string;
}): WidgetDemoUser | undefined {
  const visitorKey = args.visitorKeyParam?.trim() || "";
  const isE2e =
    args.e2eParam === "1" || visitorKey.length > 0 || Boolean(args.testWorkspaceId?.trim());

  if (!isE2e) {
    return undefined;
  }

  const key = visitorKey || "default";
  return {
    email: `e2e_test_visitor_${key}@test.example.com`,
    name: `E2E Test Visitor ${key}`,
    customAttributes: {
      plan: "test",
      source: "e2e-test",
    },
  };
}
