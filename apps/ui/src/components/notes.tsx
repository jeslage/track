import { isLongNotes, NOTES_ELEMENTS, NOTES_PROSE, noteHref } from "@track/shared/notes";
import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import { ExpandableNotes } from "@/components/expandable-notes";
import { cn } from "@/lib/utils";

/**
 * A client's or project's notes (Markdown) for the page header. Safe by construction: raw HTML in the text is never
 * rendered, only the elements in `NOTES_ELEMENTS` come out, and links must pass `noteHref`. Line breaks are kept, so
 * the plain-text notes written before Markdown look as they did.
 */
export function Notes({ markdown, className }: { markdown: string | null; className?: string }) {
  if (!markdown?.trim()) return null;
  const body = (
    <div className={cn(NOTES_PROSE, className)}>
      <ReactMarkdown
        remarkPlugins={[remarkBreaks]}
        allowedElements={NOTES_ELEMENTS}
        unwrapDisallowed
        urlTransform={(url) => noteHref(url) ?? ""}
        components={{
          a: ({ href, children }) =>
            href ? (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
  return isLongNotes(markdown) ? <ExpandableNotes>{body}</ExpandableNotes> : body;
}
