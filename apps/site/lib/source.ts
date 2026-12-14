import { llms, loader } from "fumadocs-core/source";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import { openapi } from "./openapi";
import { docsRoute } from "./shared";

const docs = defineDocs({
  dir: "content/docs",
  docs: { schema: pageSchema },
  meta: { schema: metaSchema },
});

export const source = loader(
  {
    docs: docs.toFumadocsSource(),
    // One page per operation, grouped by tag, under /docs/api/reference.
    openapi: await openapi.staticSource({
      baseDir: "api/reference",
      per: "operation",
      groupBy: "tag",
      meta: true,
    }),
  },
  {
    baseUrl: docsRoute,
    plugins: [openapi.loaderPlugin()],
  }
);

export const docsLlms = llms(source, {
  renderPage: async (page) => {
    if (page.type === "openapi") return `# ${page.data.title} (${page.url})`;
    return `# ${page.data.title} (${page.url})

${await page.data.getText("processed")}`;
  },
  renderUrl: (item) => (/^\/.*\.(md|txt)$/.test(item.url) ? `/llms.mdx${item.url}` : item.url),
});
