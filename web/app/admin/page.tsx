import type { Metadata } from "next";
import { Page } from "@/components/page";
import { AdminView } from "./admin-view";

export const metadata: Metadata = { title: "Admin" };

export default function AdminPage() {
  return (
    <Page title="Protocol settings">
      <AdminView />
    </Page>
  );
}
