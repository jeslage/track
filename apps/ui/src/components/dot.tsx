/** A small color dot; grey when there is no color. */
export function Dot({ color }: { color: string | null }) {
  return (
    <span
      className={`mr-2 inline-block size-2.5 rounded-full align-middle ${color ? "" : "bg-muted-foreground/40"}`}
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}
