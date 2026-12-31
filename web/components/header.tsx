import Link from "next/link";
import { WalletBar } from "./wallet";

export function Header() {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-3">
        <nav className="flex items-center gap-6">
          <Link href="/" className="text-lg font-bold tracking-tight">
            DataRoyalty
          </Link>
          <Link href="/ask" className="font-medium underline-offset-4 hover:underline">
            Ask
          </Link>
        </nav>
        <WalletBar />
      </div>
    </header>
  );
}
