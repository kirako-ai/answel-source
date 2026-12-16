import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/** Series editor (#318): entry triggers and rules are edited with forms, not JSON. */

const { hookState, updateSeriesMock, updateBlockMock, activateSeriesMock } = vi.hoisted(() => ({
  hookState: { seriesData: null as unknown, stats: null as unknown },
  updateSeriesMock: vi.fn(),
  updateBlockMock: vi.fn(),
  activateSeriesMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "series_1" }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: React.ComponentProps<"a">) => (
    <a href={typeof href === "string" ? href : "#"} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/PermissionGate", () => ({
  PermissionGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ activeWorkspace: { _id: "workspace_1", name: "Acme" } }),
}));

// The rule builder has its own data hooks: a stub sets rules through buttons.
vi.mock("@/components/AudienceRuleBuilder", () => ({
  AudienceRuleBuilder: ({
    value,
    onChange,
    toggleLabel,
  }: {
    value: unknown;
    onChange: (rule: unknown) => void;
    toggleLabel?: string;
  }) => (
    <div data-testid="audience-rule-builder">
      <span>{toggleLabel}</span>
      <span data-testid="rule-value">{JSON.stringify(value)}</span>
      <button
        type="button"
        onClick={() =>
          onChange({
            type: "group",
            operator: "and",
            conditions: [
              {
                type: "condition",
                property: { source: "custom", key: "plan" },
                operator: "equals",
                value: "pro",
              },
            ],
          })
        }
      >
        Set valid rule
      </button>
      <button
        type="button"
        onClick={() =>
          onChange({
            type: "group",
            operator: "and",
            conditions: [
              {
                type: "condition",
                property: { source: "system", key: "email" },
                operator: "equals",
                value: "",
              },
            ],
          })
        }
      >
        Set incomplete rule
      </button>
      <button type="button" onClick={() => onChange(null)}>
        Clear rule
      </button>
    </div>
  ),
}));

vi.mock("../../hooks/useSeriesEditorConvex", () => ({
  useSeriesEditorConvex: () => ({
    activateSeries: activateSeriesMock,
    addBlock: vi.fn(),
    addConnection: vi.fn(),
    eventNames: ["trial_started", "page_view"],
    pauseSeries: vi.fn(),
    readiness: { blockers: [], warnings: [], isReady: true },
    removeBlock: vi.fn(),
    removeConnection: vi.fn(),
    seriesData: hookState.seriesData,
    stats: hookState.stats,
    updateBlock: updateBlockMock,
    updateSeries: updateSeriesMock,
  }),
}));

import SeriesPage from "./page";

function series(overrides: Record<string, unknown> = {}) {
  return {
    _id: "series_1",
    name: "Onboarding",
    status: "draft",
    blocks: [],
    connections: [],
    ...overrides,
  };
}

function settings() {
  return within(screen.getByTestId("series-settings"));
}

describe("series editor: entry triggers and rules", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateSeriesMock.mockResolvedValue(null);
    activateSeriesMock.mockResolvedValue(null);
    hookState.seriesData = series();
    hookState.stats = null;
  });

  it("no longer shows raw JSON fields", () => {
    render(<SeriesPage />);
    expect(screen.queryByText(/JSON/)).toBeNull();
    expect(screen.getAllByTestId("audience-rule-builder")).toHaveLength(3);
    expect(settings().getByText(/No trigger/)).toBeInTheDocument();
  });

  it("creates an event trigger and saves it with the rules", async () => {
    render(<SeriesPage />);

    fireEvent.click(settings().getByRole("button", { name: "Add trigger" }));
    expect(settings().getByLabelText("Trigger 1 type")).toHaveValue("event");
    fireEvent.change(settings().getByLabelText("Event name"), {
      target: { value: " trial_started " },
    });
    expect(screen.getByTestId("series-entry-triggers-summary")).toHaveTextContent(
      'A contact enters when the event "trial_started" is tracked.'
    );
    fireEvent.click(
      within(screen.getByTestId("series-entryRules")).getByRole("button", {
        name: "Set valid rule",
      })
    );

    fireEvent.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() => expect(updateSeriesMock).toHaveBeenCalledTimes(1));
    expect(updateSeriesMock).toHaveBeenCalledWith({
      id: "series_1",
      name: "Onboarding",
      description: undefined,
      entryTriggers: [{ source: "event", eventName: "trial_started" }],
      entryRules: {
        type: "group",
        operator: "and",
        conditions: [
          {
            type: "condition",
            property: { source: "custom", key: "plan" },
            operator: "equals",
            value: "pro",
          },
        ],
      },
      exitRules: null,
      goalRules: null,
    });
  });

  it("edits a saved trigger, removes another and clears a rule", async () => {
    hookState.seriesData = series({
      entryTriggers: [
        {
          source: "visitor_attribute_changed",
          attributeKey: "plan",
          fromValue: "free",
          toValue: "pro",
        },
        { source: "auto_event", eventName: "session_start" },
      ],
      goalRules: {
        type: "condition",
        property: { source: "system", key: "email" },
        operator: "is_set",
      },
    });
    render(<SeriesPage />);

    expect(settings().getByLabelText("Custom attribute")).toHaveValue("plan");
    expect(settings().getByLabelText("From")).toHaveValue("free");
    expect(settings().getByLabelText("Event")).toHaveValue("session_start");
    // A single saved condition is shown as a group
    expect(
      within(screen.getByTestId("series-goalRules")).getByTestId("rule-value")
    ).toHaveTextContent('"type":"group"');

    fireEvent.change(settings().getByLabelText("Trigger 1 type"), {
      target: { value: "visitor_state_changed" },
    });
    fireEvent.change(settings().getByLabelText("Contact field"), { target: { value: "name" } });
    fireEvent.change(settings().getByLabelText("To"), { target: { value: "Ada" } });
    fireEvent.click(settings().getByRole("button", { name: "Remove trigger 2" }));
    fireEvent.click(
      within(screen.getByTestId("series-goalRules")).getByRole("button", { name: "Clear rule" })
    );

    fireEvent.click(screen.getByRole("button", { name: /Save/ }));

    await waitFor(() => expect(updateSeriesMock).toHaveBeenCalledTimes(1));
    expect(updateSeriesMock.mock.calls[0][0]).toMatchObject({
      entryTriggers: [{ source: "visitor_state_changed", attributeKey: "name", toValue: "Ada" }],
      entryRules: null,
      goalRules: null,
    });
  });

  it("refuses to save an attribute trigger without attribute and says why", async () => {
    render(<SeriesPage />);

    fireEvent.click(settings().getByRole("button", { name: "Add trigger" }));
    fireEvent.change(settings().getByLabelText("Trigger 1 type"), {
      target: { value: "visitor_attribute_changed" },
    });
    // No error before the first save attempt
    expect(settings().queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Save/ }));

    expect(updateSeriesMock).not.toHaveBeenCalled();
    expect(
      await screen.findByText(
        "Fix the entry triggers marked in red in Series settings before saving."
      )
    ).toBeInTheDocument();
    expect(
      settings().getByText("Enter the custom attribute that must change.")
    ).toBeInTheDocument();

    fireEvent.change(settings().getByLabelText("Custom attribute"), { target: { value: "plan" } });
    expect(settings().queryByText("Enter the custom attribute that must change.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Save/ }));
    await waitFor(() => expect(updateSeriesMock).toHaveBeenCalledTimes(1));
  });

  it("refuses to save an incomplete condition", async () => {
    render(<SeriesPage />);

    fireEvent.click(
      within(screen.getByTestId("series-exitRules")).getByRole("button", {
        name: "Set incomplete rule",
      })
    );
    fireEvent.click(screen.getByRole("button", { name: /Save/ }));

    expect(updateSeriesMock).not.toHaveBeenCalled();
    expect(
      await screen.findByText("Fix the rules before saving. Exit rules: a condition has no value.")
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("series-exitRules")).getByText(
        "Exit rules: a condition has no value."
      )
    ).toBeInTheDocument();
  });

  it("saves what is on screen before activating, and does not activate when it cannot", async () => {
    render(<SeriesPage />);

    fireEvent.click(settings().getByRole("button", { name: "Add trigger" }));
    fireEvent.change(settings().getByLabelText("Trigger 1 type"), {
      target: { value: "visitor_attribute_changed" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Activate/ }));
    await screen.findByText("Enter the custom attribute that must change.");
    expect(activateSeriesMock).not.toHaveBeenCalled();

    fireEvent.change(settings().getByLabelText("Custom attribute"), { target: { value: "plan" } });
    fireEvent.click(screen.getByRole("button", { name: /Activate/ }));
    await waitFor(() => expect(activateSeriesMock).toHaveBeenCalledWith({ id: "series_1" }));
    expect(updateSeriesMock).toHaveBeenCalledTimes(1);
    expect(updateSeriesMock.mock.invocationCallOrder[0]).toBeLessThan(
      activateSeriesMock.mock.invocationCallOrder[0]
    );
  });

  it("edits the condition of a rule block with the rule builder", async () => {
    hookState.seriesData = series({
      blocks: [{ _id: "block_rule", type: "rule", position: { x: 0, y: 0 }, config: {} }],
    });
    render(<SeriesPage />);

    // The block on the canvas, not the "Add block" button of the sidebar
    const canvasBlock = screen.getAllByText("rule").find((element) => element.closest(".absolute"));
    fireEvent.click(canvasBlock!);
    const editor = within(screen.getByTestId("series-rule-block-editor"));
    expect(editor.getByText(/rule block without condition blocks activation/)).toBeInTheDocument();
    expect(editor.getByText("Check conditions")).toBeInTheDocument();

    fireEvent.click(editor.getByRole("button", { name: "Set valid rule" }));
    expect(updateBlockMock).toHaveBeenCalledWith({
      id: "block_rule",
      config: {
        rules: {
          type: "group",
          operator: "and",
          conditions: [
            {
              type: "condition",
              property: { source: "custom", key: "plan" },
              operator: "equals",
              value: "pro",
            },
          ],
        },
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Series settings" }));
    expect(screen.getByTestId("series-settings")).toBeInTheDocument();
  });

  it("explains that tag blocks apply to conversations and shows failure reasons in analytics", () => {
    hookState.seriesData = series({
      blocks: [
        {
          _id: "block_tag",
          type: "tag",
          position: { x: 0, y: 0 },
          config: { tagAction: "add", tagName: "vip" },
        },
      ],
    });
    hookState.stats = {
      total: 2,
      active: 0,
      waiting: 0,
      completed: 1,
      exited: 0,
      goalReached: 0,
      failed: 1,
      failureReasons: [
        {
          reason: "Contact has no conversation to tag. Tags only apply to conversations.",
          count: 1,
        },
      ],
    };

    render(<SeriesPage />);

    const failureReasons = screen.getByTestId("series-failure-reasons");
    expect(failureReasons).toHaveTextContent(
      "Contact has no conversation to tag. Tags only apply to conversations."
    );

    const canvasBlock = screen.getAllByText("tag").find((element) => element.closest(".absolute"));
    fireEvent.click(canvasBlock!);
    const editor = within(screen.getByTestId("series-tag-block-editor"));
    expect(editor.getByText(/Tags apply to the contact's latest conversation/i)).toBeInTheDocument();
  });
});
