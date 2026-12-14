import type { Metadata } from "next";
import {
  generateCollectionMetadata,
  HelpCenterCollectionPage,
  type CollectionPageProps,
} from "../../_pages/collection";

/** Default language of the help center (#188, #189). */
export async function generateMetadata(props: CollectionPageProps): Promise<Metadata> {
  return generateCollectionMetadata(props);
}

export default async function Page(props: CollectionPageProps): Promise<React.JSX.Element> {
  return HelpCenterCollectionPage(props);
}
