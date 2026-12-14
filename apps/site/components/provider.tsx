"use client";
import { RootProvider } from "fumadocs-ui/provider/next";
import type { ReactNode } from "react";

export function Provider({ children }: { children: ReactNode }) {
  return (
    // Dark by default, light on request (docs/design.md). Search is set up by the docs layout.
    <RootProvider search={{ enabled: false }} theme={{ defaultTheme: "dark" }}>
      {children}
    </RootProvider>
  );
}
