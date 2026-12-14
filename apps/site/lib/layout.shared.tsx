import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { links } from "./shared";

function Logo() {
  return (
    <>
      <img src="/logo-on-light.svg" alt="answel" className="h-[18px] w-auto dark:hidden" />
      <img src="/logo-on-dark.svg" alt="answel" className="hidden h-[18px] w-auto dark:block" />
    </>
  );
}

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: <Logo />,
      url: "/docs",
    },
    links: [{ text: "Log in", url: links.app, external: true }],
    githubUrl: links.github,
  };
}
