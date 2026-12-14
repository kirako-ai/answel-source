"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BrandLogo, type BrandMark } from "@/components/site/home/brand-logo";
import { SiteLink } from "@/components/site/site-link";

/*
 * Install hub: 12 frameworks and SDKs, one tailored snippet each, plus a prompt for AI coding
 * agents. Snippets follow the quickstart and SDK pages in apps/site/content/docs.
 */
const fw = (name: string) => `/logos/frameworks/${name}`;
const themed = (name: string): BrandMark["src"] => ({
  onDark: fw(`${name}-on-dark.svg`),
  onLight: fw(`${name}-on-light.svg`),
});

const SCRIPT_TAG = `<script
  src="https://cdn.answel.com/widget.js"
  data-answel-convex-url="YOUR_BACKEND_URL"
  data-answel-workspace-id="YOUR_WORKSPACE_ID"
  data-answel-track-page-views="true"
></script>`;

const BUNDLED_LOADER = `window.answelSettings = {
  convexUrl: "YOUR_BACKEND_URL",
  workspaceId: "YOUR_WORKSPACE_ID",
  trackPageViews: true,
};

const script = document.createElement("script");
script.src = "https://cdn.answel.com/widget.js";
script.async = true;
document.head.appendChild(script);`;

interface Framework {
  id: string;
  name: string;
  mark: BrandMark;
  /** A second logo, for the two platforms sharing one card. */
  mark2?: BrandMark;
  file: string;
  lang: string;
  code: string;
  docs: string;
  docsLabel: string;
}

const frameworks: Framework[] = [
  {
    id: "nextjs",
    name: "Next.js",
    mark: { src: themed("nextjs"), size: 22 },
    file: "app/layout.tsx",
    lang: "tsx",
    code: `import Script from "next/script";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Script
          id="answel-widget-loader"
          src="https://cdn.answel.com/widget.js"
          strategy="afterInteractive"
          data-answel-convex-url={process.env.NEXT_PUBLIC_ANSWEL_BACKEND_URL}
          data-answel-workspace-id={process.env.NEXT_PUBLIC_ANSWEL_WORKSPACE_ID}
          data-answel-track-page-views="true"
        />
      </body>
    </html>
  );
}`,
    docs: "/docs/quickstart#in-a-bundled-app-react-vue-nextjs",
    docsLabel: "Quickstart",
  },
  {
    id: "react",
    name: "React",
    mark: { src: themed("react"), size: 26 },
    file: "src/main.tsx",
    lang: "ts",
    code: BUNDLED_LOADER,
    docs: "/docs/quickstart#in-a-bundled-app-react-vue-nextjs",
    docsLabel: "Quickstart",
  },
  {
    id: "vue",
    name: "Vue",
    mark: { src: fw("vue.svg"), size: 24 },
    file: "src/main.ts",
    lang: "ts",
    code: BUNDLED_LOADER,
    docs: "/docs/quickstart#in-a-bundled-app-react-vue-nextjs",
    docsLabel: "Quickstart",
  },
  {
    id: "nuxt",
    name: "Nuxt",
    mark: { src: fw("nuxt.svg"), size: 24 },
    file: "nuxt.config.ts",
    lang: "ts",
    code: `export default defineNuxtConfig({
  app: {
    head: {
      script: [
        {
          src: "https://cdn.answel.com/widget.js",
          async: true,
          "data-answel-convex-url": "YOUR_BACKEND_URL",
          "data-answel-workspace-id": "YOUR_WORKSPACE_ID",
          "data-answel-track-page-views": "true",
        },
      ],
    },
  },
});`,
    docs: "/docs/quickstart#add-the-script-tag",
    docsLabel: "Script attributes",
  },
  {
    id: "astro",
    name: "Astro",
    mark: { src: themed("astro"), size: 22 },
    file: "src/layouts/Layout.astro",
    lang: "astro",
    code: `<!-- before </body>. is:inline keeps the data attributes as written. -->
<script
  is:inline
  src="https://cdn.answel.com/widget.js"
  data-answel-convex-url="YOUR_BACKEND_URL"
  data-answel-workspace-id="YOUR_WORKSPACE_ID"
  data-answel-track-page-views="true"
></script>`,
    docs: "/docs/quickstart#add-the-script-tag",
    docsLabel: "Script attributes",
  },
  {
    id: "sveltekit",
    name: "SvelteKit",
    mark: { src: fw("svelte.svg"), size: 24 },
    file: "src/app.html",
    lang: "html",
    code: `<body data-sveltekit-preload-data="hover">
  <div style="display: contents">%sveltekit.body%</div>
  ${SCRIPT_TAG.replace(/\n/g, "\n  ")}
</body>`,
    docs: "/docs/quickstart#add-the-script-tag",
    docsLabel: "Script attributes",
  },
  {
    id: "html",
    name: "HTML",
    mark: { src: fw("html5.svg"), size: 22 },
    file: "index.html",
    lang: "html",
    code: `<!-- before the closing </body> tag of every page -->
${SCRIPT_TAG}`,
    docs: "/docs/quickstart#add-the-script-tag",
    docsLabel: "Quickstart",
  },
  {
    id: "react-native",
    name: "React Native",
    mark: { src: "/logos/react-native.svg", size: 28 },
    file: "App.tsx",
    lang: "tsx",
    code: `// npx expo install @answel/react-native-sdk react-native-svg react-native-safe-area-context \\
//   @react-native-async-storage/async-storage expo-secure-store
import { useRef } from "react";
import { Answel, type AnswelRef } from "@answel/react-native-sdk";

export default function App() {
  const answelRef = useRef<AnswelRef>(null);

  return (
    <Answel
      ref={answelRef}
      config={{ workspaceId: "YOUR_WORKSPACE_ID", convexUrl: "YOUR_BACKEND_URL" }}
    >
      <YourApp />
    </Answel>
  );
}`,
    docs: "/docs/sdks/react-native",
    docsLabel: "React Native SDK",
  },
  {
    id: "expo",
    name: "Expo",
    mark: { src: themed("expo"), size: 22 },
    file: "App.tsx",
    lang: "tsx",
    code: `// npx expo install @answel/react-native-sdk react-native-svg react-native-safe-area-context \\
//   @react-native-async-storage/async-storage expo-secure-store
// Push notifications: npx expo install expo-notifications expo-device
import { Answel } from "@answel/react-native-sdk";

export default function App() {
  return (
    <Answel config={{ workspaceId: "YOUR_WORKSPACE_ID", convexUrl: "YOUR_BACKEND_URL" }}>
      <YourApp />
    </Answel>
  );
}`,
    docs: "/docs/sdks/react-native",
    docsLabel: "React Native SDK",
  },
  {
    id: "ios",
    name: "iOS (Swift)",
    mark: { src: fw("swift.svg"), size: 24 },
    file: "MyApp.swift",
    lang: "swift",
    code: `// Xcode: File > Add Package Dependencies > https://github.com/kirako-ai/answel-ios
import SwiftUI
import AnswelSDK

@main
struct MyApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .task {
                    try? await Answel.initialize(
                        workspaceId: "YOUR_WORKSPACE_ID",
                        convexUrl: "YOUR_BACKEND_URL"
                    )
                }
        }
    }
}`,
    docs: "/docs/sdks/ios",
    docsLabel: "iOS SDK",
  },
  {
    id: "android",
    name: "Android (Kotlin)",
    mark: { src: fw("kotlin.svg"), size: 22 },
    file: "MyApp.kt",
    lang: "kotlin",
    code: `// app/build.gradle.kts: implementation("com.answel:answel-android:0.1.0")
class MyApp : Application() {
    override fun onCreate() {
        super.onCreate()
        CoroutineScope(SupervisorJob() + Dispatchers.Main).launch {
            try {
                Answel.initialize(
                    context = this@MyApp,
                    config = AnswelConfig(
                        workspaceId = "YOUR_WORKSPACE_ID",
                        convexUrl = "YOUR_BACKEND_URL"
                    )
                )
            } catch (e: Exception) { /* network down, unknown workspace */ }
        }
    }
}`,
    docs: "/docs/sdks/android",
    docsLabel: "Android SDK",
  },
  {
    id: "framer-webflow",
    name: "Framer / Webflow",
    mark: { src: themed("framer"), size: 20 },
    mark2: { src: fw("webflow.svg"), size: 22 },
    file: "Site settings > Custom code > End of body",
    lang: "html",
    code: `<!-- Webflow: Site settings > Custom code > Footer code
     Framer:  Site settings > General > Custom code > End of <body> tag -->
${SCRIPT_TAG}`,
    docs: "/docs/quickstart#add-the-script-tag",
    docsLabel: "Quickstart",
  },
];

export const AI_INSTALL_PROMPT = `Install the answel customer messenger in this project.

1. Detect the framework or platform (web, React Native/Expo, iOS, Android).
2. Read the matching guide before writing code: https://answel.com/docs/quickstart for web, https://answel.com/docs/sdks/react-native, https://answel.com/docs/sdks/ios or https://answel.com/docs/sdks/android for mobile.
3. Add the widget or SDK once, at the root of the app (root layout, main entry, Application class or App struct). Read the two values from environment variables: ANSWEL_WORKSPACE_ID and ANSWEL_BACKEND_URL (I will give you the values from Settings > Installations > Open Onboarding Setup in app.answel.com). Use the NEXT_PUBLIC_ or framework-specific prefix when the code runs in the browser.
4. Change nothing else. Build the project, then list the files you changed.`;

const agents: { name: string; mark: BrandMark }[] = [
  { name: "Claude Code", mark: { src: "/logos/claude.svg", size: 20 } },
  { name: "Cursor", mark: { src: { onDark: "/logos/cursor-on-dark.svg", onLight: "/logos/cursor-on-light.svg" }, size: 20 } },
  { name: "Codex CLI", mark: { src: { onDark: "/logos/openai-on-dark.svg", onLight: "/logos/openai-on-light.svg" }, size: 28 } },
];

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  }, []);
  return { copied, copy };
}

export function FrameworkInstallHub({ compact = false }: { compact?: boolean }) {
  const [activeId, setActiveId] = useState(frameworks[0].id);
  const { copied, copy } = useCopy();
  const active = frameworks.find((f) => f.id === activeId) ?? frameworks[0];

  return (
    <div className="flex flex-col gap-6">
      <div className="home-card flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between md:p-6">
        <div className="flex flex-col gap-2">
          <p className="font-mono text-[11px] tracking-[0.06em] text-a-accent">FASTEST PATH</p>
          <h3 className="text-xl font-medium tracking-[-0.02em]">Install with your AI coding agent</h3>
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-a-muted" aria-label="Supported coding agents">
            {agents.map((a) => (
              <li key={a.name} className="inline-flex items-center gap-2">
                <span className="home-logo-tile home-logo-tile-sm" aria-hidden="true">
                  <BrandLogo mark={a.mark} scale={0.8} />
                </span>
                {a.name}
              </li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={() => copy("ai", AI_INSTALL_PROMPT)}
          className="site-btn-primary shrink-0"
          data-testid="copy-ai-install-prompt"
        >
          {copied === "ai" ? "Copied. Paste it in your agent" : "Copy AI Install Prompt"}
        </button>
      </div>

      <div
        className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 ${compact ? "" : "lg:grid-cols-4"}`}
        role="tablist"
        aria-label="Frameworks and SDKs"
      >
        {frameworks.map((f) => {
          const selected = f.id === activeId;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              id={`fw-tab-${f.id}`}
              aria-selected={selected}
              aria-controls="fw-panel"
              onClick={() => setActiveId(f.id)}
              className={`flex min-h-[56px] items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-a-accent ${
                selected
                  ? "border-a-accent bg-a-surface text-a-text"
                  : "border-a-line text-a-muted hover:border-a-strong hover:text-a-text"
              }`}
            >
              <span className="home-logo-tile home-logo-tile-sm flex-none gap-0.5" aria-hidden="true">
                <BrandLogo mark={f.mark} scale={f.mark2 ? 0.55 : 0.75} />
                {f.mark2 && <BrandLogo mark={f.mark2} scale={0.55} />}
              </span>
              <span className="min-w-0 leading-tight">{f.name}</span>
            </button>
          );
        })}
      </div>

      <div id="fw-panel" role="tabpanel" aria-labelledby={`fw-tab-${active.id}`} className="home-terminal flex min-w-0 flex-col">
        <div className="flex min-h-11 items-center justify-between gap-3 border-b border-white/[0.07] px-4">
          <span className="truncate font-mono text-[11.5px] text-white/55">{active.file}</span>
          <button
            type="button"
            onClick={() => copy(active.id, active.code)}
            className="min-h-8 flex-none rounded-full border border-white/15 px-3.5 font-mono text-[11px] tracking-[0.04em] text-white/85 transition-colors hover:border-white/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5ce1e6]"
          >
            {copied === active.id ? "COPIED" : "COPY"}
          </button>
        </div>
        <pre className="home-code m-0 h-[270px] overflow-auto" tabIndex={0}>
          <code>{active.code}</code>
        </pre>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] px-4 py-3 font-mono text-[11px] text-white/55">
          <span>Replace YOUR_WORKSPACE_ID and YOUR_BACKEND_URL with the values from Onboarding.</span>
          <SiteLink href={active.docs} className="text-[#5ce1e6] underline underline-offset-2">
            {active.docsLabel.toUpperCase()} →
          </SiteLink>
        </div>
      </div>
    </div>
  );
}
