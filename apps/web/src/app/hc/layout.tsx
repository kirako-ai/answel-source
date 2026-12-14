// The public help center is read by our customers' visitors, not by answel users: it stays in the
// neutral light theme whatever the theme of the admin app (docs/design.md).
export default function PublicHelpCenterLayout({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div data-theme="light" className="min-h-screen bg-background text-foreground">
      {children}
    </div>
  );
}
