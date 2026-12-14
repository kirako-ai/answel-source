import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  getSelectAllState,
  pruneSelection,
  selectRange,
  toggleSelection,
  useInboxBulkSelection,
} from "./inboxBulkSelection";

const ids = ["a", "b", "c", "d", "e"];

describe("bulk selection logic (#186)", () => {
  it("toggles one conversation", () => {
    const selected = toggleSelection(new Set<string>(), "b");
    expect([...selected]).toEqual(["b"]);
    expect([...toggleSelection(selected, "b")]).toEqual([]);
  });

  it("selects the range between the anchor and the clicked row, in either direction", () => {
    expect([...selectRange(new Set(["b"]), ids, "b", "d")].sort()).toEqual(["b", "c", "d"]);
    expect([...selectRange(new Set(["d"]), ids, "d", "a")].sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("deselects the range when the clicked row was selected", () => {
    const selected = new Set(["a", "b", "c", "d"]);
    expect([...selectRange(selected, ids, "a", "c")].sort()).toEqual(["d"]);
  });

  it("toggles the row alone without a visible anchor", () => {
    expect([...selectRange(new Set<string>(), ids, null, "c")]).toEqual(["c"]);
    expect([...selectRange(new Set<string>(), ids, "gone", "c")]).toEqual(["c"]);
  });

  it("drops rows that left the list, and keeps the same set when nothing changed", () => {
    const selected = new Set(["a", "z"]);
    expect([...pruneSelection(selected, ids)]).toEqual(["a"]);
    const unchanged = new Set(["a"]);
    expect(pruneSelection(unchanged, ids)).toBe(unchanged);
  });

  it("reports the state of the select-all checkbox", () => {
    expect(getSelectAllState(new Set<string>(), ids)).toBe("none");
    expect(getSelectAllState(new Set(["a"]), ids)).toBe("some");
    expect(getSelectAllState(new Set(ids), ids)).toBe("all");
    expect(getSelectAllState(new Set(["a"]), [])).toBe("none");
  });
});

describe("useInboxBulkSelection", () => {
  it("selects with click and shift-click, selects all visible, and clears", () => {
    const { result } = renderHook(() => useInboxBulkSelection(ids));

    act(() => result.current.toggle("b"));
    act(() => result.current.toggle("d", true));
    expect(result.current.selectedIds).toEqual(["b", "c", "d"]);
    expect(result.current.selectAllState).toBe("some");

    act(() => result.current.toggleAll());
    expect(result.current.selectedIds).toEqual(ids);
    expect(result.current.selectAllState).toBe("all");

    act(() => result.current.toggleAll());
    expect(result.current.selectedIds).toEqual([]);

    act(() => result.current.toggle("a"));
    act(() => result.current.clear());
    expect(result.current.selectedIds).toEqual([]);
  });

  it("forgets conversations that leave the visible list", () => {
    const { result, rerender } = renderHook(({ visible }) => useInboxBulkSelection(visible), {
      initialProps: { visible: ids },
    });
    act(() => result.current.toggleAll());
    rerender({ visible: ["a", "b"] });
    expect([...result.current.selection].sort()).toEqual(["a", "b"]);
    expect(result.current.selectAllState).toBe("all");
  });
});
