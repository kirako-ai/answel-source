import { describe, expect, it } from "vitest";
import { resolveWidgetDemoUser } from "./widgetDemoConfig";

describe("resolveWidgetDemoUser (#387)", () => {
  it("loads the widget anonymously by default when no E2E flag is set", () => {
    expect(
      resolveWidgetDemoUser({
        e2eParam: null,
        visitorKeyParam: null,
        testWorkspaceId: undefined,
      })
    ).toBeUndefined();

    expect(
      resolveWidgetDemoUser({
        e2eParam: "0",
        visitorKeyParam: "",
        testWorkspaceId: "",
      })
    ).toBeUndefined();
  });

  it("identifies an E2E visitor when ?e2e=1 is passed", () => {
    expect(
      resolveWidgetDemoUser({
        e2eParam: "1",
        visitorKeyParam: null,
      })
    ).toEqual({
      email: "e2e_test_visitor_default@test.example.com",
      name: "E2E Test Visitor default",
      customAttributes: {
        plan: "test",
        source: "e2e-test",
      },
    });
  });

  it("uses the visitorKey when provided", () => {
    expect(
      resolveWidgetDemoUser({
        e2eParam: "1",
        visitorKeyParam: "csat-flow",
      })
    ).toEqual({
      email: "e2e_test_visitor_csat-flow@test.example.com",
      name: "E2E Test Visitor csat-flow",
      customAttributes: {
        plan: "test",
        source: "e2e-test",
      },
    });
  });

  it("identifies an E2E visitor when NEXT_PUBLIC_TEST_WORKSPACE_ID is set", () => {
    expect(
      resolveWidgetDemoUser({
        e2eParam: null,
        visitorKeyParam: null,
        testWorkspaceId: "ws_test_123",
      })
    ).toEqual({
      email: "e2e_test_visitor_default@test.example.com",
      name: "E2E Test Visitor default",
      customAttributes: {
        plan: "test",
        source: "e2e-test",
      },
    });
  });
});
