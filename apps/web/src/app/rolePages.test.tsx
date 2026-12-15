import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

/**
 * An agent opens the pages that need a permission they do not have (#317): each one shows the
 * access-denied message, and none of its queries runs (an unmocked Convex hook would throw).
 */

const AGENT = ["conversations.read", "conversations.reply", "users.read", "snippets.manage"];
const VIEWER = ["conversations.read", "users.read", "articles.read", "audit.read"];
const permissionsRef: { current: string[] } = { current: AGENT };

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    activeWorkspace: { _id: "workspace_1", name: "Acme", role: "agent" },
    user: { _id: "user_1", workspaceId: "workspace_1", role: "agent" },
  }),
}));
vi.mock("@/components/hooks/usePermissionsConvex", () => ({
  useMyPermissionsConvex: () => permissionsRef.current,
}));
vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AppPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useParams: () => ({ id: "id_1" }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const PAGES: Array<[string, () => Promise<{ default: React.ComponentType }>]> = [
  ["onboarding", () => import("./onboarding/page")],
  ["surveys", () => import("./surveys/page")],
  ["survey editor", () => import("./surveys/[id]/page")],
  ["campaigns", () => import("./campaigns/page")],
  ["email campaign editor", () => import("./campaigns/email/[id]/page")],
  ["push campaign editor", () => import("./campaigns/push/[id]/page")],
  ["carousel editor", () => import("./campaigns/carousels/[id]/page")],
  ["series editor", () => import("./campaigns/series/[id]/page")],
  ["outbound", () => import("./outbound/page")],
  ["outbound editor", () => import("./outbound/[id]/page")],
  ["tooltips", () => import("./tooltips/page")],
  ["segments", () => import("./segments/page")],
  ["tours", () => import("./tours/page")],
  ["tour editor", () => import("./tours/[id]/page")],
];

describe("pages that need a permission the agent does not have", () => {
  for (const [name, load] of PAGES) {
    it(`${name} shows an access-denied message`, async () => {
      const { default: Page } = await load();
      render(<Page />);
      expect(screen.getByTestId("access-denied")).toBeTruthy();
    });
  }
});

describe("pages the viewer cannot use either", () => {
  const VIEWER_PAGES: Array<[string, () => Promise<{ default: React.ComponentType }>]> = [
    ["snippets", () => import("./snippets/page")],
    ["checklists", () => import("./checklists/page")],
    ["checklist editor", () => import("./checklists/[id]/page")],
  ];

  for (const [name, load] of VIEWER_PAGES) {
    it(`${name} shows an access-denied message`, async () => {
      permissionsRef.current = VIEWER;
      const { default: Page } = await load();
      render(<Page />);
      expect(screen.getByTestId("access-denied")).toBeTruthy();
    });
  }
});
