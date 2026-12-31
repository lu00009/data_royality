import Link from "next/link";
import { buttonStyles } from "@/components/button";

export default function Home() {
  return (
    <div className="pt-8">
      <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">
        Every paid AI question pays the people whose data was used.
      </h1>
      <p className="mt-5 max-w-prose text-lg text-muted">
        Ask a question, pay once, and watch the payment split between the model, the data owners and the protocol.
      </p>
      <Link href="/ask" className={`${buttonStyles.primary} mt-8 inline-flex`}>
        Try the demo
      </Link>
    </div>
  );
}
