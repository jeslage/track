"use client";

import { LinkIcon, ListBulletsIcon, ListNumbersIcon, TextBIcon, TextItalicIcon } from "@phosphor-icons/react";
import { Markdown } from "@tiptap/markdown";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NOTES_PROSE, normalizeLink, noteHref, withHardBreaks } from "@/lib/notes";
import { cn } from "@/lib/utils";

/**
 * A small rich-text editor for notes: bold, italic, links, bulleted and numbered lists. The value is Markdown (a
 * string in, a string out), so it works with a `Controller` and stays plain text in the database, the CLI and sync.
 * Anything else the editor could produce (headings, code, quotes, underline) is switched off to match what the page
 * renders. The editor reads `value` once, when it mounts: the dialogs remount it for every open.
 */
export function RichTextField({
  value,
  onChange,
  onBlur,
  invalid,
  id,
  placeholder,
}: {
  value: string;
  onChange: (markdown: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
  id?: string;
  placeholder?: string;
}) {
  const t = useTranslations("entries.richText");
  const tEditor = useTranslations("entries.editor");
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState(false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        code: false,
        blockquote: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        link: {
          openOnClick: false,
          autolink: false,
          // A pasted or typed address must pass the same rule the page applies.
          isAllowedUri: (url, ctx) => ctx.defaultValidate(url) && noteHref(url) !== null,
        },
      }),
      Markdown,
    ],
    content: withHardBreaks(value),
    contentType: "markdown",
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getMarkdown()),
    onBlur: () => onBlur?.(),
    editorProps: {
      attributes: {
        ...(id ? { id } : {}),
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": t("notes"),
        "aria-invalid": invalid ? "true" : "false",
        "data-placeholder": placeholder ?? tEditor("optional"),
        class: cn(
          NOTES_PROSE,
          "min-h-24 max-h-64 overflow-y-auto px-3 py-2 outline-none",
          "empty:before:text-muted-foreground [&_.is-editor-empty:first-child::before]:pointer-events-none [&_.is-editor-empty:first-child::before]:float-left [&_.is-editor-empty:first-child::before]:h-0 [&_.is-editor-empty:first-child::before]:text-muted-foreground [&_.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
        ),
      },
    },
  });

  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      bullet: editor?.isActive("bulletList") ?? false,
      ordered: editor?.isActive("orderedList") ?? false,
      link: editor?.isActive("link") ?? false,
    }),
  });

  const active = state ?? { bold: false, italic: false, bullet: false, ordered: false, link: false };

  if (!editor) return <div className="min-h-32 rounded-2xl bg-input/50" aria-hidden />;

  const openLink = () => {
    setLink(editor.getAttributes("link").href ?? "");
    setLinkError(false);
    setLinkOpen(true);
  };
  const applyLink = () => {
    if (!link.trim()) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
      return;
    }
    const href = normalizeLink(link);
    if (!href) return setLinkError(true);
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setLinkOpen(false);
  };

  const tool = (label: string, pressed: boolean, run: () => void, icon: React.ReactNode) => (
    <Button
      type="button"
      variant={pressed ? "secondary" : "ghost"}
      size="icon-sm"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      // keep the selection in the editor while a tool is clicked
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      {icon}
    </Button>
  );

  return (
    <div
      className={cn(
        "rounded-2xl border border-transparent bg-input/50 transition-[color,box-shadow,background-color] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30",
        invalid && "border-destructive ring-3 ring-destructive/20",
      )}
    >
      <div className="flex items-center gap-0.5 border-b border-border/60 px-1.5 py-1">
        {tool(
          t("bold"),
          active.bold,
          () => editor.chain().focus().toggleBold().run(),
          <TextBIcon weight="bold" className="size-4" />,
        )}
        {tool(
          t("italic"),
          active.italic,
          () => editor.chain().focus().toggleItalic().run(),
          <TextItalicIcon className="size-4" />,
        )}
        {tool(
          t("link"),
          active.link || linkOpen,
          () => (linkOpen ? setLinkOpen(false) : openLink()),
          <LinkIcon className="size-4" />,
        )}
        <span className="mx-1 h-4 w-px bg-border" aria-hidden />
        {tool(
          t("bulletedList"),
          active.bullet,
          () => editor.chain().focus().toggleBulletList().run(),
          <ListBulletsIcon className="size-4" />,
        )}
        {tool(
          t("numberedList"),
          active.ordered,
          () => editor.chain().focus().toggleOrderedList().run(),
          <ListNumbersIcon className="size-4" />,
        )}
      </div>
      {linkOpen && (
        <div className="flex items-center gap-2 border-b border-border/60 p-2">
          <Input
            autoFocus
            value={link}
            aria-label={t("linkAddress")}
            aria-invalid={linkError}
            placeholder="https://example.com"
            className="h-8"
            onChange={(e) => {
              setLink(e.target.value);
              setLinkError(false);
            }}
            onKeyDown={(e) => {
              // Enter applies the link, not the whole form; Escape closes the field, not the dialog.
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setLinkOpen(false);
                editor.chain().focus().run();
              }
            }}
          />
          <Button type="button" size="sm" onClick={applyLink}>
            {link.trim() || !active.link ? t("apply") : t("remove")}
          </Button>
          {linkError && <span className="text-destructive text-xs">{t("invalidLink")}</span>}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
