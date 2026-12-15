import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

const { updateChecklistMock, checklistState } = vi.hoisted(() => ({
  updateChecklistMock: vi.fn(),
  checklistState: { current: null as unknown },
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "checklist_1" }),
}));

vi.mock("next/link", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ activeWorkspace: { _id: "workspace_1" } }),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/PermissionGate", () => ({
  PermissionGate: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/hooks/useAudienceRuleBuilderConvex", () => ({
  useAudienceRuleBuilderConvex: () => ({
    preview: undefined,
    segments: [{ _id: "segment_1", name: "Paying customers" }],
  }),
}));

vi.mock("../hooks/useChecklistBuilderConvex", () => ({
  useChecklistBuilderConvex: () => ({
    checklist: checklistState.current,
    eventNames: [],
    tours: [],
    updateChecklist: updateChecklistMock,
  }),
}));

import ChecklistBuilderPage from "./page";

describe("checklist editor", () => {
  beforeEach(() => {
    updateChecklistMock.mockReset();
    updateChecklistMock.mockResolvedValue("checklist_1");
    checklistState.current = {
      _id: "checklist_1",
      name: "Onboarding",
      tasks: [
        {
          id: "task_1",
          title: "Reach 3 projects",
          completionType: "auto_attribute",
          completionAttribute: { key: "projects", operator: "is_set" },
        },
      ],
      status: "draft",
      targeting: { segmentId: "segment_1" },
    };
  });

  it("saves an attribute condition with its value and keeps a segment audience", async () => {
    render(<ChecklistBuilderPage />);

    fireEvent.click(screen.getAllByText("Reach 3 projects")[0]);
    expect(screen.queryByLabelText("Attribute value")).toBeNull();

    fireEvent.change(screen.getByDisplayValue("Is set"), {
      target: { value: "greater_than_or_equals" },
    });
    fireEvent.change(screen.getByLabelText("Attribute value"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(updateChecklistMock).toHaveBeenCalledTimes(1));
    const args = updateChecklistMock.mock.calls[0][0];
    expect(args.tasks[0].completionAttribute).toEqual({
      key: "projects",
      operator: "greater_than_or_equals",
      value: "3",
    });
    expect(args.targeting).toEqual({ segmentId: "segment_1" });
  });

  it("sends null to remove the audience of a checklist without targeting", async () => {
    checklistState.current = { ...(checklistState.current as object), targeting: undefined };
    render(<ChecklistBuilderPage />);

    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(updateChecklistMock).toHaveBeenCalledTimes(1));
    expect(updateChecklistMock.mock.calls[0][0].targeting).toBeNull();
  });
});
