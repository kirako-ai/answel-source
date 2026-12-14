export function resolveHumanAgentName(
  senderName: string | undefined,
  fallbackName: string
): string {
  const normalized = senderName?.trim();
  return normalized && normalized.length > 0 ? normalized : fallbackName;
}

/** The "Talk to a person" button: while the AI agent is on, until the conversation is handed off (#304). */
export function canTalkToHuman(
  aiEnabled: boolean | undefined,
  aiWorkflowState: string | null | undefined
): boolean {
  return Boolean(aiEnabled) && aiWorkflowState !== "handoff";
}
