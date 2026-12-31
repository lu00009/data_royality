import type { Metadata } from "next";
import { Page } from "@/components/page";
import { ContributeView } from "./contribute-view";

export const metadata: Metadata = { title: "Contribute data" };

export default function ContributePage() {
  return (
    <Page title="Earn when AI uses your data">
      <ContributeView />
    </Page>
  );
}
