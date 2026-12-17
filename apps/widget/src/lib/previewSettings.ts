import { useSyncExternalStore } from "react";
import type { PublicMessengerSettings } from "@answel/types";

/**
 * Settings preview of the admin app (#517): the Messenger settings page runs the widget in an
 * iframe and shows the settings being edited, not saved yet. In a preview the widget starts open,
 * shows these settings over the saved ones and never starts a visitor session. Null outside a
 * preview.
 */
export type PreviewSettings = Partial<PublicMessengerSettings>;

let previewSettings: PreviewSettings | null = null;
const listeners = new Set<() => void>();

export function setPreviewSettings(next: PreviewSettings | null): void {
  previewSettings = next ? { ...next } : null;
  for (const listener of listeners) {
    listener();
  }
}

export function getPreviewSettings(): PreviewSettings | null {
  return previewSettings;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePreviewSettings(): PreviewSettings | null {
  return useSyncExternalStore(subscribe, getPreviewSettings, getPreviewSettings);
}
