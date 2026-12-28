// Notes are Markdown (bold, italic, links, lists). This is what both the page and the editor share: the look of the
// text and the rule for what may become a link. Pure, no imports beyond `@track/core/pure`.
import { propertyHref } from "@track/core/pure";

/** The look of rendered notes and of the editor's content, so what you type is what the page shows. */
export const NOTES_PROSE =
  "text-sm break-words [&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li>p]:my-0 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-semibold";

/** The elements notes may contain. Everything else (headings, images, code, raw HTML) is dropped. */
export const NOTES_ELEMENTS = ["p", "br", "strong", "em", "a", "ul", "ol", "li"] as const;

/** A link target for notes: only http(s) and mailto, never `javascript:`, `data:` or anything else. */
export const noteHref = (url: string): string | null => propertyHref(url);

/** Whether notes are long enough to start collapsed on the page. */
export const isLongNotes = (markdown: string) => markdown.length > 500 || markdown.split("\n").length > 8;

/**
 * Notes written before Markdown used single line breaks as line breaks; Markdown reads them as spaces. The page keeps
 * them (`remark-breaks`), and this does the same for the editor: a line break inside a paragraph becomes a hard break,
 * except where the next line starts a list item.
 */
export function withHardBreaks(markdown: string): string {
  return markdown.replace(/([^\s\\])[ \t]*\n(?!\s*(?:[-*+]|\d+[.)])\s)(?=[^\n])/g, "$1  \n");
}

/** What a person typed as a link: a full http(s)/mailto address, or a bare domain or e-mail address made into one. */
export function normalizeLink(input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  if (noteHref(v)) return v;
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(v)) return `mailto:${v}`;
  if (/^[^\s/:@]+\.[^\s/:@]{2,}(\/\S*)?$/.test(v)) return `https://${v}`;
  return null;
}
