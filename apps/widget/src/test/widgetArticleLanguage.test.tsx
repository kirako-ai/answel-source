import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { useQuery } from "convex/react";
import type { Id } from "@answel/convex/dataModel";
import { Home } from "../components/Home";
import { WidgetLanguageProvider } from "../i18n";

/** Help center articles follow the widget's language (#189). */

vi.mock("convex/react", () => ({
  useQuery: vi.fn(),
  useMutation: vi.fn(),
  useAction: vi.fn(),
}));

const workspaceId = "workspace_1" as Id<"workspaces">;
const visitorId = "visitor_1" as Id<"visitors">;

function renderHome(language: "en" | "fr" | "es" | "de") {
  return render(
    <WidgetLanguageProvider language={language}>
      <Home
        workspaceId={workspaceId}
        visitorId={visitorId}
        sessionToken="wst_test"
        isIdentified={false}
        settings={{
          primaryColor: "#000000",
          backgroundColor: "#ffffff",
          welcomeMessage: "Hi",
          teamIntroduction: null,
          logo: null,
        }}
        conversations={[]}
        onStartConversation={vi.fn()}
        onSelectConversation={vi.fn()}
        onSelectArticle={vi.fn()}
        onSearch={vi.fn()}
      />
    </WidgetLanguageProvider>
  );
}

function argsOf(functionName: string): unknown[] {
  return vi
    .mocked(useQuery)
    .mock.calls.filter(([ref]) => getFunctionName(ref as never) === functionName)
    .map(([, args]) => args);
}

describe("widget articles language", () => {
  beforeEach(() => {
    vi.mocked(useQuery).mockReset();
    vi.mocked(useQuery).mockReturnValue(undefined);
  });

  it("asks for the articles in the widget's language", async () => {
    renderHome("fr");
    await waitFor(() => expect(argsOf("articles:listForVisitor").length).toBeGreaterThan(0));
    expect(argsOf("articles:listForVisitor")).toContainEqual({
      workspaceId,
      visitorId,
      sessionToken: "wst_test",
      language: "fr",
    });
  });

  it("sends English by default, so the server falls back to the help center's language", async () => {
    renderHome("en");
    await waitFor(() => expect(argsOf("articles:listForVisitor").length).toBeGreaterThan(0));
    expect(argsOf("articles:listForVisitor")).toContainEqual(
      expect.objectContaining({ language: "en" })
    );
  });
});
