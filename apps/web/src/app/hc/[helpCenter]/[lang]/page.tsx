import type { Metadata } from "next";
import { generateHomeMetadata, HelpCenterHomePage, type HelpCenterHomeProps } from "../_pages/home";

/** Another language of the help center: `/<identifier>/<lang>/...` (#189). */
export async function generateMetadata(props: HelpCenterHomeProps): Promise<Metadata> {
  return generateHomeMetadata(props);
}

export default async function Page(props: HelpCenterHomeProps): Promise<React.JSX.Element> {
  return HelpCenterHomePage(props);
}
