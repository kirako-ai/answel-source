"use client";

import { useState } from "react";
import { appConfirm } from "@/lib/appConfirm";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import {
  Badge,
  Button,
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
  toast,
} from "@answel/ui";
import { Plus, Pencil, Trash2, MessageSquare, Search } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { useSnippetsPageConvex } from "./hooks/useSnippetsPageConvex";
import { getErrorMessage } from "@answel/web-shared";

interface SnippetFormData {
  name: string;
  content: string;
  shortcut: string;
}

function SnippetsContent() {
  const { activeWorkspace } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<Id<"snippets"> | null>(null);
  const [formData, setFormData] = useState<SnippetFormData>({
    name: "",
    content: "",
    shortcut: "",
  });
  const { createSnippet, deleteSnippet, snippets, updateSnippet } =
    useSnippetsPageConvex(activeWorkspace?._id);

  const handleOpenModal = (snippet?: NonNullable<typeof snippets>[number]) => {
    if (snippet) {
      setEditingId(snippet._id);
      setFormData({
        name: snippet.name,
        content: snippet.content,
        shortcut: snippet.shortcut || "",
      });
    } else {
      setEditingId(null);
      setFormData({ name: "", content: "", shortcut: "" });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingId(null);
    setFormData({ name: "", content: "", shortcut: "" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?._id) return;

    try {
      if (editingId) {
        await updateSnippet({
          id: editingId,
          name: formData.name,
          content: formData.content,
          shortcut: formData.shortcut || undefined,
        });
      } else {
        await createSnippet({
          workspaceId: activeWorkspace._id,
          name: formData.name,
          content: formData.content,
          shortcut: formData.shortcut || undefined,
        });
      }
      handleCloseModal();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save snippet"));
    }
  };

  const handleDelete = async (id: Id<"snippets">) => {
    if (await appConfirm("Are you sure you want to delete this snippet?")) {
      await deleteSnippet({ id });
    }
  };

  const filteredSnippets = snippets?.filter(
    (snippet) =>
      snippet.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      snippet.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (snippet.shortcut && snippet.shortcut.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="space-y-6 p-6 sm:p-8">
      <PageHeader
        eyebrow="INBOX"
        title="Snippets"
        description="Saved replies for quick responses"
        actions={
          <Button onClick={() => handleOpenModal()}>
            <Plus className="h-4 w-4" />
            New Snippet
          </Button>
        }
      />

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search snippets..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10"
        />
      </div>

      {filteredSnippets?.length === 0 ? (
        <EmptyState
          icon={<MessageSquare />}
          title="No snippets yet"
          description="Create snippets to speed up your responses"
          action={
            <Button onClick={() => handleOpenModal()}>
              <Plus className="h-4 w-4" />
              Create Snippet
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredSnippets?.map((snippet) => (
            <div key={snippet._id} className="terminal-card rounded-2xl border border-border p-4">
              <div className="mb-2 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-medium text-foreground">{snippet.name}</h3>
                  {snippet.shortcut && (
                    <Badge variant="secondary" className="mt-1 font-mono">
                      /{snippet.shortcut}
                    </Badge>
                  )}
                </div>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOpenModal(snippet)}
                    aria-label={`Edit ${snippet.name}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(snippet._id)}
                    className="text-destructive hover:text-destructive"
                    aria-label={`Delete ${snippet.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="line-clamp-3 text-sm text-muted-foreground">{snippet.content}</p>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={isModalOpen}
        onOpenChange={(open) => {
          if (!open) handleCloseModal();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Snippet" : "New Snippet"}</DialogTitle>
            <DialogDescription>Saved replies you can insert from the composer.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-foreground" htmlFor="snippet-name">
                Name
              </label>
              <Input
                id="snippet-name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., Greeting"
                required
              />
            </div>
            <div>
              <label
                className="mb-1 block text-sm font-medium text-foreground"
                htmlFor="snippet-shortcut"
              >
                Shortcut (optional)
              </label>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">/</span>
                <Input
                  id="snippet-shortcut"
                  value={formData.shortcut}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      shortcut: e.target.value.replace(/[^a-z0-9-]/gi, "").toLowerCase(),
                    })
                  }
                  placeholder="greeting"
                  className="font-mono"
                />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Type /{formData.shortcut || "shortcut"} in the composer to insert this snippet
              </p>
            </div>
            <div>
              <label
                className="mb-1 block text-sm font-medium text-foreground"
                htmlFor="snippet-content"
              >
                Content
              </label>
              <Textarea
                id="snippet-content"
                value={formData.content}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                placeholder="Hi there! How can I help you today?"
                className="border-border bg-surface text-foreground"
                rows={5}
                required
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={handleCloseModal}>
                Cancel
              </Button>
              <Button type="submit">{editingId ? "Save Changes" : "Create Snippet"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SnippetsPage() {
  return (
    <AppLayout>
      <PermissionGate permission="snippets.manage" feature="snippets">
        <SnippetsContent />
      </PermissionGate>
    </AppLayout>
  );
}
