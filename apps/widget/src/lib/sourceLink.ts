/**
 * Link to the source code of this widget build, in the public mirror of the deployed code
 * (AGPL-3.0, section 13). Each published commit is tagged `src-<first 12 characters>`.
 */
export const SOURCE_REPOSITORY_URL = "https://github.com/kirako-ai/answel-source";

export function sourceCodeUrl(commit: string | undefined): string {
  const sha = commit?.trim();
  return sha ? `${SOURCE_REPOSITORY_URL}/tree/src-${sha.slice(0, 12)}` : SOURCE_REPOSITORY_URL;
}
