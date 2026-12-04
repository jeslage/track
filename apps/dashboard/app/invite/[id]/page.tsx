import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { JoinFormCard } from "@/components/join-form";
import { accountsEnabled } from "@/lib/auth-mode";
import { invitationForLink } from "@/lib/members";
import { currentSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = { title: "Join" };

/** An invitation link. Bare, like /login: no sidebar. Anyone with the link may see which email it is for, nothing more. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!accountsEnabled()) redirect("/");
  if (await currentSession()) redirect("/");
  const invitation = invitationForLink((await params).id);
  return (
    <main className="grid min-h-svh place-items-center p-4">
      {invitation ? (
        <JoinFormCard invitationId={(await params).id} {...invitation} />
      ) : (
        <div className="max-w-sm space-y-2 text-center">
          <h1 className="font-semibold text-lg">This invitation doesn't work</h1>
          <p className="text-muted-foreground text-sm">
            It was already used, canceled or has expired. Ask whoever runs this server for a new one.
          </p>
        </div>
      )}
    </main>
  );
}
