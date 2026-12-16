import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { DuplicateContactsNotice } from "./DuplicateContactsNotice";
import type { DuplicateContactSummary } from "./hooks/useVisitorsConvex";

function visitorId(value: string): Id<"visitors"> {
  return value as Id<"visitors">;
}

const DUPLICATES: DuplicateContactSummary[] = [
  {
    _id: visitorId("visitor-email-1"),
    readableId: "calm-otter-42",
    email: "ada@example.com",
    hasTrustedEmail: true,
    createdAt: 1700000000000,
  },
  {
    _id: visitorId("visitor-widget-2"),
    readableId: "bright-lynx-11",
    name: "Ada Lovelace",
    email: "Ada@Example.com",
    externalUserId: "usr_ada",
    identityVerified: true,
    hasTrustedEmail: false,
    createdAt: 1700000001000,
  },
];

describe("DuplicateContactsNotice (#425)", () => {
  it("renders nothing when there are no duplicates", () => {
    const { container } = render(
      <DuplicateContactsNotice
        duplicates={[]}
        targetLabel="Ada"
        canMerge={true}
        onMerge={vi.fn()}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows compact notice with contact link and hides Merge when user lacks permission", () => {
    render(
      <DuplicateContactsNotice
        duplicates={DUPLICATES}
        targetLabel="Ada"
        canMerge={false}
        onMerge={vi.fn()}
      />
    );

    const first = screen.getByTestId("duplicate-contact-item-visitor-email-1");
    expect(first).toHaveTextContent("Same email as ada@example.com (contact #calm-otter-42)");
    expect(screen.getByTestId("duplicate-contact-link-visitor-email-1")).toHaveAttribute(
      "href",
      "/contacts/visitor-email-1"
    );

    const second = screen.getByTestId("duplicate-contact-item-visitor-widget-2");
    expect(second).toHaveTextContent("Same email as Ada Lovelace (contact #bright-lynx-11)");
    expect(screen.getByTestId("duplicate-contact-link-visitor-widget-2")).toHaveAttribute(
      "href",
      "/contacts/visitor-widget-2"
    );

    expect(screen.queryByRole("button", { name: "Merge" })).not.toBeInTheDocument();
  });

  it("opens confirmation dialog and calls onMerge with the duplicate contact ID", async () => {
    const onMerge = vi.fn().mockResolvedValue(undefined);
    render(
      <DuplicateContactsNotice
        duplicates={[DUPLICATES[0]!]}
        targetLabel="Ada Lovelace"
        canMerge={true}
        onMerge={onMerge}
      />
    );

    fireEvent.click(screen.getByTestId("duplicate-contact-merge-visitor-email-1"));

    const dialog = screen.getByTestId("duplicate-contact-merge-dialog");
    expect(dialog).toHaveTextContent("Merge contacts?");
    expect(dialog).toHaveTextContent("ada@example.com");
    expect(dialog).toHaveTextContent("(contact #calm-otter-42)");
    expect(dialog).toHaveTextContent("Ada Lovelace");
    expect(dialog).toHaveTextContent("cannot be undone");

    fireEvent.click(screen.getByTestId("duplicate-contact-merge-confirm"));

    await waitFor(() => {
      expect(onMerge).toHaveBeenCalledWith("visitor-email-1");
    });
  });

  it("shows an error alert in the dialog when merging fails", async () => {
    const onMerge = vi.fn().mockRejectedValue(new Error("boom"));
    render(
      <DuplicateContactsNotice
        duplicates={[DUPLICATES[0]!]}
        targetLabel="Ada Lovelace"
        canMerge={true}
        onMerge={onMerge}
      />
    );

    fireEvent.click(screen.getByTestId("duplicate-contact-merge-visitor-email-1"));
    fireEvent.click(screen.getByTestId("duplicate-contact-merge-confirm"));

    await waitFor(() => {
      expect(screen.getByTestId("duplicate-contact-merge-error")).toHaveTextContent(
        "Failed to merge contacts"
      );
    });
  });
});
