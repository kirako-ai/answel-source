"use client";

import type { ReactNode } from "react";

interface OutboundFieldLabelProps {
  children: ReactNode;
  htmlFor?: string;
}

export function OutboundFieldLabel({ children, htmlFor }: OutboundFieldLabelProps) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-foreground">
      {children}
    </label>
  );
}
