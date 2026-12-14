import { useRef, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  collectMentionedUserIds,
  filterMentionCandidates,
  findActiveMentionQuery,
  insertMention,
  splitMentionSegments,
} from "@answel/types";
import type { Id } from "@answel/convex/dataModel";
import { MentionPicker, mentionFieldProps } from "./MentionPicker";
import { MentionText } from "./MentionText";
import { useMentionAutocomplete, type MentionMember } from "./useMentionAutocomplete";

const userId = (value: string) => value as Id<"users">;

const MEMBERS: MentionMember[] = [
  { userId: userId("u_alice"), name: "Alice Martin", email: "alice@example.com" },
  { userId: userId("u_bob"), name: "Bob Stone", email: "bob@example.com" },
  { userId: userId("u_ben"), name: "Ben Lee", email: "ben@example.com" },
  { userId: userId("u_noname"), email: "zoe@example.com" },
];

describe("mention helpers", () => {
  it("finds the @query being typed before the caret", () => {
    expect(findActiveMentionQuery("Hi @bo", 6)).toEqual({ start: 3, end: 6, query: "bo" });
    expect(findActiveMentionQuery("@", 1)).toEqual({ start: 0, end: 1, query: "" });
    // A space ends the query, an e-mail address is not a mention
    expect(findActiveMentionQuery("Hi @bob there", 13)).toBeNull();
    expect(findActiveMentionQuery("mail me at me@example", 21)).toBeNull();
  });

  it("filters members by name, word or e-mail, closest first", () => {
    const candidates = MEMBERS.map((member) => ({
      userId: member.userId,
      name: member.name ?? member.email ?? "",
      email: member.email ?? undefined,
    }));
    expect(filterMentionCandidates(candidates, "b").map((c) => c.userId)).toEqual([
      "u_ben",
      "u_bob",
    ]);
    expect(filterMentionCandidates(candidates, "mar").map((c) => c.userId)).toEqual(["u_alice"]);
    expect(filterMentionCandidates(candidates, "zoe").map((c) => c.userId)).toEqual(["u_noname"]);
    expect(filterMentionCandidates(candidates, "")).toHaveLength(4);
  });

  it("inserts a mention and keeps only the ones still in the text", () => {
    expect(insertMention("Ask @bo now", { start: 4, end: 7 }, "Bob Stone")).toEqual({
      text: "Ask @Bob Stone now",
      caret: 15,
    });
    const picked = [
      { userId: "u_bob", name: "Bob Stone" },
      { userId: "u_alice", name: "Alice Martin" },
    ];
    expect(collectMentionedUserIds("@Bob Stone, look", picked)).toEqual(["u_bob"]);
    expect(collectMentionedUserIds("@Bob Stoneman", picked)).toEqual([]);
  });

  it("splits a note into text and mention chips", () => {
    expect(
      splitMentionSegments("cc @Bob Stone.", [{ userId: "u_bob", name: "Bob Stone" }])
    ).toEqual([
      { type: "text", text: "cc " },
      { type: "mention", text: "@Bob Stone", userId: "u_bob" },
      { type: "text", text: "." },
    ]);
  });
});

function Composer({
  enabled = true,
  onSubmit,
}: {
  enabled?: boolean;
  onSubmit: (ids: Id<"users">[]) => void;
}) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const mentions = useMentionAutocomplete({
    value,
    onChange: setValue,
    inputRef,
    members: MEMBERS,
    enabled,
    listboxId: "test-mention-picker",
  });
  return (
    <div>
      <MentionPicker picker={mentions.picker} />
      <textarea
        ref={inputRef}
        data-testid="composer"
        value={value}
        {...mentionFieldProps(mentions.picker)}
        onChange={(event) => {
          setValue(event.target.value);
          mentions.picker.onCaretChange(event.target.selectionStart);
        }}
        onKeyDown={(event) => {
          if (mentions.handleKeyDown(event)) {
            return;
          }
          if (event.key === "Enter") {
            event.preventDefault();
            onSubmit(mentions.getMentionedUserIds(value));
          }
        }}
      />
    </div>
  );
}

function type(text: string) {
  const composer = screen.getByTestId("composer") as HTMLTextAreaElement;
  fireEvent.change(composer, { target: { value: text, selectionStart: text.length } });
  return composer;
}

describe("mention picker", () => {
  it("opens on @ and filters as you type", () => {
    render(<Composer onSubmit={vi.fn()} />);
    expect(screen.queryByTestId("mention-picker")).not.toBeInTheDocument();

    type("Hi @");
    expect(screen.getAllByRole("option")).toHaveLength(4);
    expect(screen.getByTestId("composer")).toHaveAttribute("aria-expanded", "true");

    type("Hi @b");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Ben Leeben@example.com",
      "Bob Stonebob@example.com",
    ]);

    type("Hi @xyz");
    expect(screen.getByText("No matching teammate")).toBeInTheDocument();
  });

  it("moves with the arrows and picks with Enter, then sends the mention", () => {
    const onSubmit = vi.fn();
    render(<Composer onSubmit={onSubmit} />);
    const composer = type("Ask @b");

    fireEvent.keyDown(composer, { key: "ArrowDown" });
    expect(screen.getByTestId("mention-option-u_bob")).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(composer, { key: "ArrowDown" });
    expect(screen.getByTestId("mention-option-u_ben")).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(composer, { key: "ArrowUp" });

    act(() => {
      fireEvent.keyDown(composer, { key: "Enter" });
    });
    expect(composer.value).toBe("Ask @Bob Stone ");
    expect(screen.queryByTestId("mention-picker")).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.keyDown(composer, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledWith(["u_bob"]);
  });

  it("picks with Tab or a click", () => {
    render(<Composer onSubmit={vi.fn()} />);
    const composer = type("@al");
    fireEvent.keyDown(composer, { key: "Tab" });
    expect(composer.value).toBe("@Alice Martin ");

    type("@Alice Martin and @be");
    fireEvent.click(screen.getByTestId("mention-option-u_ben"));
    expect(composer.value).toBe("@Alice Martin and @Ben Lee ");
  });

  it("closes on Escape without picking, and the key does not reach the page", () => {
    const onSubmit = vi.fn();
    render(<Composer onSubmit={onSubmit} />);
    const composer = type("@b");
    const pageListener = vi.fn((event: KeyboardEvent) => event.defaultPrevented);
    document.addEventListener("keydown", pageListener);

    fireEvent.keyDown(composer, { key: "Escape" });
    expect(screen.queryByTestId("mention-picker")).not.toBeInTheDocument();
    expect(pageListener).toHaveReturnedWith(true);
    document.removeEventListener("keydown", pageListener);

    // Enter now sends the note as typed, with no mention
    fireEvent.keyDown(composer, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledWith([]);
    expect(composer.value).toBe("@b");
  });

  it("stays closed outside internal notes", () => {
    const onSubmit = vi.fn();
    render(<Composer enabled={false} onSubmit={onSubmit} />);
    const composer = type("@b");
    expect(screen.queryByTestId("mention-picker")).not.toBeInTheDocument();
    fireEvent.keyDown(composer, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledWith([]);
  });
});

describe("mention chips", () => {
  it("highlights each mentioned teammate, the reader more strongly", () => {
    render(
      <p>
        <MentionText
          content="@Alice Martin and @Bob Stone, see above"
          mentions={[
            { userId: "u_alice", name: "Alice Martin" },
            { userId: "u_bob", name: "Bob Stone" },
          ]}
          currentUserId="u_bob"
        />
      </p>
    );
    const chips = screen.getAllByTestId("mention-chip");
    expect(chips.map((chip) => chip.textContent)).toEqual(["@Alice Martin", "@Bob Stone"]);
    expect(chips[1]).toHaveClass("bg-amber-300");
    expect(screen.getByText(", see above")).toBeInTheDocument();
  });
});
