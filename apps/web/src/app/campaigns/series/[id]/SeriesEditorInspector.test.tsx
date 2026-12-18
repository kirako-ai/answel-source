import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BLOCK_CONFIG_SAVE_DEBOUNCE_MS,
  SeriesEditorInspector,
} from "./SeriesEditorInspector";
import type { SeriesBlock } from "./seriesEditorTypes";

vi.mock("@/components/AudienceRuleBuilder", () => ({
  AudienceRuleBuilder: () => <div data-testid="audience-rule-builder" />,
}));

function makeBlock(overrides: Partial<SeriesBlock> = {}): SeriesBlock {
  return {
    _id: "block_1",
    type: "tag",
    position: { x: 0, y: 0 },
    config: { tagAction: "add", tagName: "" },
    ...overrides,
  };
}

function renderInspector(
  block: SeriesBlock,
  onUpdateBlockConfig: (blockId: string, config: Record<string, unknown>) => void
) {
  return render(
    <SeriesEditorInspector
      selectedConnection={undefined}
      selectedBlock={block}
      selectedBlockConnections={[]}
      blockMap={new Map([[block._id, block]])}
      onDeleteConnection={vi.fn()}
      onUpdateConnectionCondition={vi.fn()}
      onDeleteBlock={vi.fn()}
      onUpdateBlockConfig={onUpdateBlockConfig}
      onSelectConnection={vi.fn()}
      onSelectBlock={vi.fn()}
      onShowSettings={vi.fn()}
      settingsPanel={<div data-testid="settings-panel" />}
      eventNames={[]}
    />
  );
}

/** Simulates fast character-by-character typing into an input/textarea. */
function typeFast(element: HTMLInputElement | HTMLTextAreaElement, text: string) {
  let value = element.value;
  for (const char of text) {
    value += char;
    fireEvent.change(element, { target: { value } });
  }
}

describe("SeriesEditorInspector buffered block fields (#546)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps all characters when typing fast into Tag Name and debounces into a single mutation", () => {
    const onUpdateBlockConfig = vi.fn();
    const block = makeBlock({
      _id: "block_tag",
      type: "tag",
      config: { tagAction: "add", tagName: "" },
    });

    const { rerender } = renderInspector(block, onUpdateBlockConfig);
    const input = screen.getByLabelText("Tag Name") as HTMLInputElement;

    // Simulate fast typing while the server prop still holds stale empty/partial values
    let current = "";
    for (const char of "branch-yes") {
      current += char;
      fireEvent.change(input, { target: { value: current } });
      // Even if a stale Convex query re-renders the parent mid-typing, local state must win
      rerender(
        <SeriesEditorInspector
          selectedConnection={undefined}
          selectedBlock={{
            ...block,
            config: { tagAction: "add", tagName: "" },
          }}
          selectedBlockConnections={[]}
          blockMap={new Map([[block._id, block]])}
          onDeleteConnection={vi.fn()}
          onUpdateConnectionCondition={vi.fn()}
          onDeleteBlock={vi.fn()}
          onUpdateBlockConfig={onUpdateBlockConfig}
          onSelectConnection={vi.fn()}
          onSelectBlock={vi.fn()}
          onShowSettings={vi.fn()}
          settingsPanel={<div data-testid="settings-panel" />}
          eventNames={[]}
        />
      );
      vi.advanceTimersByTime(20);
    }

    expect(input).toHaveValue("branch-yes");
    expect(onUpdateBlockConfig).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(BLOCK_CONFIG_SAVE_DEBOUNCE_MS);
    });

    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(1);
    expect(onUpdateBlockConfig).toHaveBeenCalledWith("block_tag", {
      tagAction: "add",
      tagName: "branch-yes",
    });

    // Blurring after the debounce already flushed must not fire a duplicate mutation
    fireEvent.blur(input);
    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(1);
  });

  it("flushes on blur without double-saving and preserves earlier field edits on email blocks", () => {
    const onUpdateBlockConfig = vi.fn();
    const block = makeBlock({
      _id: "block_email",
      type: "email",
      config: { subject: "", body: "" },
    });

    renderInspector(block, onUpdateBlockConfig);

    const subjectInput = screen.getByLabelText("Subject") as HTMLInputElement;
    const bodyTextarea = screen.getByLabelText("Body") as HTMLTextAreaElement;

    typeFast(subjectInput, "Welcome!");
    expect(subjectInput).toHaveValue("Welcome!");
    expect(onUpdateBlockConfig).not.toHaveBeenCalled();

    fireEvent.blur(subjectInput);
    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(1);
    expect(onUpdateBlockConfig).toHaveBeenLastCalledWith("block_email", {
      subject: "Welcome!",
      body: "",
    });

    // Typing into Body before the server updates Subject must not lose Subject
    typeFast(bodyTextarea, "Hello there");
    expect(bodyTextarea).toHaveValue("Hello there");

    act(() => {
      vi.advanceTimersByTime(BLOCK_CONFIG_SAVE_DEBOUNCE_MS);
    });

    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(2);
    expect(onUpdateBlockConfig).toHaveBeenLastCalledWith("block_email", {
      subject: "Welcome!",
      body: "Hello there",
    });
  });

  it("debounces push title, wait event name, and multi-digit wait duration", () => {
    const onUpdateBlockConfig = vi.fn();

    const pushBlock = makeBlock({
      _id: "block_push",
      type: "push",
      config: { title: "", body: "" },
    });
    const { rerender } = renderInspector(pushBlock, onUpdateBlockConfig);

    const titleInput = screen.getByLabelText("Title") as HTMLInputElement;
    typeFast(titleInput, "New alert");
    expect(titleInput).toHaveValue("New alert");
    act(() => {
      vi.advanceTimersByTime(BLOCK_CONFIG_SAVE_DEBOUNCE_MS);
    });
    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(1);
    expect(onUpdateBlockConfig).toHaveBeenLastCalledWith("block_push", {
      title: "New alert",
      body: "",
    });

    const waitEventBlock = makeBlock({
      _id: "block_wait_event",
      type: "wait",
      config: { waitType: "until_event", waitUntilEvent: "" },
    });
    rerender(
      <SeriesEditorInspector
        selectedConnection={undefined}
        selectedBlock={waitEventBlock}
        selectedBlockConnections={[]}
        blockMap={new Map([[waitEventBlock._id, waitEventBlock]])}
        onDeleteConnection={vi.fn()}
        onUpdateConnectionCondition={vi.fn()}
        onDeleteBlock={vi.fn()}
        onUpdateBlockConfig={onUpdateBlockConfig}
        onSelectConnection={vi.fn()}
        onSelectBlock={vi.fn()}
        onShowSettings={vi.fn()}
        settingsPanel={<div data-testid="settings-panel" />}
        eventNames={[]}
      />
    );

    const eventInput = screen.getByLabelText("Event Name") as HTMLInputElement;
    typeFast(eventInput, "checkout_completed");
    expect(eventInput).toHaveValue("checkout_completed");
    act(() => {
      vi.advanceTimersByTime(BLOCK_CONFIG_SAVE_DEBOUNCE_MS);
    });
    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(2);
    expect(onUpdateBlockConfig).toHaveBeenLastCalledWith("block_wait_event", {
      waitType: "until_event",
      waitUntilEvent: "checkout_completed",
    });

    const waitDurationBlock = makeBlock({
      _id: "block_wait_duration",
      type: "wait",
      config: { waitType: "duration", waitDuration: 1, waitUnit: "days" },
    });
    rerender(
      <SeriesEditorInspector
        selectedConnection={undefined}
        selectedBlock={waitDurationBlock}
        selectedBlockConnections={[]}
        blockMap={new Map([[waitDurationBlock._id, waitDurationBlock]])}
        onDeleteConnection={vi.fn()}
        onUpdateConnectionCondition={vi.fn()}
        onDeleteBlock={vi.fn()}
        onUpdateBlockConfig={onUpdateBlockConfig}
        onSelectConnection={vi.fn()}
        onSelectBlock={vi.fn()}
        onShowSettings={vi.fn()}
        settingsPanel={<div data-testid="settings-panel" />}
        eventNames={[]}
      />
    );

    const durationInput = screen.getByLabelText("Wait Duration") as HTMLInputElement;
    fireEvent.change(durationInput, { target: { value: "" } });
    fireEvent.change(durationInput, { target: { value: "1" } });
    fireEvent.change(durationInput, { target: { value: "12" } });
    expect(durationInput).toHaveValue(12);
    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(2);

    act(() => {
      vi.advanceTimersByTime(BLOCK_CONFIG_SAVE_DEBOUNCE_MS);
    });
    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(3);
    expect(onUpdateBlockConfig).toHaveBeenLastCalledWith("block_wait_duration", {
      waitType: "duration",
      waitDuration: 12,
      waitUnit: "days",
    });
  });

  it("flushes pending edits and resynchronizes local state when switching blocks", () => {
    const onUpdateBlockConfig = vi.fn();
    const blockA = makeBlock({
      _id: "block_a",
      type: "tag",
      config: { tagAction: "add", tagName: "alpha" },
    });
    const blockB = makeBlock({
      _id: "block_b",
      type: "tag",
      config: { tagAction: "remove", tagName: "beta" },
    });

    const { rerender } = renderInspector(blockA, onUpdateBlockConfig);
    const inputA = screen.getByLabelText("Tag Name") as HTMLInputElement;
    expect(inputA).toHaveValue("alpha");

    typeFast(inputA, "-next");
    expect(inputA).toHaveValue("alpha-next");
    expect(onUpdateBlockConfig).not.toHaveBeenCalled();

    // Switch to another block before debounce expires
    rerender(
      <SeriesEditorInspector
        selectedConnection={undefined}
        selectedBlock={blockB}
        selectedBlockConnections={[]}
        blockMap={
          new Map([
            [blockA._id, blockA],
            [blockB._id, blockB],
          ])
        }
        onDeleteConnection={vi.fn()}
        onUpdateConnectionCondition={vi.fn()}
        onDeleteBlock={vi.fn()}
        onUpdateBlockConfig={onUpdateBlockConfig}
        onSelectConnection={vi.fn()}
        onSelectBlock={vi.fn()}
        onShowSettings={vi.fn()}
        settingsPanel={<div data-testid="settings-panel" />}
        eventNames={[]}
      />
    );

    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(1);
    expect(onUpdateBlockConfig).toHaveBeenCalledWith("block_a", {
      tagAction: "add",
      tagName: "alpha-next",
    });

    const inputB = screen.getByLabelText("Tag Name") as HTMLInputElement;
    expect(inputB).toHaveValue("beta");
  });

  it("merges pending text edits when a select control changes immediately", () => {
    const onUpdateBlockConfig = vi.fn();
    const block = makeBlock({
      _id: "block_tag",
      type: "tag",
      config: { tagAction: "add", tagName: "" },
    });

    renderInspector(block, onUpdateBlockConfig);
    const tagNameInput = screen.getByLabelText("Tag Name") as HTMLInputElement;
    const actionSelect = screen.getByLabelText("Action") as HTMLSelectElement;

    typeFast(tagNameInput, "branch-yes");
    fireEvent.change(actionSelect, { target: { value: "remove" } });

    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(1);
    expect(onUpdateBlockConfig).toHaveBeenCalledWith("block_tag", {
      tagAction: "remove",
      tagName: "branch-yes",
    });

    act(() => {
      vi.advanceTimersByTime(BLOCK_CONFIG_SAVE_DEBOUNCE_MS);
    });
    expect(onUpdateBlockConfig).toHaveBeenCalledTimes(1);
  });
});
