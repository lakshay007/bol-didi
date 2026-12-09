import type { Metadata } from "next";
import { CheckinCall } from "@/components/CheckinCall";

export const metadata: Metadata = {
  title: "Bol Didi · check-in",
  description: "A pregnant woman's check-in between ASHA visits: a few yes/no danger-sign questions.",
};

export default function CheckinPage() {
  return <CheckinCall />;
}
