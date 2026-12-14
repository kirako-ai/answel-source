"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * Selection of inbox conversations for bulk actions (#186): a click toggles one row, a
 * shift-click selects the range from the last clicked row, "select all" takes every visible row.
 * The selection only ever holds visible rows: rows that leave the list leave the selection.
 */

/** The backend refuses more at once (conversationBulk.MAX_BULK_CONVERSATIONS). */
export const MAX_BULK_SELECTION = 100;

export function toggleSelection<Id extends string>(selection: ReadonlySet<Id>, id: Id): Set<Id> {
  const next = new Set(selection);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

/**
 * Shift-click: give every row between the anchor and the clicked row the state the clicked row
 * takes. Without a visible anchor, it toggles the clicked row alone.
 */
export function selectRange<Id extends string>(
  selection: ReadonlySet<Id>,
  visibleIds: readonly Id[],
  anchorId: Id | null,
  id: Id
): Set<Id> {
  const anchorIndex = anchorId ? visibleIds.indexOf(anchorId) : -1;
  const index = visibleIds.indexOf(id);
  if (anchorIndex === -1 || index === -1) {
    return toggleSelection(selection, id);
  }
  const select = !selection.has(id);
  const next = new Set(selection);
  const [from, to] = anchorIndex < index ? [anchorIndex, index] : [index, anchorIndex];
  for (const rangeId of visibleIds.slice(from, to + 1)) {
    if (select) {
      next.add(rangeId);
    } else {
      next.delete(rangeId);
    }
  }
  return next;
}

/** Keep only the selected rows that are still visible. Returns the same set when nothing left. */
export function pruneSelection<Id extends string>(
  selection: ReadonlySet<Id>,
  visibleIds: readonly Id[]
): ReadonlySet<Id> {
  const visible = new Set(visibleIds);
  let changed = false;
  const next = new Set<Id>();
  for (const id of selection) {
    if (visible.has(id)) {
      next.add(id);
    } else {
      changed = true;
    }
  }
  return changed ? next : selection;
}

export type SelectAllState = "none" | "some" | "all";

export function getSelectAllState<Id extends string>(
  selection: ReadonlySet<Id>,
  visibleIds: readonly Id[]
): SelectAllState {
  if (selection.size === 0 || visibleIds.length === 0) {
    return "none";
  }
  return visibleIds.every((id) => selection.has(id)) ? "all" : "some";
}

export function useInboxBulkSelection<Id extends string>(visibleIds: readonly Id[] | undefined) {
  const [selection, setSelection] = useState<ReadonlySet<Id>>(() => new Set<Id>());
  const [anchorId, setAnchorId] = useState<Id | null>(null);
  const ids = useMemo(() => visibleIds ?? [], [visibleIds]);

  useEffect(() => {
    setSelection((current) => pruneSelection(current, ids));
  }, [ids]);

  const toggle = useCallback(
    (id: Id, withRange = false) => {
      setSelection((current) =>
        withRange ? selectRange(current, ids, anchorId, id) : toggleSelection(current, id)
      );
      setAnchorId(id);
    },
    [anchorId, ids]
  );

  const toggleAll = useCallback(() => {
    setSelection((current) =>
      getSelectAllState(current, ids) === "all" ? new Set<Id>() : new Set(ids)
    );
  }, [ids]);

  const clear = useCallback(() => {
    setSelection(new Set<Id>());
    setAnchorId(null);
  }, []);

  return {
    selection,
    selectedIds: useMemo(() => ids.filter((id) => selection.has(id)), [ids, selection]),
    selectAllState: getSelectAllState(selection, ids),
    toggle,
    toggleAll,
    clear,
  };
}
