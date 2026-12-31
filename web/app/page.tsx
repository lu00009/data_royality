import Link from "next/link";
import { buttonStyles } from "@/components/button";
import { FlowDiagram } from "@/components/flow-diagram";
import { Icon } from "@/components/icon";

const steps = [
  {
    title: "People register their data",
    text: "A recipe author or a clinic saves a fingerprint of their dataset on the blockchain. The data itself is never published.",
  },
  {
    title: "The model names its sources and its price",
    text: "For each question, the model provider signs a quote that lists the datasets it will use. The person asking can’t change the price or the list.",
  },
  {
    title: "One payment splits itself",
    text: "The contract divides the payment at once. Each party withdraws their share whenever they like, and every split is public.",
  },
];

const guaranteed = [
  "Every dataset named in a quote is paid, in the same transaction.",
  "The parts always add up to the payment exactly.",
  "Nobody can edit or delete a past payment.",
  "Nobody, including us, can block a withdrawal.",
];
const notGuaranteed = [
  "The contract can’t prove which data shaped an answer. It pays for the datasets the provider declares.",
  "A dishonest provider could leave a dataset off the list. The records are public, so contributors can spot this, but not prevent it.",
  "The contract doesn’t check who really owns a dataset.",
];

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl">
      <section className="grid items-center gap-12 py-6 lg:grid-cols-[1.1fr_1fr] lg:py-14">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            Every paid AI question pays the people whose data was used.
          </h1>
          <p className="mt-5 max-w-prose text-lg text-muted">
            DataRoyalty splits each payment between the model, the data owners and the protocol, the moment you pay.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/ask" className={`inline-flex ${buttonStyles.primary}`}>
              Try the demo
            </Link>
            <Link href="/explorer" className={`inline-flex ${buttonStyles.secondary}`}>
              See live payments
            </Link>
          </div>
        </div>
        <FlowDiagram />
      </section>

      <section className="border-t border-line py-12">
        <h2 className="text-2xl font-bold tracking-tight">How it works</h2>
        <ol className="mt-6 grid gap-8 md:grid-cols-3">
          {steps.map(({ title, text }, index) => (
            <li key={title}>
              <h3 className="text-lg font-semibold">
                {index + 1}. {title}
              </h3>
              <p className="mt-2 text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="honest-limits" className="scroll-mt-4 rounded-xl border border-line bg-white p-5 sm:p-8">
        <h2 className="text-2xl font-bold tracking-tight">Honest limits</h2>
        <p className="mt-3 max-w-prose text-lg">
          DataRoyalty enforces payment for <strong>declared</strong> use. Cheating is detectable, but not impossible.
        </p>
        <div className="mt-6 grid gap-8 md:grid-cols-2">
          <LimitList title="What the contract guarantees" items={guaranteed} icon="check" />
          <LimitList title="What it can’t do" items={notGuaranteed} icon="alert" />
        </div>
      </section>
    </div>
  );
}

function LimitList({ title, items, icon }: { title: string; items: string[]; icon: "check" | "alert" }) {
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-3 space-y-3">
        {items.map((item) => (
          <li key={item} className="flex gap-2.5">
            <Icon name={icon} className={`mt-0.5 ${icon === "check" ? "text-dataset" : "text-protocol"}`} />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
