"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthOptional } from "@/contexts/AuthContext";

// The root has no page of its own: signed-in members go to their home route, everyone else
// to the login page.
export default function Home() {
  const router = useRouter();
  const auth = useAuthOptional();
  const defaultHomePath = auth?.defaultHomePath ?? "/inbox";
  const isHomeRouteLoading = auth?.isHomeRouteLoading ?? false;
  const isAuthLoading = auth?.isLoading ?? false;
  const user = auth?.user ?? null;

  useEffect(() => {
    if (isAuthLoading) {
      return;
    }
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!isHomeRouteLoading) {
      router.replace(defaultHomePath);
    }
  }, [defaultHomePath, isAuthLoading, isHomeRouteLoading, router, user]);

  return (
    <main
      className="min-h-screen bg-background"
      aria-busy="true"
      aria-label="Loading"
      data-testid="root-redirect"
    />
  );
}
