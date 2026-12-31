import type { Metadata } from "next";
import { AskFlow } from "./ask-flow";

export const metadata: Metadata = { title: "Ask" };

export default function AskPage() {
  return <AskFlow />;
}
