import { type ReactNode, useEffect } from "react";
import { Logo } from "@/components/logo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** A page outside the app's chrome: centred, nothing else. */
export function AuthPage({ title, children }: { title?: string; children: ReactNode }) {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
  return <main className="grid min-h-svh place-items-center p-4">{children}</main>;
}

/** The card the sign-in pages share: logo and name, a title, an optional line under it, then the content. */
export function AuthCard({
  brand,
  title,
  description,
  children,
}: {
  brand: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <div className="mb-2 flex items-center gap-2 font-bold text-lg">
          <Logo className="size-5 shrink-0 text-primary" />
          {brand}
        </div>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Goes to a page with a full load, so nothing of the signed-out state stays in memory. */
export const goTo = (path: string) => window.location.assign(path);
