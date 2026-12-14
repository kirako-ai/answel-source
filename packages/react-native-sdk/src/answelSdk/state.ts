export interface AnswelSDKOrchestratorState {
  isSDKInitialized: boolean;
  heartbeatInterval: ReturnType<typeof setInterval> | null;
  refreshTimer: ReturnType<typeof setTimeout> | null;
  appStateSubscription: { remove: () => void } | null;
  sessionStartTracked: boolean;
  surveyTriggerListeners: Set<(eventName: string) => void>;
}

export const answelSDKState: AnswelSDKOrchestratorState = {
  isSDKInitialized: false,
  heartbeatInterval: null,
  refreshTimer: null,
  appStateSubscription: null,
  sessionStartTracked: false,
  surveyTriggerListeners: new Set<(eventName: string) => void>(),
};

export function resetAnswelSDKState(): void {
  answelSDKState.isSDKInitialized = false;
  answelSDKState.heartbeatInterval = null;
  answelSDKState.refreshTimer = null;
  answelSDKState.appStateSubscription = null;
  answelSDKState.sessionStartTracked = false;
  answelSDKState.surveyTriggerListeners.clear();
}
