"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@answel/ui";

/** Shown when the configured backend cannot be reached. */
export function BackendUnavailable(): React.JSX.Element {
  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <CardTitle className="text-2xl">Service unavailable</CardTitle>
        <CardDescription>We can&apos;t reach the server right now.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground text-center">
          Please try again in a few minutes.
        </p>
      </CardContent>
    </Card>
  );
}
