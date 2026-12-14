"use client";

import { useState } from "react";
import { Snippet, Tabs, TabsContent, TabsList, TabsTrigger, toast } from "@answel/ui";

export interface CodeTab {
  id: string;
  label: string;
  /** Shell command shown with a `$` prompt (install step), above the code. */
  command?: string;
  code: string;
}

/** Language pills over copyable code, one panel per language. */
export function CodeTabs({ tabs }: { tabs: readonly CodeTab[] }): React.JSX.Element {
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const onCopy = () => toast.success("Copied to clipboard");

  return (
    <Tabs value={active} onValueChange={setActive}>
      <TabsList variant="pills" className="flex-wrap">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.id} value={tab.id}>
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.id} value={tab.id} className="space-y-2">
          {tab.command ? <Snippet text={tab.command} onCopy={onCopy} /> : null}
          <Snippet prompt={false} text={tab.code} onCopy={onCopy} />
        </TabsContent>
      ))}
    </Tabs>
  );
}
