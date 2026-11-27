import { notFound } from "next/navigation";
import { DeviceApproval } from "@/components/device-approval";
import { PageHeader } from "@/components/page-header";
import { accountsEnabled } from "@/lib/auth-mode";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Where `track login` sends the owner: /device?user_code=ABCD1234
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  if (!accountsEnabled()) notFound();
  const raw = (await searchParams).user_code;
  const code = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  await requireSession(code ? `/device?user_code=${encodeURIComponent(code)}` : "/device");
  return (
    <>
      <PageHeader title="Approve a login" />
      <div className="grid place-items-start p-6">
        <DeviceApproval initialCode={code} />
      </div>
    </>
  );
}
