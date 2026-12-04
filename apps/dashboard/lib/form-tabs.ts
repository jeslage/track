// Which tab of a tabbed form a field lives on, so an error on a hidden tab is never silent.

/** The tabs that hold at least one of the failing fields (`properties.0.key` counts as `properties`). */
export function tabsWithErrors<T extends string>(fields: string[], tabOf: (field: string) => T | undefined): Set<T> {
  const out = new Set<T>();
  for (const field of fields) {
    const tab = tabOf(field.split(".")[0] ?? field);
    if (tab) out.add(tab);
  }
  return out;
}

/** The first tab, in display order, that has an error. */
export function firstTabWithError<T extends string>(
  order: readonly T[],
  fields: string[],
  tabOf: (field: string) => T | undefined,
): T | undefined {
  const bad = tabsWithErrors(fields, tabOf);
  return order.find((t) => bad.has(t));
}
