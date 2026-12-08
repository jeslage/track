"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import type { Resolver } from "react-hook-form";
import type { z } from "zod";
import { validationText } from "@/lib/validation";

type Text = (message: string) => string;

/** The same error tree with every `message` put through `text` (react-hook-form's errors are nested by field). */
function translate(errors: unknown, text: Text): unknown {
  if (Array.isArray(errors)) return errors.map((e) => translate(e, text));
  if (!errors || typeof errors !== "object") return errors;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(errors)) {
    // `ref` is the field's DOM element: keep it as it is.
    out[key] =
      key === "message" && typeof value === "string" ? text(value) : key === "ref" ? value : translate(value, text);
  }
  return out;
}

/**
 * `zodResolver` for a form whose schema's messages are keys (see `lib/validation.ts`): the errors a person sees come
 * out in their language. The server turns the same keys into text for the errors its actions send back.
 */
// biome-ignore lint/suspicious/noExplicitAny: the callers' own field types decide what this resolver is for
export function useZodResolver(schema: z.ZodType): Resolver<any, any, any> {
  const t = useTranslations("validation");
  return useMemo(() => {
    // biome-ignore lint/suspicious/noExplicitAny: see above
    const base = zodResolver(schema as never) as unknown as Resolver<any, any, any>;
    const text: Text = (message) => validationText((key, values) => t(key, values), message);
    // biome-ignore lint/suspicious/noExplicitAny: see above
    return (async (values: any, context: any, options: any) => {
      const result = await base(values, context, options);
      return { ...result, errors: translate(result.errors, text) };
      // biome-ignore lint/suspicious/noExplicitAny: see above
    }) as Resolver<any, any, any>;
  }, [schema, t]);
}
