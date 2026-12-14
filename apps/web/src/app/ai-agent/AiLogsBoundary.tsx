"use client";

import * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@answel/ui";

interface AiLogsBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface AiLogsBoundaryState {
  hasError: boolean;
}

export class AiLogsBoundary extends React.Component<AiLogsBoundaryProps, AiLogsBoundaryState> {
  constructor(props: AiLogsBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): AiLogsBoundaryState {
    return { hasError: true };
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        this.props.fallback ?? (
          <Alert variant="warning">
            <AlertTitle>AI response logs are temporarily unavailable</AlertTitle>
            <AlertDescription>
              Live AI response logs could not be loaded right now. Try refreshing in a moment.
            </AlertDescription>
          </Alert>
        )
      );
    }
    return this.props.children;
  }
}
