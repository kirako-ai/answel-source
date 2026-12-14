import type { Metadata } from "next";
import {
  generateArticleMetadata,
  HelpCenterArticlePage,
  type ArticlePageProps,
} from "../../../_pages/article";

/** Another language of the help center: `/<identifier>/<lang>/...` (#189). */
export async function generateMetadata(props: ArticlePageProps): Promise<Metadata> {
  return generateArticleMetadata(props);
}

export default async function Page(props: ArticlePageProps): Promise<React.JSX.Element> {
  return HelpCenterArticlePage(props);
}
