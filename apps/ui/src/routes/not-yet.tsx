import { useTranslations } from "use-intl";

/** A page that is not ported to the SPA yet. */
export function NotYet({ name }: { name: string }) {
  const t = useTranslations("nav");
  return (
    <div className="p-6">
      <h1 className="font-semibold text-xl">{t(name)}</h1>
      <p className="mt-2 text-muted-foreground text-sm">Not in the new app yet.</p>
    </div>
  );
}
