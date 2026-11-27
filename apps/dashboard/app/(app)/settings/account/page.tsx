import { membershipOf, organizationName } from "@track/auth";
import { ROLE_LABELS } from "@track/core/pure";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Who you are on this server. */
export default async function Page() {
  const session = await requireSession("/settings/account");
  const membership = session.actor.userId ? membershipOf(session.actor.userId) : undefined;
  const rows: [string, string][] = [
    ["Email", session.email ?? "–"],
    ["Role", membership ? ROLE_LABELS[membership.role] : "–"],
    ["Organization", organizationName()],
  ];
  return (
    <section className="space-y-3">
      <h2 className="font-medium">Account</h2>
      <dl className="divide-y rounded-lg border text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center gap-4 p-3">
            <dt className="w-32 shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 flex-1 truncate">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
