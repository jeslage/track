import { redirect } from "next/navigation";
import { accountsEnabled } from "@/lib/auth-mode";

/** Settings open on the account, or on the preferences where there are no accounts. */
export default function Page() {
  redirect(accountsEnabled() ? "/settings/account" : "/settings/preferences");
}
