import Link from "next/link";
import { source } from "@/lib/source";

// Index of the generated API reference: every operation and webhook event, grouped as in the
// sidebar. Built from the pages themselves, so it follows docs/api/openapi.json.
export function APIReferenceIndex() {
  const groups = new Map<string, { title: string; pages: { url: string; title: string }[] }>();
  const tree = source.getPageTree() as unknown as TreeNode;

  for (const page of source.getPages()) {
    if (page.type !== "openapi") continue;
    const folder = page.slugs[2];
    if (!folder) continue;
    if (!groups.has(folder)) groups.set(folder, { title: folderTitle(tree, folder), pages: [] });
    groups.get(folder)!.pages.push({ url: page.url, title: String(page.data.title) });
  }

  return (
    <div className="not-prose grid gap-8 sm:grid-cols-2">
      {[...groups.values()].map((group) => (
        <section key={group.title}>
          <h2 className="answel-label mb-3">{group.title}</h2>
          <ul className="space-y-1.5 text-sm">
            {group.pages.map((page) => (
              <li key={page.url}>
                <Link href={page.url} className="hover:text-fd-primary">
                  {page.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

type TreeNode = { type: string; name?: unknown; children?: TreeNode[]; index?: { url: string } };

// The folder names come from the OpenAPI tags, as shown in the sidebar.
function folderTitle(tree: TreeNode, folder: string): string {
  const stack: TreeNode[] = [tree];
  while (stack.length) {
    const node = stack.pop()!;
    if (node.type === "folder" && node.children?.some((c) => hasSlug(c, folder))) {
      return typeof node.name === "string" ? node.name : folder;
    }
    stack.push(...(node.children ?? []));
  }
  return folder;
}

function hasSlug(node: TreeNode & { url?: string }, folder: string): boolean {
  return typeof node.url === "string" && node.url.startsWith(`/docs/api/reference/${folder}/`);
}
