import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import { getHelpCenterMessages } from "@/lib/helpCenter/messages";
import { helpCenterLinks } from "@/lib/helpCenter/routing";
import { SOURCE_REPOSITORY_URL } from "@/lib/sourceLink";
import { ArticleList, HelpCenterShell } from "./HelpCenterViews";

/** The public help center links to the source code, like the app and the widget (#222). */
describe("HelpCenterShell", () => {
  it("shows a source code link in the page language and syncs document lang", () => {
    document.documentElement.lang = "en";
    render(
      <HelpCenterShell
        name="Acme"
        links={helpCenterLinks("/hc/acme/fr")}
        language="fr"
        languageOptions={[
          { language: "en", href: "/hc/acme" },
          { language: "fr", href: "/hc/acme/fr" },
        ]}
      >
        <p>Contenu</p>
      </HelpCenterShell>
    );
    const link = screen.getByRole("link", { name: "Code source" });
    expect(link.getAttribute("href")).toContain(SOURCE_REPOSITORY_URL);
    expect(document.documentElement.lang).toBe("fr");
    expect(screen.getByRole("link", { name: "English" })).toHaveAttribute("hreflang", "en");
  });
});

describe("ArticleList", () => {
  it("labels uncategorized articles in the page language alongside collection names", () => {
    const billingId = "collection_billing" as Id<"collections">;
    const messages = getHelpCenterMessages("fr");
    render(
      <ArticleList
        articles={[
          {
            _id: "article_1" as Id<"articles">,
            slug: "guide-facturation",
            title: "Guide facturation",
            collectionId: billingId,
            contentPreview: "Aperçu",
            updatedAt: 100,
            language: "fr",
          },
          {
            _id: "article_2" as Id<"articles">,
            slug: "faq-generale",
            title: "FAQ",
            contentPreview: "Aperçu",
            updatedAt: 200,
            language: "fr",
          },
        ]}
        linksFor={() => helpCenterLinks("/hc/acme/fr")}
        collectionNames={new Map([[billingId, "Facturation"]])}
        uncategorizedLabel={messages.uncategorized}
      />
    );

    expect(screen.getByText("Facturation")).toBeInTheDocument();
    expect(screen.getByText("Sans catégorie")).toBeInTheDocument();
  });
});
