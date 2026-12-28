import { type Property, propertyHref } from "@track/core/pure";

/** A client's or project's key/value pairs as one wrapping line for the page header. http(s) and mailto values are links. */
export function PropertiesList({ properties }: { properties: Property[] }) {
  if (properties.length === 0) return null;
  return (
    <dl className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
      {properties.map((p) => {
        const href = propertyHref(p.value);
        return (
          <div key={p.key} className="flex min-w-0 items-baseline gap-1.5">
            <dt className="text-muted-foreground">{p.key}</dt>
            <dd className="min-w-0 break-words">
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                  {p.value}
                </a>
              ) : (
                p.value
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
