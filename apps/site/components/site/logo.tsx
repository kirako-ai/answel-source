// answel logo: black bubble on light, cyan bubble on dark (brand/logo, docs/design.md).
export function Logo({ className = "" }: { className?: string }) {
  return (
    <>
      <img src="/logo-on-light.svg" alt="answel" className={`w-auto dark:hidden ${className}`} />
      <img
        src="/logo-on-dark.svg"
        alt="answel"
        className={`hidden w-auto dark:block ${className}`}
      />
    </>
  );
}
