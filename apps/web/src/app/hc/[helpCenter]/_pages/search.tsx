import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { FileText } from "lucide-react";
import {
  decodeRouteParam,
  getHelpCenterRequestContext,
  searchHelpCenter,
} from "@/lib/helpCenter/data";
import { formatMessage, getHelpCenterMessages } from "@/lib/helpCenter/messages";
import { buildHelpCenterMetadata, helpCenterTitle } from "@/lib/helpCenter/seo";
import { ArticleList, HelpCenterShell, PrivateHelpCenterNotice } from "../HelpCenterViews";
import { SearchRecorder } from "./StatsRecorders";
import {
  isDefaultLanguagePrefix,
  NOT_FOUND_METADATA,
  requestedLanguage,
  requireLanguage,
  type HelpCenterRouteParams,
} from "./shared";

export type SearchPageProps = {
  params: Promise<HelpCenterRouteParams>;
  searchParams: Promise<{ q?: string | string[] }>;
};

async function loadSearch({ params, searchParams }: SearchPageProps) {
  const [{ helpCenter, lang }, { q }] = await Promise.all([params, searchParams]);
  const query = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) ?? "";
  const language = requestedLanguage(lang);
  if (language === null) {
    return { query, lang, data: null };
  }
  return {
    query,
    lang,
    data: await searchHelpCenter(decodeRouteParam(helpCenter), query, language),
  };
}

export async function generateSearchMetadata(props: SearchPageProps): Promise<Metadata> {
  const { data } = await loadSearch(props);
  if (!data?.language) {
    return NOT_FOUND_METADATA;
  }
  const { helpCenter, language } = data;
  const siteName = helpCenterTitle(helpCenter.name, language);
  const messages = getHelpCenterMessages(language);
  const context = await getHelpCenterRequestContext(helpCenter.slug, helpCenter.defaultLanguage);
  // Result pages are not indexed: search engines get the articles themselves.
  return buildHelpCenterMetadata({
    title: `${messages.searchTitle} | ${siteName}`,
    description: formatMessage(messages.searchDescription, { name: helpCenter.name }),
    canonicalUrl: context.absoluteUrl(context.linksFor(language).search()),
    siteName,
    noIndex: true,
    language,
  });
}

export async function HelpCenterSearchPage(props: SearchPageProps): Promise<React.JSX.Element> {
  const { query, lang, data } = await loadSearch(props);
  if (!data) {
    notFound();
  }
  const { helpCenter, results } = data;
  if (helpCenter.accessPolicy !== "public") {
    return <PrivateHelpCenterNotice name={helpCenter.name} />;
  }
  const language = requireLanguage(data.language);
  const context = await getHelpCenterRequestContext(helpCenter.slug, helpCenter.defaultLanguage);
  if (isDefaultLanguagePrefix(lang, helpCenter)) {
    permanentRedirect(context.links.search(query || undefined));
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
        href: context.linksFor(entry).search(query || undefined),
      }))}
      query={query}
    >
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-gray-500 mb-6">
        <Link href={links.home()} className="hover:text-primary">
          {messages.helpCenter}
        </Link>
        <span>/</span>
        <span className="text-gray-900">{messages.searchTitle}</span>
      </nav>
      {query.length < 2 ? (
        <h1 className="text-xl font-semibold">{messages.searchTooShort}</h1>
      ) : (
        <>
          <SearchRecorder
            helpCenterSlug={helpCenter.slug}
            query={query}
            resultCount={results.length}
          />
          <h1 className="text-xl font-semibold mb-6">
            {formatMessage(messages.searchResultsFor, { query })}
          </h1>
          {results.length === 0 ? (
            <div className="text-center py-12">
              <FileText className="h-12 w-12 mx-auto text-gray-400 mb-4" />
              <p className="text-gray-500">{messages.noResults}</p>
            </div>
          ) : (
            <ArticleList articles={results} linksFor={context.linksFor} withExcerpt />
          )}
        </>
      )}
    </HelpCenterShell>
  );
}
