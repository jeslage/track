export function Dot({ color }: { color: string | null }) {
  return color ? (
    <span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ backgroundColor: color }} />
  ) : null;
}
