"use client";

import { useState, type FormEvent } from "react";
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "@answel/ui";
import { getErrorMessage } from "@answel/web-shared";

type NameDialogProps = {
  title: string;
  placeholder?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
};

/** Asks for a name before creating an item, so nothing is saved under a placeholder name. */
export function NameDialog({ title, placeholder, submitLabel, onSubmit, onClose }: NameDialogProps) {
  const [name, setName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedName = name.trim();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!trimmedName || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await onSubmit(trimmedName);
    } catch (submitError) {
      setError(getErrorMessage(submitError, "Failed to create"));
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-md" data-testid="name-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <div className="grid gap-1.5">
            <label htmlFor="name-dialog-input" className="text-sm font-medium text-foreground">
              Name
            </label>
            <Input
              id="name-dialog-input"
              data-testid="name-dialog-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={placeholder}
              maxLength={200}
              autoFocus
              required
            />
          </div>
          {error && (
            <Alert variant="destructive" className="py-2">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              data-testid="name-dialog-submit"
              disabled={!trimmedName || isSubmitting}
            >
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
