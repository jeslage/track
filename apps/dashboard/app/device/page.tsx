import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeviceApproval } from "@/components/device-approval";
import { accountsEnabled } from "@/lib/auth-mode";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = { title: "Approve device" };

// Where `track login` sends the owner. A page of its own, outside the app's layout: the code is typed in, never taken
// from the address (see DeviceApproval), and nothing else is shown.
export default async function Page() {
  if (!accountsEnabled()) notFound();
  await requireSession("/device");
  return <DeviceApproval />;
}
