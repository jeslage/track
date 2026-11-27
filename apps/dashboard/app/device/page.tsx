import { notFound } from "next/navigation";
import { DeviceApproval } from "@/components/device-approval";
import { PageHeader } from "@/components/page-header";
import { accountsEnabled } from "@/lib/auth-mode";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Where `track login` sends the owner. The code is typed in, never taken from the address (see DeviceApproval).
export default async function Page() {
  if (!accountsEnabled()) notFound();
  await requireSession("/device");
  return (
    <>
      <PageHeader title="Approve a login" />
      <div className="grid place-items-start p-6">
        <DeviceApproval />
      </div>
    </>
  );
}
