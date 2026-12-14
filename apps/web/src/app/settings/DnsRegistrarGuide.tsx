"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@answel/ui";

export type DnsGuideRecord = {
  type: string;
  host: string;
  value: string;
};

type GuideKind = "email" | "help-center";
type RegistrarId = "cloudflare" | "vercel" | "namecheap" | "ovh" | "gandi" | "godaddy";

const REGISTRARS: Array<{
  id: RegistrarId;
  name: string;
  logo: string;
  steps: [string, string];
}> = [
  {
    id: "cloudflare",
    name: "Cloudflare",
    logo: "/logos/registrars/cloudflare.svg",
    steps: [
      "Open the domain, then go to DNS → Records → Add record.",
      "Set Proxy status to DNS only (grey cloud) — orange cloud breaks verification.",
    ],
  },
  {
    id: "vercel",
    name: "Vercel",
    logo: "/logos/registrars/vercel.svg",
    steps: [
      "Open the project, then go to Domains → DNS Records.",
      "Add each record with the same type, name, and value.",
    ],
  },
  {
    id: "namecheap",
    name: "Namecheap",
    logo: "/logos/registrars/namecheap.svg",
    steps: [
      "Open Domain List → Manage → Advanced DNS.",
      "Add each record as a new host record.",
    ],
  },
  {
    id: "ovh",
    name: "OVHcloud",
    logo: "/logos/registrars/ovh.svg",
    steps: [
      "Open Web Cloud → Domain names → DNS Zone.",
      "Add each record in the zone and confirm the update.",
    ],
  },
  {
    id: "gandi",
    name: "Gandi",
    logo: "/logos/registrars/gandi.svg",
    steps: [
      "Open the domain, then go to Domain → DNS Records.",
      "Add each record with the same type, name, and value.",
    ],
  },
  {
    id: "godaddy",
    name: "GoDaddy",
    logo: "/logos/registrars/godaddy.svg",
    steps: [
      "Open My Products → DNS → Add New Record.",
      "Add each record with the same type, name, and value.",
    ],
  },
];

function finishStep(kind: GuideKind): string {
  return kind === "email"
    ? "Save, wait for DNS to update, then click Verify."
    : "Save, wait for DNS to update, then click Check Status.";
}

export function DnsRegistrarGuide({
  kind,
  records,
}: {
  kind: GuideKind;
  records?: DnsGuideRecord[];
}): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<RegistrarId | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const selected = REGISTRARS.find((registrar) => registrar.id === selectedId) ?? null;

  useEffect(() => {
    if (!copiedKey) return;
    const timer = window.setTimeout(() => setCopiedKey(null), 1600);
    return () => window.clearTimeout(timer);
  }, [copiedKey]);

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div className="mt-4 space-y-2.5">
      <p className="text-xs text-muted-foreground">
        {kind === "email"
          ? "Choose where this domain is managed."
          : "Choose where this domain is managed, then add the CNAME there."}
      </p>
      <ul className="flex list-none gap-2 overflow-x-auto pb-0.5">
        {REGISTRARS.map((registrar) => {
          const selectedPill = registrar.id === selectedId;
          return (
            <li key={registrar.id}>
              <button
                type="button"
                aria-pressed={selectedPill}
                onClick={() => {
                  setCopiedKey(null);
                  setSelectedId((current) => (current === registrar.id ? null : registrar.id));
                }}
                className={cn(
                  "inline-flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                  selectedPill
                    ? "border-foreground/30 bg-surface text-foreground"
                    : "border-border bg-surface-2/40 text-muted-foreground hover:border-border-strong hover:text-foreground"
                )}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white p-0.5 shadow-sm ring-1 ring-black/10">
                  <img src={registrar.logo} alt="" className="h-3.5 w-3.5 object-contain" />
                </span>
                {registrar.name}
              </button>
            </li>
          );
        })}
      </ul>

      {selected && (
        <div className="rounded-xl border border-border bg-surface px-3 py-3">
          <p className="text-sm font-medium text-foreground">Add the records in {selected.name}</p>
          <ol className="mt-2.5 space-y-2">
            {[selected.steps[0], selected.steps[1], finishStep(kind)].map((step, index) => (
              <li key={step} className="flex gap-2 text-xs leading-relaxed text-foreground">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-surface-2 font-mono text-[10px] text-muted-foreground">
                  {index + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          {records && records.length > 0 && (
            <ul className="mt-3 space-y-1.5 border-t border-border pt-3">
              {records.map((record) => {
                const key = `${record.type}:${record.host}:${record.value}`;
                const copied = copiedKey === key;
                return (
                  <li
                    key={key}
                    className="flex items-center gap-2 rounded-lg bg-surface-2/50 px-2 py-1.5"
                  >
                    <span className="w-12 shrink-0 font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
                      {record.type}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[11px] text-foreground">
                        {record.host}
                      </span>
                      <span className="block truncate font-mono text-[10px] text-muted-foreground">
                        {record.value}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={copied ? `${record.type} copied` : `Copy ${record.type} value`}
                      onClick={() => void copyValue(key, record.value)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-muted-foreground hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      {copied ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      )}
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
