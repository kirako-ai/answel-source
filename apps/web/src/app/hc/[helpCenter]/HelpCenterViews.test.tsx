import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { helpCenterLinks } from "@/lib/helpCenter/routing";
import { SOURCE_REPOSITORY_URL } from "@/lib/sourceLink";
import { HelpCenterShell } from "./HelpCenterViews";

/** The public help center links to the source code, like the app and the widget (#222). */
describe("HelpCenterShell", () => {
  it("shows a source code link in the page language", () => {
    render(
      <HelpCenterShell name="Acme" links={helpCenterLinks("/hc/acme")} language="fr">
        <p>Contenu</p>
      </HelpCenterShell>
    );
    const link = screen.getByRole("link", { name: "Code source" });
    expect(link.getAttribute("href")).toContain(SOURCE_REPOSITORY_URL);
  });
});
