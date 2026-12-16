import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { FolderOpen } from "lucide-react";
import {
  decodeRouteParam,
  fetchHelpCenterHome,
  getHelpCenterRequestContext,
} from "@/lib/helpCenter/data";
import { formatMessage, getHelpCenterMessages } from "@/lib/helpCenter/messages";
import {
  buildHelpCenterMetadata,
  buildLanguageAlternates,
  helpCenterTitle,
} from "@/lib/helpCenter/seo";
import {
  ArticleList,
  CollectionGrid,
  HelpCenterShell,
  PrivateHelpCenterNotice,
} from "../HelpCenterViews";
import {
  isDefaultLanguagePrefix,
  NOT_FOUND_METADATA,
  requestedLanguage,
  requireLanguage,
  type HelpCenterRouteParams,
} from "./shared";

export type HelpCenterHomeProps = { params: Promise<HelpCenterRouteParams> };

async function loadHome(params: HelpCenterHomeProps["params"]) {
  const { helpCenter, lang } = await params;
  const language = requestedLanguage(lang);
  if (language === null) {
    return null;
  }
  const data = await fetchHelpCenterHome(decodeRouteParam(helpCenter), language);
  return data ? { ...data, lang } : null;
}

export async function generateHomeMetadata({ params }: HelpCenterHomeProps): Promise<Metadata> {
  const data = await loadHome(params);
  if (!data?.language) {
    return NOT_FOUND_METADATA;
  }
  const { helpCenter, language } = data;
  const context = await getHelpCenterRequestContext(helpCenter.slug, helpCenter.defaultLanguage);
  return buildHelpCenterMetadata({
    title: helpCenterTitle(helpCenter.name, language),
    description: formatMessage(getHelpCenterMessages(language).homeDescription, {
      name: helpCenter.name,
    }),
    canonicalUrl: context.absoluteUrl(context.linksFor(language).home()),
    siteName: helpCenterTitle(helpCenter.name, language),
    noIndex: helpCenter.accessPolicy !== "public",
    language,
    languages: buildLanguageAlternates(
      helpCenter.languages.map((entry) => ({
        language: entry,
        url: context.absoluteUrl(context.linksFor(entry).home()),
      })),
      helpCenter.defaultLanguage
    ),
  });
}

export async function HelpCenterHomePage({
  params,
}: HelpCenterHomeProps): Promise<React.JSX.Element> {
  const data = await loadHome(params);
  if (!data) {
    notFound();
  }
  const { helpCenter, collections, articles } = data;
  if (helpCenter.accessPolicy !== "public") {
    return <PrivateHelpCenterNotice name={helpCenter.name} />;
  }
  const language = requireLanguage(data.language);
  const context = await getHelpCenterRequestContext(helpCenter.slug, helpCenter.defaultLanguage);
  if (isDefaultLanguagePrefix(data.lang, helpCenter)) {
    permanentRedirect(context.links.home());
  }
  const links = context.linksFor(language);
  const messages = getHelpCenterMessages(language);
  const topLevelCollections = collections.filter(
    (collection) =>
      !collection.parentId || !collections.some((parent) => parent._id === collection.parentId)
  );
  const collectionNames = new Map(collections.map((collection) => [collection._id, collection.name]));

  return (
    <HelpCenterShell
      name={helpCenter.name}
      links={links}
      language={language}
      languageOptions={helpCenter.languages.map((entry) => ({
        language: entry,
        href: context.linksFor(entry).home(),
      }))}
      titleIsPageHeading
    >
      {articles.length === 0 ? (
        <div className="text-center py-12">
          <FolderOpen className="h-12 w-12 mx-auto text-gray-400 mb-4" />
          <h2 className="text-lg font-medium mb-2">{messages.noArticlesTitle}</h2>
          <p className="text-gray-500">{messages.noArticlesBody}</p>
        </div>
      ) : (
        <>
          <CollectionGrid collections={topLevelCollections} links={links} messages={messages} />
          <section className={topLevelCollections.length > 0 ? "mt-12" : undefined}>
            <h2 className="text-xl font-semibold mb-6">{messages.allArticles}</h2>
            <ArticleList
              articles={articles}
              linksFor={context.linksFor}
              collectionNames={collectionNames}
              uncategorizedLabel={messages.uncategorized}
            />
          </section>
        </>
      )}
    </HelpCenterShell>
  );
}
