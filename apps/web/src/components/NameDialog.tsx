"use client";

import { useState, type FormEvent } from "react";
import { Button, Input } from "@answel/ui";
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
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div
        className="bg-background rounded-lg p-6 w-full max-w-md"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="name-dialog"
      >
        <h2 className="text-xl font-bold mb-4">{title}</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="name-dialog-input" className="block text-sm font-medium text-gray-700 mb-1">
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
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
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
          </div>
        </form>
      </div>
    </div>
  );
}
