import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import {
  decodeRouteParam,
  fetchHelpCenterCollection,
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

export type CollectionPageProps = {
  params: Promise<HelpCenterRouteParams & { collectionSlug: string }>;
};

async function loadCollection(params: CollectionPageProps["params"]) {
  const { helpCenter, collectionSlug, lang } = await params;
  const language = requestedLanguage(lang);
  if (language === null) {
    return null;
  }
  const data = await fetchHelpCenterCollection(
    decodeRouteParam(helpCenter),
    decodeRouteParam(collectionSlug),
    language
  );
  return data ? { ...data, lang } : null;
}

export async function generateCollectionMetadata({
  params,
}: CollectionPageProps): Promise<Metadata> {
  const data = await loadCollection(params);
  if (!data?.language) {
    return NOT_FOUND_METADATA;
  }
  const { helpCenter, collection, language } = data;
  const siteName = helpCenterTitle(helpCenter.name, language);
  if (!collection) {
    return {
      title: `Collection not found | ${siteName}`,
      robots: { index: false, follow: false },
    };
  }
  const context = await getHelpCenterRequestContext(helpCenter.slug, helpCenter.defaultLanguage);
  return buildHelpCenterMetadata({
    title: `${collection.name} | ${siteName}`,
    description:
      collection.description ||
      formatMessage(getHelpCenterMessages(language).collectionDescription, {
        collection: collection.name,
        name: helpCenter.name,
      }),
    canonicalUrl: context.absoluteUrl(context.linksFor(language).collection(collection.slug)),
    siteName,
    noIndex: helpCenter.accessPolicy !== "public",
    language,
    // A collection has the same slug in every language
    languages: buildLanguageAlternates(
      helpCenter.languages.map((entry) => ({
        language: entry,
        url: context.absoluteUrl(context.linksFor(entry).collection(collection.slug)),
      })),
      helpCenter.defaultLanguage
    ),
  });
}

export async function HelpCenterCollectionPage({
  params,
}: CollectionPageProps): Promise<React.JSX.Element> {
  const data = await loadCollection(params);
  if (!data) {
    notFound();
  }
  const { helpCenter, collection, childCollections, articles } = data;
  if (helpCenter.accessPolicy !== "public") {
    return <PrivateHelpCenterNotice name={helpCenter.name} />;
  }
  const language = requireLanguage(data.language);
  if (!collection) {
    notFound();
  }
  const context = await getHelpCenterRequestContext(helpCenter.slug, helpCenter.defaultLanguage);
  if (isDefaultLanguagePrefix(data.lang, helpCenter)) {
    permanentRedirect(context.links.collection(collection.slug));
  }
  const links = context.linksFor(language);
  const messages = getHelpCenterMessages(language);

  return (
    <HelpCenterShell
      name={helpCenter.name}
      links={links}
      language={language}
      languageOptions={helpCenter.languages.map((entry) => ({
        language: entry,
        href: context.linksFor(entry).collection(collection.slug),
      }))}
    >
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-gray-500 mb-6">
        <Link href={links.home()} className="hover:text-primary">
          {messages.helpCenter}
        </Link>
        <span>/</span>
        <span className="text-gray-900">{collection.name}</span>
      </nav>
      <h1 className="text-2xl font-bold mb-2">{collection.name}</h1>
      {collection.description && <p className="text-gray-600 mb-8">{collection.description}</p>}
      <CollectionGrid collections={childCollections} links={links} messages={messages} />
      {articles.length > 0 && (
        <section className={childCollections.length > 0 ? "mt-10" : "mt-6"}>
          <ArticleList articles={articles} linksFor={context.linksFor} withExcerpt />
        </section>
      )}
    </HelpCenterShell>
  );
}
