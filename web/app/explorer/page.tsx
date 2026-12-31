import type { Metadata } from "next";
import { Page } from "@/components/page";
import { ExplorerView } from "./explorer-view";

export const metadata: Metadata = { title: "Explorer" };

export default function ExplorerPage() {
  return (
    <Page title="Every payment, in public" wide>
      <ExplorerView />
    </Page>
  );
}
