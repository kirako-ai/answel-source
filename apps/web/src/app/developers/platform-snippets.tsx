"use client";

import { useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";
import { Badge, Button, Snippet, cn, toast, useCopyToClipboard } from "@answel/ui";

const WIDGET_SRC = "https://cdn.answel.com/widget.js";
const IOS_PACKAGE_URL = "https://github.com/kirako-ai/answel-ios";
const ANDROID_DEPENDENCY = 'implementation("com.answel:answel-android:0.1.0")';
const DOCS_URL = "https://docs.answel.com/docs";

export interface PlatformInstallSnippetsProps {
  workspaceId: string;
  convexUrl: string;
  /** Included on the web snippets only while token verification is on. */
  onboardingVerificationToken?: string | null;
}

interface SnippetContext {
  workspaceId: string;
  convexUrl: string;
  token: string | null;
}

interface CodeBlock {
  /** File or step the block belongs to, shown above the code. */
  label?: string;
  code: string;
  /** Shell command: shown with a `$` prompt. */
  command?: boolean;
}

type PlatformKind = "web" | "mobile" | "no-code";

interface Platform {
  id: string;
  name: string;
  caption: string;
  kind: PlatformKind;
  logo: { src: string; lightSrc?: string; extraSrc?: string; extraLightSrc?: string };
  intro: string;
  blocks: (ctx: SnippetContext) => CodeBlock[];
}

// ---- Snippet builders -------------------------------------------------------------------------

function scriptTag({ workspaceId, convexUrl, token }: SnippetContext, indent = ""): string {
  const lines = [
    `<script`,
    `  src="${WIDGET_SRC}"`,
    `  data-answel-convex-url="${convexUrl}"`,
    `  data-answel-workspace-id="${workspaceId}"`,
    `  data-answel-track-page-views="true"`,
    ...(token ? [`  data-answel-onboarding-verification-token="${token}"`] : []),
    `></script>`,
  ];
  return lines.map((line) => indent + line).join("\n");
}

function inlineScriptTag(ctx: SnippetContext, indent: string): string {
  return scriptTag(ctx, indent).replace(`${indent}<script`, `${indent}<script is:inline`);
}

function nextScriptAttributes({ workspaceId, convexUrl, token }: SnippetContext, indent: string): string {
  const lines = [
    `data-answel-convex-url="${convexUrl}"`,
    `data-answel-workspace-id="${workspaceId}"`,
    `data-answel-track-page-views="true"`,
    ...(token ? [`data-answel-onboarding-verification-token="${token}"`] : []),
  ];
  return lines.map((line) => indent + line).join("\n");
}

function bootstrapSnippet({ workspaceId, convexUrl, token }: SnippetContext): string {
  return `window.answelSettings = {
  convexUrl: "${convexUrl}",
  workspaceId: "${workspaceId}",
  trackPageViews: true,${token ? `\n  onboardingVerificationToken: "${token}",` : ""}
};

const script = document.createElement("script");
script.src = "${WIDGET_SRC}";
script.async = true;
document.head.appendChild(script);`;
}

function reactNativeInit({ workspaceId, convexUrl }: SnippetContext): string {
  return `import { AnswelSDK } from "@answel/react-native-sdk";

await AnswelSDK.initialize({
  workspaceId: "${workspaceId}",
  convexUrl: "${convexUrl}",
});`;
}

const IDENTIFY_SNIPPET = `// After your user signs in
window.AnswelWidget?.identify({
  email: "user@example.com",
  name: "Alex Johnson",
  userId: "user_123",
});

// Track a product event
window.AnswelWidget?.trackEvent("feature_used", { featureName: "export" });`;

// ---- Platforms ---------------------------------------------------------------------------------

const PLATFORMS: readonly Platform[] = [
  {
    id: "nextjs",
    name: "Next.js",
    caption: "App Router",
    kind: "web",
    logo: { src: "/logos/frameworks/nextjs-on-dark.svg", lightSrc: "/logos/frameworks/nextjs-on-light.svg" },
    intro:
      "Load the widget once from the root layout with next/script. On the Pages Router, put the same <Script> in pages/_app.tsx.",
    blocks: (ctx) => [
      {
        label: "app/answel-widget.tsx",
        code: `import Script from "next/script";

export function AnswelWidget() {
  return (
    <Script
      id="answel-widget"
      src="${WIDGET_SRC}"
      strategy="afterInteractive"
${nextScriptAttributes(ctx, "      ")}
    />
  );
}`,
      },
      {
        label: "app/layout.tsx",
        code: `import { AnswelWidget } from "./answel-widget";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <AnswelWidget />
      </body>
    </html>
  );
}`,
      },
    ],
  },
  {
    id: "react",
    name: "React",
    caption: "Vite / SPA",
    kind: "web",
    logo: { src: "/logos/frameworks/react-on-dark.svg", lightSrc: "/logos/frameworks/react-on-light.svg" },
    intro: "Load the widget once when the app boots, before rendering.",
    blocks: (ctx) => [{ label: "src/main.tsx", code: bootstrapSnippet(ctx) }],
  },
  {
    id: "vue",
    name: "Vue",
    caption: "Vite / SPA",
    kind: "web",
    logo: { src: "/logos/frameworks/vue.svg" },
    intro: "Load the widget once in your entry file, next to createApp().",
    blocks: (ctx) => [{ label: "src/main.ts", code: bootstrapSnippet(ctx) }],
  },
  {
    id: "nuxt",
    name: "Nuxt",
    caption: "Nuxt 3 / 4",
    kind: "web",
    logo: { src: "/logos/frameworks/nuxt.svg" },
    intro: "Add the script to the app head. Nuxt injects it on every page.",
    blocks: ({ workspaceId, convexUrl, token }) => [
      {
        label: "nuxt.config.ts",
        code: `export default defineNuxtConfig({
  app: {
    head: {
      script: [
        {
          src: "${WIDGET_SRC}",
          async: true,
          "data-answel-convex-url": "${convexUrl}",
          "data-answel-workspace-id": "${workspaceId}",
          "data-answel-track-page-views": "true",${
            token ? `\n          "data-answel-onboarding-verification-token": "${token}",` : ""
          }
        },
      ],
    },
  },
});`,
      },
    ],
  },
  {
    id: "astro",
    name: "Astro",
    caption: "Layouts",
    kind: "web",
    logo: { src: "/logos/frameworks/astro-on-dark.svg", lightSrc: "/logos/frameworks/astro-on-light.svg" },
    intro: "Add the tag to your base layout. is:inline keeps Astro from bundling it.",
    blocks: (ctx) => [
      {
        label: "src/layouts/Layout.astro",
        code: `<body>
  <slot />
${inlineScriptTag(ctx, "  ")}
</body>`,
      },
    ],
  },
  {
    id: "sveltekit",
    name: "SvelteKit",
    caption: "app.html",
    kind: "web",
    logo: { src: "/logos/frameworks/svelte.svg" },
    intro: "Add the tag to src/app.html, after the body placeholder.",
    blocks: (ctx) => [
      {
        label: "src/app.html",
        code: `<body data-sveltekit-preload-data="hover">
  <div style="display: contents">%sveltekit.body%</div>
${scriptTag(ctx, "  ")}
</body>`,
      },
    ],
  },
  {
    id: "html",
    name: "HTML",
    caption: "Script tag",
    kind: "web",
    logo: { src: "/logos/frameworks/html5.svg" },
    intro: "Paste this before the closing </body> tag of every page.",
    blocks: (ctx) => [{ code: scriptTag(ctx) }],
  },
  {
    id: "react-native",
    name: "React Native",
    caption: "SDK",
    kind: "mobile",
    logo: { src: "/logos/frameworks/react-on-dark.svg", lightSrc: "/logos/frameworks/react-on-light.svg" },
    intro: "Install the package, then initialize the SDK once when the app starts.",
    blocks: (ctx) => [
      { code: "pnpm add @answel/react-native-sdk", command: true },
      { label: "App.tsx", code: reactNativeInit(ctx) },
    ],
  },
  {
    id: "expo",
    name: "Expo",
    caption: "SDK",
    kind: "mobile",
    logo: { src: "/logos/frameworks/expo-on-dark.svg", lightSrc: "/logos/frameworks/expo-on-light.svg" },
    intro: "Install with expo install so native versions match your SDK, then initialize at startup.",
    blocks: (ctx) => [
      {
        code: "npx expo install @answel/react-native-sdk @react-native-async-storage/async-storage expo-secure-store react-native-safe-area-context react-native-svg",
        command: true,
      },
      { label: "app/_layout.tsx", code: reactNativeInit(ctx) },
    ],
  },
  {
    id: "ios",
    name: "iOS",
    caption: "Swift",
    kind: "mobile",
    logo: { src: "/logos/frameworks/swift.svg" },
    intro: `Add the AnswelSDK package from ${IOS_PACKAGE_URL} in Xcode, then initialize at launch.`,
    blocks: ({ workspaceId, convexUrl }) => [
      {
        label: "MyApp.swift",
        code: `import SwiftUI
import AnswelSDK

@main
struct MyApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .task {
                    try? await Answel.initialize(
                        workspaceId: "${workspaceId}",
                        convexUrl: "${convexUrl}"
                    )
                }
        }
    }
}`,
      },
    ],
  },
  {
    id: "android",
    name: "Android",
    caption: "Kotlin",
    kind: "mobile",
    logo: { src: "/logos/frameworks/kotlin.svg", extraSrc: "/logos/frameworks/android.svg" },
    intro: "Add the dependency from Maven Central, then initialize in your Application class.",
    blocks: ({ workspaceId, convexUrl }) => [
      { label: "build.gradle.kts", code: ANDROID_DEPENDENCY },
      {
        label: "MyApp.kt",
        code: `import android.app.Application
import com.answel.sdk.Answel
import com.answel.sdk.AnswelConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class MyApp : Application() {
    override fun onCreate() {
        super.onCreate()
        CoroutineScope(SupervisorJob() + Dispatchers.Main).launch {
            Answel.initialize(
                context = this@MyApp,
                config = AnswelConfig(
                    workspaceId = "${workspaceId}",
                    convexUrl = "${convexUrl}"
                )
            )
        }
    }
}`,
      },
    ],
  },
  {
    id: "no-code",
    name: "Framer / Webflow",
    caption: "Custom code",
    kind: "no-code",
    logo: {
      src: "/logos/frameworks/framer-on-dark.svg",
      lightSrc: "/logos/frameworks/framer-on-light.svg",
      extraSrc: "/logos/frameworks/webflow.svg",
    },
    intro:
      "Framer: Site settings → General → Custom code → End of <body>. Webflow: Site settings → Custom code → Footer code. Paste, then publish the site.",
    blocks: (ctx) => [{ code: scriptTag(ctx) }],
  },
];

// ---- AI install prompt -------------------------------------------------------------------------

function aiInstallPrompt({ workspaceId, convexUrl, token }: SnippetContext): string {
  const tokenLine = token ? `\n   data-answel-onboarding-verification-token="${token}"` : "";
  return `Install the answel chat widget (or mobile SDK) in this project.

1. Detect the framework: Next.js, React, Vue, Nuxt, Astro, SvelteKit, plain HTML, React Native / Expo, iOS (Swift) or Android (Kotlin).
2. Web: load ${WIDGET_SRC} exactly once on every page, with these attributes:
   data-answel-convex-url="${convexUrl}"
   data-answel-workspace-id="${workspaceId}"
   data-answel-track-page-views="true"${tokenLine}
   Use the idiomatic place: next/script with strategy="afterInteractive" in the root layout (Next.js), app.head.script in nuxt.config.ts (Nuxt), <script is:inline> in the base layout (Astro), src/app.html (SvelteKit), or window.answelSettings plus a script tag in the entry file (React / Vue SPA).
3. React Native / Expo: install @answel/react-native-sdk and call AnswelSDK.initialize({ workspaceId: "${workspaceId}", convexUrl: "${convexUrl}" }) once at startup.
   iOS: add the Swift package ${IOS_PACKAGE_URL} and call Answel.initialize(workspaceId:convexUrl:) at launch.
   Android: add ${ANDROID_DEPENDENCY} and call Answel.initialize in the Application class.
4. If the app has signed-in users, call window.AnswelWidget?.identify({ email, name, userId }) after login (web).
5. Change nothing else. Show me the diff and how to check that the widget appears.

Docs: ${DOCS_URL}`;
}

// ---- UI ----------------------------------------------------------------------------------------

function ThemedLogo({
  src,
  lightSrc,
  className,
}: {
  src: string;
  lightSrc?: string;
  className: string;
}): React.JSX.Element {
  if (!lightSrc) {
    return <img src={src} alt="" aria-hidden="true" className={className} />;
  }
  return (
    <>
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className={cn(className, "[html[data-theme=light]_&]:hidden")}
      />
      <img
        src={lightSrc}
        alt=""
        aria-hidden="true"
        className={cn("hidden", className, "[html[data-theme=light]_&]:block")}
      />
    </>
  );
}

function LogoTile({ logo }: { logo: Platform["logo"] }): React.JSX.Element {
  return (
    <span className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 px-2 shadow-[inset_0_1px_0_var(--card-highlight)]">
      <ThemedLogo src={logo.src} lightSrc={logo.lightSrc} className="h-5 w-5 object-contain" />
      {logo.extraSrc ? (
        <ThemedLogo
          src={logo.extraSrc}
          lightSrc={logo.extraLightSrc}
          className="h-5 w-5 object-contain"
        />
      ) : null}
    </span>
  );
}

const AGENT_LOGOS = [
  { name: "Claude Code", src: "/logos/claude.svg" },
  { name: "Cursor", src: "/logos/cursor-on-dark.svg", lightSrc: "/logos/cursor-on-light.svg" },
  { name: "Codex CLI", src: "/logos/openai-on-dark.svg", lightSrc: "/logos/openai-on-light.svg" },
] as const;

const KIND_LABEL: Record<PlatformKind, string> = {
  web: "WEB",
  mobile: "SDK",
  "no-code": "NO-CODE",
};

/** Install hero (AI coding agent prompt), platform picker and copyable snippets. */
export function PlatformInstallSnippets({
  workspaceId,
  convexUrl,
  onboardingVerificationToken = null,
}: PlatformInstallSnippetsProps): React.JSX.Element {
  const [platformId, setPlatformId] = useState<string>(PLATFORMS[0].id);
  const { copied, copy } = useCopyToClipboard();
  const ctx: SnippetContext = {
    workspaceId,
    convexUrl,
    token: onboardingVerificationToken ?? null,
  };
  const platform = PLATFORMS.find((item) => item.id === platformId) ?? PLATFORMS[0];
  const blocks = platform.blocks(ctx);

  const handleCopyPrompt = async () => {
    if (await copy(aiInstallPrompt(ctx))) {
      toast.success("Install prompt copied", "Paste it into Claude Code, Cursor or Codex CLI.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="terminal-card relative overflow-hidden rounded-2xl border border-primary/30 p-5 shadow-[0_0_32px_-14px_rgb(var(--primary)/0.55)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-xl space-y-2">
            <p className="label-mono inline-flex items-center gap-2 text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Fastest path
            </p>
            <h3 className="text-base font-semibold text-foreground">
              Install with your AI coding agent
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              One prompt with this workspace&apos;s id and backend URL already filled in. Your agent
              detects the framework and adds the widget or SDK in the right place.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {AGENT_LOGOS.map((agent) => (
                <span
                  key={agent.name}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-surface/70 px-3 py-1 text-xs font-medium text-foreground"
                >
                  <ThemedLogo
                    src={agent.src}
                    lightSrc={"lightSrc" in agent ? agent.lightSrc : undefined}
                    className="h-3.5 w-3.5 object-contain"
                  />
                  {agent.name}
                </span>
              ))}
            </div>
          </div>
          <Button onClick={() => void handleCopyPrompt()} data-testid="copy-ai-install-prompt">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy AI Install Prompt"}
          </Button>
        </div>
      </div>

      <div className="space-y-2.5">
        <p className="label-mono text-muted-foreground">Or pick your framework</p>
        <div
          role="radiogroup"
          aria-label="Platform"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
        >
          {PLATFORMS.map((item) => {
            const active = item.id === platform.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setPlatformId(item.id)}
                data-testid={`install-platform-${item.id}`}
                className={cn(
                  "terminal-card terminal-card-interactive flex items-center gap-3 rounded-xl p-3 text-left transition-shadow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  active &&
                    "border-primary/70 ring-1 ring-primary/60 shadow-[0_0_24px_-8px_rgb(var(--primary)/0.6)]"
                )}
              >
                <LogoTile logo={item.logo} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {item.name}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {item.caption}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        className="terminal-card space-y-4 rounded-2xl border border-border p-4"
        data-testid="install-platform-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <LogoTile logo={platform.logo} />
            <span className="text-sm font-medium text-foreground">
              {platform.name}{" "}
              <span className="text-muted-foreground">· {platform.caption}</span>
            </span>
          </div>
          <Badge variant="outline">{KIND_LABEL[platform.kind]}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">{platform.intro}</p>
        {blocks.map((block) => (
          <div key={`${platform.id}-${block.label ?? block.code}`} className="space-y-1.5">
            {block.label ? (
              <p className="font-mono text-[11px] text-muted-foreground">{block.label}</p>
            ) : null}
            <Snippet
              prompt={block.command === true}
              text={block.code}
              onCopy={() => toast.success("Copied to clipboard")}
            />
          </div>
        ))}
        {platform.kind !== "mobile" ? (
          <details className="group space-y-2">
            <summary className="cursor-pointer text-sm text-primary hover:underline">
              Identify signed-in users
            </summary>
            <div className="pt-2">
              <Snippet
                prompt={false}
                text={IDENTIFY_SNIPPET}
                onCopy={() => toast.success("Copied to clipboard")}
              />
            </div>
          </details>
        ) : null}
      </div>
    </div>
  );
}
