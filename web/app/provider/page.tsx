import type { Metadata } from "next";
import { Page } from "@/components/page";
import { ProviderView } from "./provider-view";

export const metadata: Metadata = { title: "Provide a model" };

export default function ProviderPage() {
  return (
    <Page title="Charge per question, share with your sources">
      <ProviderView />
    </Page>
  );
}
