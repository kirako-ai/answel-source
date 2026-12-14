"use client";

import { ArrowUpRight, Copy } from "lucide-react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  cn,
  toast,
  useCopyToClipboard,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { ApiKeysSection } from "@/app/settings/ApiKeysSection";
import { CodeTabs, type CodeTab } from "./code-tabs";

const API_BASE = "https://api.answel.com/v1";

const QUICKSTART_TABS: readonly CodeTab[] = [
  {
    id: "curl",
    label: "cURL",
    code: `curl "${API_BASE}/conversations?status=open&limit=20" \\
  -H "Authorization: Bearer $ANSWEL_API_KEY"`,
  },
  {
    id: "typescript",
    label: "TypeScript",
    code: `const res = await fetch("${API_BASE}/conversations?status=open&limit=20", {
  headers: { Authorization: \`Bearer \${process.env.ANSWEL_API_KEY}\` },
});
if (!res.ok) throw new Error(\`answel API \${res.status}\`);

const conversations = await res.json();
console.log(conversations);`,
  },
  {
    id: "python",
    label: "Python",
    command: "pip install requests",
    code: `import os
import requests

res = requests.get(
    "${API_BASE}/conversations",
    params={"status": "open", "limit": 20},
    headers={"Authorization": f"Bearer {os.environ['ANSWEL_API_KEY']}"},
    timeout=10,
)
res.raise_for_status()
print(res.json())`,
  },
  {
    id: "go",
    label: "Go",
    code: `package main

import (
	"fmt"
	"io"
	"net/http"
	"os"
)

func main() {
	req, _ := http.NewRequest("GET", "${API_BASE}/conversations?status=open&limit=20", nil)
	req.Header.Set("Authorization", "Bearer "+os.Getenv("ANSWEL_API_KEY"))

	res, err := http.DefaultClient.Do(req)
	if err != nil {
		panic(err)
	}
	defer res.Body.Close()

	body, _ := io.ReadAll(res.Body)
	fmt.Println(res.Status, string(body))
}`,
  },
];

const ENDPOINTS = [
  { method: "GET", path: "/conversations", description: "List conversations" },
  { method: "POST", path: "/conversations/:id/messages", description: "Reply in a conversation" },
  { method: "GET", path: "/tickets", description: "List tickets" },
  { method: "GET", path: "/contacts", description: "List contacts" },
  { method: "GET", path: "/articles", description: "List help center articles" },
] as const;

interface ApiKeysTabProps {
  workspaceId: Id<"workspaces">;
  isAdmin: boolean;
}

function EndpointTable(): React.JSX.Element {
  const { copy } = useCopyToClipboard();

  const handleCopy = async (url: string) => {
    if (await copy(url)) toast.success("Endpoint URL copied");
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <ul className="divide-y divide-border">
        {ENDPOINTS.map((endpoint) => {
          const url = `${API_BASE}${endpoint.path}`;
          return (
            <li
              key={`${endpoint.method} ${endpoint.path}`}
              className="flex items-center gap-3 bg-surface/60 px-3 py-2 font-mono text-xs"
            >
              <span
                className={cn(
                  "w-11 shrink-0 font-semibold",
                  endpoint.method === "GET" ? "text-status-open" : "text-primary"
                )}
              >
                {endpoint.method}
              </span>
              <span className="min-w-0 flex-1 truncate text-foreground">/v1{endpoint.path}</span>
              <span className="hidden shrink-0 font-sans text-muted-foreground sm:inline">
                {endpoint.description}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(url)}
                aria-label={`Copy ${endpoint.method} ${url}`}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ApiKeysTab({ workspaceId, isAdmin }: ApiKeysTabProps): React.JSX.Element {
  return (
    <div className="space-y-6">
      {isAdmin ? (
        <ApiKeysSection workspaceId={workspaceId} />
      ) : (
        <Alert>
          <AlertTitle>Owner or admin</AlertTitle>
          <AlertDescription>
            Only the workspace owner and admins can create and revoke API keys.
          </AlertDescription>
        </Alert>
      )}

      <Card className="terminal-card" data-testid="rest-api-quickstart">
        <CardHeader>
          <CardTitle>REST API quickstart</CardTitle>
          <CardDescription>
            One key opens this workspace only. Read keys can call every GET. Read and write keys
            can change conversations, tickets, and articles. Base URL{" "}
            <code className="font-mono text-xs">{API_BASE}</code>. Keep the key in an{" "}
            <code className="font-mono text-xs">ANSWEL_API_KEY</code> environment variable.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <CodeTabs tabs={QUICKSTART_TABS} />

          <div className="space-y-2.5">
            <p className="label-mono text-muted-foreground">Main endpoints</p>
            <EndpointTable />
          </div>

          <a
            href="https://docs.answel.com/docs/api"
            target="_blank"
            rel="noreferrer"
            className="group inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            Full API reference
            <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </a>
        </CardContent>
      </Card>
    </div>
  );
}
