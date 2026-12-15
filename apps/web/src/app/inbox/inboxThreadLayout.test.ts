import { describe, expect, it } from "vitest";
import { INBOX_THREAD_STEPS, getInboxThreadLayout } from "./inboxThreadLayout";

function densityFor(paneWidth: number | null, contactPanelPreferred = true) {
  const layout = getInboxThreadLayout({
    paneWidth,
    isCompactViewport: false,
    contactPanelPreferred,
  });
  return INBOX_THREAD_STEPS[layout.baseStep]!.density;
}

describe("getInboxThreadLayout", () => {
  it("keeps the viewport layout before the pane is measured", () => {
    expect(
      getInboxThreadLayout({
        paneWidth: null,
        isCompactViewport: false,
        contactPanelPreferred: true,
      })
    ).toMatchObject({ contactPanelMode: "inline", baseStep: 0 });
    expect(
      getInboxThreadLayout({
        paneWidth: null,
        isCompactViewport: true,
        contactPanelPreferred: true,
      })
    ).toMatchObject({ contactPanelMode: "overlay", baseStep: 0 });
  });

  it("puts the contact panel in a drawer when the pane is too narrow for three columns", () => {
    // What a 1180px window leaves to the pane beside the sidebar and the list
    const layout = getInboxThreadLayout({
      paneWidth: 580,
      isCompactViewport: false,
      contactPanelPreferred: true,
    });
    expect(layout.contactPanelMode).toBe("overlay");
    expect(layout.mainWidth).toBe(580);
    expect(INBOX_THREAD_STEPS[layout.baseStep]).toEqual({
      density: "compact",
      showAssigneeName: false,
    });
    expect(layout.showDraftLabel).toBe(false);
  });

  it("moves secondary actions into a menu, still on one line, at 1024px", () => {
    expect(densityFor(420)).toBe("tight");
  });

  it("keeps the contact column inline on a wide pane and gives the rest to the thread", () => {
    const layout = getInboxThreadLayout({
      paneWidth: 1100,
      isCompactViewport: false,
      contactPanelPreferred: true,
    });
    expect(layout.contactPanelMode).toBe("inline");
    expect(layout.mainWidth).toBe(844);
    expect(INBOX_THREAD_STEPS[layout.baseStep]!.density).toBe("compact");
  });

  it("gives the column's width back to the thread when the user hides it", () => {
    const layout = getInboxThreadLayout({
      paneWidth: 1300,
      isCompactViewport: false,
      contactPanelPreferred: false,
    });
    expect(layout.mainWidth).toBe(1300);
    expect(INBOX_THREAD_STEPS[layout.baseStep]!.density).toBe("full");
  });

  it("switches to two rows and an overflow menu on a phone", () => {
    expect(densityFor(358)).toBe("narrow");
  });
});
