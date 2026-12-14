import type { Metadata } from "next";
import {
  generateSearchMetadata,
  HelpCenterSearchPage,
  type SearchPageProps,
} from "../_pages/search";

/** Default language of the help center (#188, #189). */
export async function generateMetadata(props: SearchPageProps): Promise<Metadata> {
  return generateSearchMetadata(props);
}

export default async function Page(props: SearchPageProps): Promise<React.JSX.Element> {
  return HelpCenterSearchPage(props);
}
