import { memberName, membershipOf, organizationName } from "@track/auth";
import { ROLE_LABELS } from "@track/core/pure";
import { ChangePasswordFormCard } from "@/components/change-password-form";
import { ProfileFormCard } from "@/components/profile-form";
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
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="font-medium">Profile</h2>
        <ProfileFormCard name={session.actor.userId ? memberName(session.actor.userId) : ""} />
      </section>
      <section className="space-y-3">
        <h2 className="font-medium">Password</h2>
        <ChangePasswordFormCard />
      </section>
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
        <p className="text-muted-foreground text-sm">
          Your role is set by the owner. To change your email address, ask the owner to remove you and invite the new
          one.
        </p>
      </section>
    </div>
  );
}
