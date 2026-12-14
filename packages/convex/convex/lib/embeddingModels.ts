export const CONTENT_EMBEDDING_INDEX_DIMENSIONS = 1536;
export const DEFAULT_CONTENT_EMBEDDING_MODEL = "text-embedding-3-small";
export const LARGE_CONTENT_EMBEDDING_MODEL = "text-embedding-3-large";
export const LEGACY_CONTENT_EMBEDDING_MODEL = "text-embedding-ada-002";

function normalizeModelName(model: string | undefined): string {
  return model?.trim().toLowerCase() ?? "";
}

export function getDefaultContentEmbeddingModel(): string {
  return DEFAULT_CONTENT_EMBEDDING_MODEL;
}

export function getContentEmbeddingIndexDimensions(): number {
  return CONTENT_EMBEDDING_INDEX_DIMENSIONS;
}

export function isContentEmbeddingModelSupportedByCurrentIndex(model: string | undefined): boolean {
  const normalized = normalizeModelName(model);
  return normalized === "" || normalized === DEFAULT_CONTENT_EMBEDDING_MODEL;
}

/** True when a stored setting still names a non-default model (such as text-embedding-ada-002). */
export function hasLegacyContentEmbeddingSetting(model: string | undefined): boolean {
  const normalized = normalizeModelName(model);
  return normalized !== "" && normalized !== DEFAULT_CONTENT_EMBEDDING_MODEL;
}

export function resolveContentEmbeddingModel(_model: string | undefined): string {
  // Fixed model (#305, #310): legacy settings such as text-embedding-ada-002 are ignored.
  return DEFAULT_CONTENT_EMBEDDING_MODEL;
}

export function getContentEmbeddingModelCompatibilityMessage(model: string | undefined): string | null {
  const normalized = normalizeModelName(model);
  if (normalized === LARGE_CONTENT_EMBEDDING_MODEL) {
    return `The current content embedding index expects ${CONTENT_EMBEDDING_INDEX_DIMENSIONS}-dimension vectors, so ${LARGE_CONTENT_EMBEDDING_MODEL} is not compatible yet. Falling back to ${DEFAULT_CONTENT_EMBEDDING_MODEL}.`;
  }
  if (normalized === LEGACY_CONTENT_EMBEDDING_MODEL) {
    return `${LEGACY_CONTENT_EMBEDDING_MODEL} is retired; using ${DEFAULT_CONTENT_EMBEDDING_MODEL} (${CONTENT_EMBEDDING_INDEX_DIMENSIONS} dimensions).`;
  }

  return null;
}
