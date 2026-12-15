import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** The frame of a widget: a card filling its slot, with a title, an optional description and the content. */
export function WidgetCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  /** Something small at the top right (a link, a count). */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="@container h-full">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && <div className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">{action}</div>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
