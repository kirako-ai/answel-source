import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicArticleSummary, PublicCollection } from "@/lib/helpCenter/data";
import {
  formatMessage,
  getHelpCenterMessages,
  LANGUAGE_NAMES,
  type HelpCenterLanguage,
  type HelpCenterMessages,
} from "@/lib/helpCenter/messages";
import type { HelpCenterLinks } from "@/lib/helpCenter/routing";
import { describeArticle } from "@/lib/helpCenter/seo";
import { sourceCodeUrl } from "@/lib/sourceLink";
import { HtmlLangSync } from "./_pages/HtmlLangSync";

/** Server-rendered building blocks of the public help center pages (#188, #189). */

/** A version of the current page in another language, for the language switcher. */
export type LanguageOption = { language: HelpCenterLanguage; href: string };

export function LanguageSwitcher({
  current,
  options,
  label,
}: {
  current: HelpCenterLanguage;
  options: LanguageOption[];
  label: string;
}): React.JSX.Element | null {
  if (options.length < 2) {
    return null;
  }
  return (
    <nav aria-label={label} className="flex justify-center gap-3 text-sm mb-4">
      {options.map((option) =>
        option.language === current ? (
          <span key={option.language} aria-current="true" className="font-semibold underline">
            {LANGUAGE_NAMES[option.language]}
          </span>
        ) : (
          <Link
            key={option.language}
            href={option.href}
            hrefLang={option.language}
            lang={option.language}
            className="text-primary-foreground/80 hover:underline"
          >
            {LANGUAGE_NAMES[option.language]}
          </Link>
        )
      )}
    </nav>
  );
}

export function HelpCenterShell({
  name,
  links,
  language,
  languageOptions = [],
  query,
  titleIsPageHeading = false,
  children,
}: {
  name: string;
  /** Links of the page's language. */
  links: HelpCenterLinks;
  language: HelpCenterLanguage;
  languageOptions?: LanguageOption[];
  query?: string;
  /** The page's only h1 is "Help Center" (home); other pages have their own h1. */
  titleIsPageHeading?: boolean;
  children: ReactNode;
}): React.JSX.Element {
  const TitleTag = titleIsPageHeading ? "h1" : "p";
  const messages = getHelpCenterMessages(language);
  return (
    <div lang={language} className="min-h-screen bg-gradient-to-b from-primary/5 to-background">
      <HtmlLangSync language={language} />
      <header className="bg-primary text-primary-foreground py-12">
        <div className="container mx-auto px-4 text-center">
          <LanguageSwitcher
            current={language}
            options={languageOptions}
            label={messages.language}
          />
          <Link href={links.home()} className="hover:underline">
            <p className="text-sm uppercase tracking-wide text-primary-foreground/80 mb-2">
              {name}
            </p>
          </Link>
          <TitleTag className="text-3xl font-bold mb-6">{messages.helpCenter}</TitleTag>
          <form
            action={links.search()}
            method="get"
            role="search"
            className="max-w-xl mx-auto flex gap-2"
          >
            <label htmlFor="help-center-search" className="sr-only">
              {messages.searchLabel}
            </label>
            <input
              id="help-center-search"
              type="search"
              name="q"
              defaultValue={query}
              minLength={2}
              maxLength={100}
              placeholder={messages.searchPlaceholder}
              className="flex-1 rounded-md px-4 py-3 text-base text-gray-900 bg-background border border-transparent focus:outline-none focus:ring-2 focus:ring-background/60"
            />
            <button
              type="submit"
              className="rounded-md bg-background/15 px-4 py-3 font-medium hover:bg-background/25 transition-colors"
            >
              {messages.searchButton}
            </button>
          </form>
        </div>
      </header>
      <main className="container mx-auto px-4 py-10">{children}</main>
      {/* AGPL-3.0 section 13: visitors use the program too, so they get the source link. */}
      <footer className="container mx-auto px-4 pb-8 text-center">
        <a
          href={sourceCodeUrl(process.env.NEXT_PUBLIC_ANSWEL_SOURCE_COMMIT)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-gray-500 hover:text-gray-700 hover:underline"
          data-testid="help-center-source-link"
        >
          {messages.sourceCode}
        </a>
      </footer>
    </div>
  );
}

export function CollectionGrid({
  collections,
  links,
  messages,
}: {
  collections: PublicCollection[];
  links: HelpCenterLinks;
  messages: HelpCenterMessages;
}): React.JSX.Element | null {
  if (collections.length === 0) {
    return null;
  }
  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {collections.map((collection) => (
        <Link
          key={collection._id}
          href={links.collection(collection.slug)}
          className="bg-background border rounded-lg p-6 hover:shadow-md transition-shadow"
        >
          <div className="flex items-center gap-4 mb-3">
            <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center text-2xl">
              {collection.icon || "📁"}
            </div>
            <div>
              <h3 className="font-semibold text-lg">{collection.name}</h3>
              <p className="text-sm text-gray-500">
                {formatMessage(
                  collection.articleCount === 1
                    ? messages.articleCountOne
                    : messages.articleCountOther,
                  { count: collection.articleCount }
                )}
              </p>
            </div>
          </div>
          {collection.description && (
            <p className="text-gray-600 text-sm">{collection.description}</p>
          )}
        </Link>
      ))}
    </div>
  );
}

export function ArticleList({
  articles,
  linksFor,
  withExcerpt = false,
  collectionNames,
  uncategorizedLabel,
}: {
  articles: PublicArticleSummary[];
  /** An untranslated article links to its page in the default language. */
  linksFor: (language: HelpCenterLanguage) => HelpCenterLinks;
  withExcerpt?: boolean;
  collectionNames?: ReadonlyMap<string, string>;
  uncategorizedLabel?: string;
}): React.JSX.Element {
  return (
    <ul className="space-y-3">
      {articles.map((article) => {
        const collectionLabel =
          uncategorizedLabel !== undefined
            ? article.collectionId
              ? (collectionNames?.get(article.collectionId) ?? uncategorizedLabel)
              : uncategorizedLabel
            : undefined;
        return (
          <li key={article._id}>
            <Link
              href={linksFor(article.language).article(article.slug)}
              hrefLang={article.language}
              className="block bg-background border rounded-lg p-4 hover:shadow-md transition-shadow"
            >
              <h3 lang={article.language} className="font-medium text-primary hover:underline">
                {article.title}
              </h3>
              {collectionLabel && (
                <p className="text-xs text-gray-500 mt-1">{collectionLabel}</p>
              )}
              {withExcerpt && (
                <p className="text-gray-500 text-sm mt-1 line-clamp-2">
                  {describeArticle(article.contentPreview)}
                </p>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function HelpCenterNotice({
  title,
  message,
}: {
  title: string;
  message: string;
}): React.JSX.Element {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center px-6 max-w-md">
        <h1 className="text-2xl font-bold mb-2">{title}</h1>
        <p className="text-gray-500">{message}</p>
      </div>
    </div>
  );
}

export function PrivateHelpCenterNotice({ name }: { name: string }): React.JSX.Element {
  return (
    <HelpCenterNotice
      title="Help Center is private"
      message={`${name} restricts its Help Center to its team. Sign in to answel to read it.`}
    />
  );
}
