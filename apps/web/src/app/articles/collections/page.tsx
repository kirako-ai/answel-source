"use client";

import { useState } from "react";
import { appConfirm } from "@/lib/appConfirm";
import { useAuth } from "@/contexts/AuthContext";
import {
  Alert,
  AlertDescription,
  Button,
  DataTableShell,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  PageHeader,
  Textarea,
  type AlertProps,
} from "@answel/ui";
import {
  ArrowLeft,
  Plus,
  Pencil,
  Trash2,
  FolderOpen,
  CornerDownRight,
  CircleAlert,
  CheckCircle2,
  Info,
} from "lucide-react";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import {
  useArticleCollectionsConvex,
  type CollectionTranslation,
  type HelpCenterLanguage,
} from "../hooks/useArticleCollectionsConvex";
import { getErrorMessage } from "@answel/web-shared";

const COLLECTION_LANGUAGES: Array<{ value: HelpCenterLanguage; label: string }> = [
  { value: "en", label: "English" },
  { value: "fr", label: "French" },
  { value: "es", label: "Spanish" },
  { value: "de", label: "German" },
];

type TranslationFields = Partial<Record<HelpCenterLanguage, { name: string; description: string }>>;

function toTranslationFields(translations: CollectionTranslation[] | undefined): TranslationFields {
  const fields: TranslationFields = {};
  for (const translation of translations ?? []) {
    fields[translation.language] = {
      name: translation.name,
      description: translation.description ?? "",
    };
  }
  return fields;
}

function toCollectionTranslations(fields: TranslationFields): CollectionTranslation[] {
  return COLLECTION_LANGUAGES.flatMap(({ value }) => {
    const entry = fields[value];
    const name = entry?.name.trim() ?? "";
    if (!entry || !name) {
      return [];
    }
    const description = entry.description.trim();
    return [{ language: value, name, ...(description ? { description } : {}) }];
  });
}

interface CollectionFormData {
  name: string;
  description: string;
  icon: string;
  parentId: Id<"collections"> | "";
}

type NoticeTone = "info" | "success" | "warning" | "error";
type PageNotice = {
  tone: NoticeTone;
  message: string;
};

const ROOT_COLLECTION_KEY = "__root__";

const NOTICE_VARIANT: Record<NoticeTone, NonNullable<AlertProps["variant"]>> = {
  info: "default",
  success: "success",
  warning: "warning",
  error: "destructive",
};

const selectClassName =
  "h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground";

const getFriendlyCollectionError = (error: unknown) => {
  const message = getErrorMessage(error, "Something went wrong. Please try again.");
  const normalized = message.toLowerCase();

  if (normalized.includes("child collections")) {
    return "This collection has child collections. Move or delete those child collections first.";
  }
  if (normalized.includes("with articles")) {
    return "This collection still has articles. Move or delete those articles first.";
  }
  if (normalized.includes("its own parent")) {
    return "A collection cannot be set as its own parent.";
  }
  if (normalized.includes("own descendant")) {
    return "A collection cannot be moved into one of its own child collections.";
  }

  return message;
};

export default function CollectionsPage() {
  const { activeWorkspace } = useAuth();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<Id<"collections"> | null>(null);
  const [notice, setNotice] = useState<PageNotice | null>(null);
  const [formData, setFormData] = useState<CollectionFormData>({
    name: "",
    description: "",
    icon: "",
    parentId: "",
  });
  const [translationFields, setTranslationFields] = useState<TranslationFields>({});
  const { collections, createCollection, deleteCollection, updateCollection, workspace } =
    useArticleCollectionsConvex(activeWorkspace?._id);

  type CollectionItem = NonNullable<typeof collections>[number];
  type FlattenedCollectionRow = {
    collection: CollectionItem;
    depth: number;
    path: string;
    parentName: string;
    childCount: number;
  };

  const collectionItems = collections ?? [];
  const collectionMap = new Map(
    collectionItems.map((collection: CollectionItem) => [collection._id, collection] as const)
  );

  const childrenByParent = new Map<string, CollectionItem[]>();
  const childCountByCollectionId = new Map<string, number>();

  for (const collection of collectionItems) {
    const parentKey = collection.parentId ?? ROOT_COLLECTION_KEY;
    const siblings = childrenByParent.get(parentKey);
    if (siblings) {
      siblings.push(collection);
    } else {
      childrenByParent.set(parentKey, [collection]);
    }

    if (collection.parentId) {
      childCountByCollectionId.set(
        collection.parentId,
        (childCountByCollectionId.get(collection.parentId) ?? 0) + 1
      );
    }
  }

  for (const siblings of childrenByParent.values()) {
    siblings.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  }

  const getCollectionPath = (collectionId: Id<"collections">) => {
    const path: string[] = [];
    const seen = new Set<string>();
    let cursor: Id<"collections"> | undefined = collectionId;

    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const collection = collectionMap.get(cursor);
      if (!collection) {
        break;
      }
      path.unshift(collection.name);
      cursor = collection.parentId;
    }

    return path.join(" / ");
  };

  const flattenedCollections: FlattenedCollectionRow[] = [];
  const visitedCollectionIds = new Set<string>();

  const walkTree = (parentId: Id<"collections"> | undefined, depth: number) => {
    const parentKey = parentId ?? ROOT_COLLECTION_KEY;
    const children = childrenByParent.get(parentKey) ?? [];

    for (const child of children) {
      if (visitedCollectionIds.has(child._id)) {
        continue;
      }
      visitedCollectionIds.add(child._id);
      flattenedCollections.push({
        collection: child,
        depth,
        path: getCollectionPath(child._id),
        parentName: child.parentId
          ? (collectionMap.get(child.parentId)?.name ?? "Unknown")
          : "Root",
        childCount: childCountByCollectionId.get(child._id) ?? 0,
      });
      walkTree(child._id, depth + 1);
    }
  };

  walkTree(undefined, 0);

  // Guard against malformed parent relationships by rendering any leftovers.
  for (const collection of collectionItems) {
    if (visitedCollectionIds.has(collection._id)) {
      continue;
    }
    flattenedCollections.push({
      collection,
      depth: 0,
      path: getCollectionPath(collection._id) || collection.name,
      parentName: collection.parentId
        ? (collectionMap.get(collection.parentId)?.name ?? "Unknown")
        : "Root",
      childCount: childCountByCollectionId.get(collection._id) ?? 0,
    });
  }

  const getDescendantCollectionIds = (collectionId: Id<"collections">) => {
    const descendants = new Set<string>();
    const stack: Id<"collections">[] = [collectionId];

    while (stack.length > 0) {
      const currentId = stack.pop();
      if (!currentId) {
        continue;
      }
      const children = childrenByParent.get(currentId) ?? [];
      for (const child of children) {
        if (descendants.has(child._id)) {
          continue;
        }
        descendants.add(child._id);
        stack.push(child._id);
      }
    }

    return descendants;
  };

  const blockedParentIds = new Set<string>();
  if (editingId) {
    blockedParentIds.add(editingId);
    const descendants = getDescendantCollectionIds(editingId);
    for (const descendantId of descendants) {
      blockedParentIds.add(descendantId);
    }
  }
  const availableParentRows = flattenedCollections.filter(
    (row) => !blockedParentIds.has(row.collection._id)
  );

  const handleOpenModal = (collection?: NonNullable<typeof collections>[number]) => {
    setNotice(null);
    if (collection) {
      setEditingId(collection._id);
      setFormData({
        name: collection.name,
        description: collection.description || "",
        icon: collection.icon || "",
        parentId: collection.parentId ?? "",
      });
      setTranslationFields(toTranslationFields(collection.translations));
    } else {
      setEditingId(null);
      setFormData({ name: "", description: "", icon: "", parentId: "" });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setTranslationFields({});
    setFormData({ name: "", description: "", icon: "", parentId: "" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?._id) return;
    setNotice(null);

    try {
      if (editingId) {
        await updateCollection({
          id: editingId,
          name: formData.name,
          description: formData.description || undefined,
          icon: formData.icon || undefined,
          parentId: formData.parentId || null,
          translations: toCollectionTranslations(translationFields),
        });
      } else {
        await createCollection({
          workspaceId: activeWorkspace._id,
          name: formData.name,
          description: formData.description || undefined,
          icon: formData.icon || undefined,
          parentId: formData.parentId || undefined,
        });
      }
      setNotice({
        tone: "success",
        message: editingId ? "Collection updated." : "Collection created.",
      });
      handleCloseModal();
    } catch (error) {
      setNotice({
        tone: "error",
        message: getFriendlyCollectionError(error),
      });
    }
  };

  const handleDelete = async (collection: CollectionItem) => {
    const childCount = childCountByCollectionId.get(collection._id) ?? 0;
    if (childCount > 0) {
      setNotice({
        tone: "warning",
        message: `"${collection.name}" has ${childCount} child collection${
          childCount !== 1 ? "s" : ""
        }. Move or delete child collections first.`,
      });
      return;
    }

    const articleCount = collection.articleCount ?? 0;

    if (articleCount > 0) {
      setNotice({
        tone: "warning",
        message: `"${collection.name}" still has ${articleCount} article${
          articleCount !== 1 ? "s" : ""
        }. Move or delete those articles first.`,
      });
      return;
    }

    if (await appConfirm(`Delete "${collection.name}"? This cannot be undone.`)) {
      setNotice(null);
      try {
        await deleteCollection({ id: collection._id });
        setNotice({
          tone: "info",
          message: `Collection "${collection.name}" deleted.`,
        });
      } catch (error) {
        setNotice({
          tone: "error",
          message: getFriendlyCollectionError(error),
        });
      }
    }
  };

  return (
    <div className="container mx-auto space-y-6 px-4 py-8">
      <PageHeader
        eyebrow="HELP CENTER"
        title="Collections"
        description="Organize your articles into categories"
        actions={
          <>
            <Link href="/articles">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-4 w-4" />
                Back to Articles
              </Button>
            </Link>
            <Button onClick={() => handleOpenModal()}>
              <Plus className="h-4 w-4" />
              New Collection
            </Button>
          </>
        }
      />

      {notice && (
        <Alert variant={NOTICE_VARIANT[notice.tone]}>
          {notice.tone === "success" ? (
            <CheckCircle2 />
          ) : notice.tone === "error" ? (
            <CircleAlert />
          ) : (
            <Info />
          )}
          <AlertDescription className="text-foreground">{notice.message}</AlertDescription>
        </Alert>
      )}

      {collections?.length === 0 ? (
        <EmptyState
          icon={<FolderOpen />}
          title="No collections yet"
          description="Create collections to organize your articles"
          action={
            <Button onClick={() => handleOpenModal()}>
              <Plus className="h-4 w-4" />
              Create Collection
            </Button>
          }
        />
      ) : (
        <DataTableShell>
          <table>
            <thead>
              <tr>
                <th>Collection</th>
                <th>Parent</th>
                <th>Children</th>
                <th>Articles</th>
                <th className="w-[120px]" />
              </tr>
            </thead>
            <tbody>
              {flattenedCollections.map((row) => (
                <tr key={row.collection._id}>
                  <td>
                    <div
                      className="flex items-start gap-3"
                      style={{ paddingLeft: `${row.depth * 20}px` }}
                    >
                      {row.depth > 0 && (
                        <CornerDownRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2 text-base">
                        {row.collection.icon || "📁"}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{row.collection.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{row.path}</p>
                        {row.collection.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                            {row.collection.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="text-muted-foreground">{row.parentName}</td>
                  <td className="text-muted-foreground">{row.childCount}</td>
                  <td className="text-muted-foreground">{row.collection.articleCount}</td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenModal(row.collection)}
                        aria-label={`Edit ${row.collection.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(row.collection)}
                        className="text-destructive hover:text-destructive"
                        aria-label={`Delete ${row.collection.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) handleCloseModal();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Collection" : "New Collection"}</DialogTitle>
            <DialogDescription>
              Name the collection and choose where it sits in the help center.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground" htmlFor="collection-name">
                Name
              </label>
              <Input
                id="collection-name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Collection name"
                required
              />
            </div>
            <div>
              <label
                className="mb-1 block text-sm font-medium text-foreground"
                htmlFor="collection-description"
              >
                Description
              </label>
              <Textarea
                id="collection-description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Optional description"
                className="border-border bg-surface text-foreground"
                rows={3}
              />
            </div>
            <div>
              <label
                className="mb-1 block text-sm font-medium text-foreground"
                htmlFor="collection-parent"
              >
                Parent Collection
              </label>
              <select
                id="collection-parent"
                value={formData.parentId}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    parentId: e.target.value as Id<"collections"> | "",
                  })
                }
                className={selectClassName}
              >
                <option value="">Root</option>
                {availableParentRows.map((row) => (
                  <option key={row.collection._id} value={row.collection._id}>
                    {row.path}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                Choose Root for a top-level collection.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground" htmlFor="collection-icon">
                Icon (emoji)
              </label>
              <Input
                id="collection-icon"
                value={formData.icon}
                onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                placeholder="📁"
                maxLength={2}
              />
            </div>
            {editingId && (
              <fieldset className="space-y-3" data-testid="collection-translations">
                <legend className="mb-1 block text-sm font-medium text-foreground">
                  Translations
                </legend>
                <p className="text-xs text-muted-foreground">
                  Shown to visitors reading the help center in that language. Leave empty to use
                  the name above.
                </p>
                {COLLECTION_LANGUAGES.filter(
                  ({ value }) => value !== (workspace?.helpCenterDefaultLanguage ?? "en")
                ).map(({ value, label }) => (
                  <div key={value} className="grid gap-2 sm:grid-cols-2">
                    <Input
                      aria-label={`Name in ${label}`}
                      value={translationFields[value]?.name ?? ""}
                      onChange={(e) =>
                        setTranslationFields((current) => ({
                          ...current,
                          [value]: {
                            name: e.target.value,
                            description: current[value]?.description ?? "",
                          },
                        }))
                      }
                      placeholder={`Name in ${label}`}
                    />
                    <Input
                      aria-label={`Description in ${label}`}
                      value={translationFields[value]?.description ?? ""}
                      onChange={(e) =>
                        setTranslationFields((current) => ({
                          ...current,
                          [value]: {
                            name: current[value]?.name ?? "",
                            description: e.target.value,
                          },
                        }))
                      }
                      placeholder={`Description in ${label}`}
                    />
                  </div>
                ))}
              </fieldset>
            )}
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={handleCloseModal}>
                Cancel
              </Button>
              <Button type="submit">{editingId ? "Save Changes" : "Create Collection"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
