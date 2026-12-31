import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-line bg-white px-4 py-6 text-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="text-muted">Test network only. Test USDC has no real value.</p>
        <nav className="flex gap-5">
          <Link href="/#honest-limits" className="py-2 underline underline-offset-4">
            Honest limits
          </Link>
          <Link href="/admin" className="py-2 underline underline-offset-4">
            Admin
          </Link>
        </nav>
      </div>
    </footer>
  );
}
