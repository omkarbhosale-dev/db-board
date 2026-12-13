import type { Metadata } from "next";
import { ShareApp } from "@/components/ShareApp";

export const metadata: Metadata = {
  title: "Shared board — Schema Board",
  description:
    "A read-only database design shared with Schema Board. Import it to edit.",
};

export default function SharePage() {
  return <ShareApp />;
}
