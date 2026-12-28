import { expect, test } from "bun:test";
import { isLongNotes, noteHref } from "@track/shared/notes";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider as NextIntlClientProvider } from "use-intl";
import { Notes } from "@/components/notes";
import entries from "../messages/en/entries.json";

const html = (markdown: string | null) =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale: "en",
      timeZone: "UTC",
      messages: { entries },
      // biome-ignore lint/correctness/noChildrenProp: a .ts file, so the provider's children go in props
      children: createElement(Notes, { markdown }),
    }),
  );

test("bold, italic, lists and links render", () => {
  const out = html("**bold** and _italic_\n\n- one\n- two\n\n1. first\n2. second\n\n[docs](https://example.com/a?b=1)");
  expect(out).toContain("<strong>bold</strong>");
  expect(out).toContain("<em>italic</em>");
  expect(out).toContain("<ul>");
  expect(out).toContain("<ol>");
  expect(out).toContain('<a href="https://example.com/a?b=1" target="_blank" rel="noopener noreferrer">docs</a>');
});

test("nothing renders for empty notes", () => {
  expect(html(null)).toBe("");
  expect(html("  \n ")).toBe("");
});

test("plain text from before Markdown keeps its line breaks", () => {
  expect(html("line one\nline two")).toContain("line one<br/>");
});

test("links other than http, https and mailto never become links", () => {
  for (const bad of ["javascript:alert(1)", "data:text/html;base64,AAAA", "vbscript:x", "/relative", "ftp://x.io"]) {
    const out = html(`[click](${bad})`);
    expect(out).not.toContain("<a ");
    expect(out).not.toContain("href");
    expect(out).toContain("click");
  }
  expect(html("[mail](mailto:a@b.io)")).toContain('href="mailto:a@b.io"');
  expect(noteHref("javascript:alert(1)")).toBeNull();
  expect(noteHref(" https://x.io ")).toBe("https://x.io");
});

test("raw HTML is never rendered as elements, only shown as text", () => {
  const out = html('<script>alert(1)</script><img src=x onerror=alert(1)><b onclick="x()">hi</b> text');
  // the inner element carries only the escaped text: no real script, img or b tag, and no attribute on any tag
  const inner = out.slice(out.indexOf(">") + 1, out.lastIndexOf("</div>"));
  expect(inner).not.toMatch(/<(?!\/?(p|br)\b)[a-z]/i);
  expect(inner).toContain("&lt;script&gt;");
});

test("headings, images and code are reduced to their text", () => {
  const out = html("# Title\n\n![alt](https://x.io/a.png)\n\n`code`\n\n> quote");
  for (const tag of ["<h1", "<img", "<code", "<blockquote"]) expect(out).not.toContain(tag);
  expect(out).toContain("Title");
});

test("long notes get a show-more toggle", () => {
  expect(isLongNotes("short")).toBe(false);
  expect(isLongNotes("x".repeat(501))).toBe(true);
  expect(isLongNotes(Array.from({ length: 9 }, (_, i) => `l${i}`).join("\n"))).toBe(true);
  expect(html("x".repeat(600))).toContain("Show more");
});

test("withHardBreaks keeps old line breaks but leaves list items and paragraphs alone", async () => {
  const { withHardBreaks } = await import("@track/shared/notes");
  expect(withHardBreaks("line one\nline two")).toBe("line one  \nline two");
  expect(withHardBreaks("a\n\nb")).toBe("a\n\nb");
  expect(withHardBreaks("- one\n- two\n1. x\n2. y")).toBe("- one\n- two\n1. x\n2. y");
  expect(withHardBreaks("intro\n- one\n- two")).toBe("intro\n- one\n- two");
  expect(withHardBreaks("already  \nbroken")).toBe("already  \nbroken");
});

test("normalizeLink makes web and mail addresses, and refuses anything else", async () => {
  const { normalizeLink } = await import("@track/shared/notes");
  expect(normalizeLink("https://x.io/a")).toBe("https://x.io/a");
  expect(normalizeLink(" x.io/path ")).toBe("https://x.io/path");
  expect(normalizeLink("a@b.io")).toBe("mailto:a@b.io");
  expect(normalizeLink("mailto:a@b.io")).toBe("mailto:a@b.io");
  for (const bad of ["", "javascript:alert(1)", "data:text/html,x", "not a link", "ftp://x.io"])
    expect(normalizeLink(bad)).toBeNull();
});
