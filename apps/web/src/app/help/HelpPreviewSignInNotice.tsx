import Link from "next/link";

/** Shown on the admin help center preview (/help) to visitors who are not signed in. */
export function HelpPreviewSignInNotice(): React.JSX.Element {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center px-6 max-w-md">
        <h1 className="text-2xl font-bold mb-2 text-foreground">Sign in to preview your Help Center</h1>
        <p className="text-muted-foreground mb-4">
          This page is the Help Center preview for workspace members. Each Help Center has its
          own public address, shown in Settings.
        </p>
        <Link href="/login" className="text-primary hover:underline">
          Sign in
        </Link>
      </div>
    </div>
  );
}
