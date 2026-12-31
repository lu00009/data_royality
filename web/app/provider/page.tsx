import type { Metadata } from "next";
import { ProviderView } from "./provider-view";

export const metadata: Metadata = { title: "Provide a model" };

export default function ProviderPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">Charge per question, share with your sources</h1>
      <ProviderView />
    </div>
  );
}
