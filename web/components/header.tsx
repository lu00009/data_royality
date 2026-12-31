import Image from "next/image";
import Link from "next/link";
import mark from "@/app/icon.svg";
import { WalletBar } from "./wallet";

const links = [
  { href: "/ask", label: "Ask" },
  { href: "/contribute", label: "Contribute" },
  { href: "/provider", label: "Provide" },
  { href: "/explorer", label: "Explorer" },
];

export function Header() {
  return (
    <header className="border-b border-line bg-white px-4">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 py-3">
        <nav className="flex flex-wrap items-center gap-x-4 sm:gap-x-6">
          <Link href="/" aria-label="DataRoyalty home" className="flex min-h-11 items-center gap-2 text-lg font-bold tracking-tight">
            <Image src={mark} alt="" width={28} height={28} unoptimized />
            {/* Phones only have room for the mark next to the links. */}
            <span className="hidden sm:inline">DataRoyalty</span>
          </Link>
          {links.map(({ href, label }) => (
            <Link key={href} href={href} className="py-2 font-medium underline-offset-4 hover:underline">
              {label}
            </Link>
          ))}
        </nav>
        <WalletBar />
      </div>
    </header>
  );
}
