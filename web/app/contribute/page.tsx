import type { Metadata } from "next";
import { ContributeView } from "./contribute-view";

export const metadata: Metadata = { title: "Contribute data" };

export default function ContributePage() {
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">Earn when AI uses your data</h1>
      <ContributeView />
    </div>
  );
}
