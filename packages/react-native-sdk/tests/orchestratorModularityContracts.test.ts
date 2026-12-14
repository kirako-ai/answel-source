import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { answelSDKState, resetAnswelSDKState } from "../src/answelSdk/state";

describe("orchestrator modularity contracts", () => {
  it("resets shared orchestrator state deterministically", () => {
    answelSDKState.isSDKInitialized = true;
    answelSDKState.sessionStartTracked = true;
    answelSDKState.heartbeatInterval = {} as ReturnType<typeof setInterval>;
    answelSDKState.refreshTimer = {} as ReturnType<typeof setTimeout>;
    answelSDKState.appStateSubscription = { remove: () => undefined };
    answelSDKState.surveyTriggerListeners.add(() => undefined);

    resetAnswelSDKState();

    expect(answelSDKState.isSDKInitialized).toBe(false);
    expect(answelSDKState.sessionStartTracked).toBe(false);
    expect(answelSDKState.heartbeatInterval).toBeNull();
    expect(answelSDKState.refreshTimer).toBeNull();
    expect(answelSDKState.appStateSubscription).toBeNull();
    expect(answelSDKState.surveyTriggerListeners.size).toBe(0);
  });

  it("keeps AnswelSDK facade free of monolith-owned helpers and globals", () => {
    const answelSource = readFileSync(new URL("../src/AnswelSDK.ts", import.meta.url), "utf8");

    expect(answelSource).toContain('from "./answelSdk/sessionService"');
    expect(answelSource).toContain('from "./answelSdk/storageService"');
    expect(answelSource).toContain('from "./answelSdk/lifecycleService"');
    expect(answelSource).toContain('from "./answelSdk/pushService"');

    const legacyMonolithTokens = [
      "let isSDKInitialized",
      "let heartbeatInterval",
      "let refreshTimer",
      "let appStateSubscription",
      "let sessionStartTracked",
      "function getOrCreateSessionId(",
      "function persistSessionToken(",
      "function scheduleRefresh(",
      "function startHeartbeat(",
      "function setupAppStateListener(",
    ];

    for (const token of legacyMonolithTokens) {
      expect(answelSource).not.toContain(token);
    }
  });

  it("defines explicit internal service contracts", () => {
    const contractsSource = readFileSync(new URL("../src/answelSdk/contracts.ts", import.meta.url), "utf8");
    const lifecycleSource = readFileSync(
      new URL("../src/answelSdk/lifecycleService.ts", import.meta.url),
      "utf8"
    );
    const pushSource = readFileSync(new URL("../src/answelSdk/pushService.ts", import.meta.url), "utf8");
    const sessionSource = readFileSync(
      new URL("../src/answelSdk/sessionService.ts", import.meta.url),
      "utf8"
    );
    const storageSource = readFileSync(
      new URL("../src/answelSdk/storageService.ts", import.meta.url),
      "utf8"
    );

    expect(contractsSource).toContain("export interface SessionServiceContract");
    expect(contractsSource).toContain("export interface StorageServiceContract");
    expect(contractsSource).toContain("export interface PushServiceContract");
    expect(contractsSource).toContain("export interface LifecycleServiceContract");

    expect(sessionSource).toContain("export const sessionService: SessionServiceContract");
    expect(storageSource).toContain("export const storageService: StorageServiceContract");
    expect(pushSource).toContain("export const pushService: PushServiceContract");
    expect(lifecycleSource).toContain("export const lifecycleService: LifecycleServiceContract");
  });
});
