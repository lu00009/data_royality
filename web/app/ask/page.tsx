import type { Metadata } from "next";
import { Page } from "@/components/page";
import { AskFlow } from "./ask-flow";

export const metadata: Metadata = { title: "Ask" };

export default function AskPage() {
  return (
    <Page title="Ask, pay, see who gets paid">
      <AskFlow />
    </Page>
  );
}
