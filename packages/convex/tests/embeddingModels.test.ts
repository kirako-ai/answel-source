import { describe, expect, it } from "vitest";

import {
  CONTENT_EMBEDDING_INDEX_DIMENSIONS,
  DEFAULT_CONTENT_EMBEDDING_MODEL,
  getContentEmbeddingModelCompatibilityMessage,
  isContentEmbeddingModelSupportedByCurrentIndex,
  LEGACY_CONTENT_EMBEDDING_MODEL,
  resolveContentEmbeddingModel,
} from "../convex/lib/embeddingModels";

describe("content embedding model compatibility", () => {
  it("keeps the fixed index-compatible model unchanged", () => {
    expect(resolveContentEmbeddingModel(DEFAULT_CONTENT_EMBEDDING_MODEL)).toBe(
      DEFAULT_CONTENT_EMBEDDING_MODEL
    );
    expect(resolveContentEmbeddingModel(undefined)).toBe(DEFAULT_CONTENT_EMBEDDING_MODEL);
    expect(isContentEmbeddingModelSupportedByCurrentIndex(DEFAULT_CONTENT_EMBEDDING_MODEL)).toBe(true);
    expect(isContentEmbeddingModelSupportedByCurrentIndex(undefined)).toBe(true);
  });

  it("ignores legacy text-embedding-ada-002 and forces text-embedding-3-small (#310)", () => {
    expect(resolveContentEmbeddingModel(LEGACY_CONTENT_EMBEDDING_MODEL)).toBe(
      DEFAULT_CONTENT_EMBEDDING_MODEL
    );
    expect(resolveContentEmbeddingModel("TEXT-EMBEDDING-ADA-002")).toBe(
      DEFAULT_CONTENT_EMBEDDING_MODEL
    );
    expect(isContentEmbeddingModelSupportedByCurrentIndex(LEGACY_CONTENT_EMBEDDING_MODEL)).toBe(false);
    expect(getContentEmbeddingModelCompatibilityMessage(LEGACY_CONTENT_EMBEDDING_MODEL)).toContain(
      DEFAULT_CONTENT_EMBEDDING_MODEL
    );
  });

  it("falls back from incompatible large embeddings to the fixed default model", () => {
    expect(resolveContentEmbeddingModel("text-embedding-3-large")).toBe(
      DEFAULT_CONTENT_EMBEDDING_MODEL
    );
    expect(isContentEmbeddingModelSupportedByCurrentIndex("text-embedding-3-large")).toBe(false);
    expect(getContentEmbeddingModelCompatibilityMessage("text-embedding-3-large")).toContain(
      String(CONTENT_EMBEDDING_INDEX_DIMENSIONS)
    );
  });

  it("normalizes arbitrary embedding model inputs to text-embedding-3-small", () => {
    expect(resolveContentEmbeddingModel("  Text-Embedding-3-Small  ")).toBe(
      DEFAULT_CONTENT_EMBEDDING_MODEL
    );
    expect(resolveContentEmbeddingModel("custom-model")).toBe(DEFAULT_CONTENT_EMBEDDING_MODEL);
  });
});
