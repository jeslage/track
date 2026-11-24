import type { VariantProps } from "class-variance-authority";
import { type buttonVariants as ButtonVariants, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Button styling for a plain <Link>/<a> (real anchors, no role="button").
 * `buttonVariants` alone doesn't merge conflicting classes (e.g. `border-border` vs the base `border-transparent`),
 * which dropped the border of outline links; going through `cn` does.
 */
export function linkButton(options?: VariantProps<typeof ButtonVariants>, className?: string) {
  return cn(buttonVariants(options), className);
}
