import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  decodeRouteParam,
  fetchHelpCenterArticle,
  getHelpCenterRequestContext,
} from "@/lib/helpCenter/data";
import { getHelpCenterMessages } from "@/lib/helpCenter/messages";
import { renderArticleHtml } from "@/lib/helpCenter/renderArticleHtml";
import {
  buildHelpCenterMetadata,
  buildLanguageAlternates,
  describeArticle,
  helpCenterTitle,
} from "@/lib/helpCenter/seo";
import { HelpCenterShell, PrivateHelpCenterNotice } from "../HelpCenterViews";
import { ArticleFeedback } from "./ArticleFeedback";
import { ArticleViewRecorder } from "./StatsRecorders";
import {
  isDefaultLanguagePrefix,
  NOT_FOUND_METADATA,
  requestedLanguage,
  requireLanguage,
  type HelpCenterRouteParams,
} from "./shared";

export type ArticlePageProps = {
  params: Promise<HelpCenterRouteParams & { articleSlug: string }>;
};

async function loadArticle(params: ArticlePageProps["params"]) {
  const { helpCenter, articleSlug, lang } = await params;
  const language = requestedLanguage(lang);
  if (language === null) {
    return null;
  }
  const data = await fetchHelpCenterArticle(
    decodeRouteParam(helpCenter),
    decodeRouteParam(articleSlug),
    language
  );
  return data ? { ...data, lang } : null;
}

export async function generateArticleMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const data = await loadArticle(params);
  if (!data?.language) {
    return NOT_FOUND_METADATA;
  }
  const { helpCenter, article, language } = data;
  const siteName = helpCenterTitle(helpCenter.name, language);
  if (!article) {
    return { title: `Article not found | ${siteName}`, robots: { index: false, follow: false } };
  }
  const context = await getHelpCenterRequestContext(helpCenter.slug, helpCenter.defaultLanguage);
  return buildHelpCenterMetadata({
    title: `${article.title} | ${siteName}`,
    description: describeArticle(article.content) || article.title,
    canonicalUrl: context.absoluteUrl(context.linksFor(language).article(article.slug)),
    siteName,
    type: "article",
    publishedTime: article.publishedAt,
    modifiedTime: article.updatedAt,
    noIndex: helpCenter.accessPolicy !== "public",
    language,
    languages: buildLanguageAlternates(
      article.alternates.map((alternate) => ({
        language: alternate.language,
        url: context.absoluteUrl(context.linksFor(alternate.language).article(alternate.slug)),
      })),
      helpCenter.defaultLanguage
    ),
  });
}

export async function HelpCenterArticlePage({
  params,
}: ArticlePageProps): Promise<React.JSX.Element> {
  const data = await loadArticle(params);
  if (!data) {
    notFound();
  }
  const { helpCenter, article } = data;
  if (helpCenter.accessPolicy !== "public") {
    return <PrivateHelpCenterNotice name={helpCenter.name} />;
  }
  const language = requireLanguage(data.language);
  if (!article) {
    notFound();
  }
  const context = await getHelpCenterRequestContext(helpCenter.slug, helpCenter.defaultLanguage);
  if (isDefaultLanguagePrefix(data.lang, helpCenter)) {
    permanentRedirect(context.links.article(article.slug));
  }
  const links = context.linksFor(language);
  const messages = getHelpCenterMessages(language);

  return (
    <HelpCenterShell
      name={helpCenter.name}
      links={links}
      language={language}
      languageOptions={article.alternates.map((alternate) => ({
        language: alternate.language,
        href: context.linksFor(alternate.language).article(alternate.slug),
      }))}
    >
      <ArticleViewRecorder
        helpCenterSlug={helpCenter.slug}
        articleSlug={article.slug}
        language={language === helpCenter.defaultLanguage ? undefined : language}
      />
      <div className="max-w-3xl mx-auto">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-gray-500 mb-6">
          <Link href={links.home()} className="hover:text-primary">
            {messages.helpCenter}
          </Link>
          {article.collection ? (
            <>
              <span>/</span>
              <Link href={links.collection(article.collection.slug)} className="hover:text-primary">
                {article.collection.name}
              </Link>
            </>
          ) : (
            <>
              <span>/</span>
              <span>{messages.uncategorized}</span>
            </>
          )}
          <span>/</span>
          <span className="text-gray-900">{article.title}</span>
        </nav>

        <article className="bg-background rounded-lg border p-8">
          <h1 className="text-3xl font-bold mb-6">{article.title}</h1>
          <div
            className="prose prose-purple max-w-none"
            dangerouslySetInnerHTML={{ __html: renderArticleHtml(article.content) }}
          />
          <div className="mt-12 pt-8 border-t text-center">
            <ArticleFeedback
              helpCenterSlug={helpCenter.slug}
              articleSlug={article.slug}
              language={language === helpCenter.defaultLanguage ? undefined : language}
              labels={{
                question: messages.feedbackQuestion,
                yes: messages.feedbackYes,
                no: messages.feedbackNo,
                thanks: messages.feedbackThanks,
              }}
            />
          </div>
        </article>

        <Link
          href={links.home()}
          className="inline-flex items-center text-primary hover:underline mt-6"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          {messages.backToHelpCenter}
        </Link>
      </div>
    </HelpCenterShell>
  );
}
