import type { MobileAssigneeView } from "../hooks/convex/types";

type PersonLike = { name?: string | null; email?: string | null };

/** Conversation assignment (#180): the inbox filter for a view, and how to show an assignee. */
export function toInboxAssigneeFilter(view: MobileAssigneeView): "me" | "unassigned" | undefined {
  if (view === "mine") {
    return "me";
  }
  return view === "unassigned" ? "unassigned" : undefined;
}

export function getAssigneeName(person: PersonLike): string {
  return person.name?.trim() || person.email?.trim() || "Former member";
}

/** "Alice Martin" gives "AM", "bob@example.com" gives "B". */
export function getAssigneeInitials(person: PersonLike): string {
  const name = person.name?.trim();
  if (name) {
    const words = name.split(/\s+/).filter(Boolean);
    const initials = words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}` : words[0][0];
    return initials.toUpperCase();
  }
  return (person.email?.trim()[0] ?? "?").toUpperCase();
}
