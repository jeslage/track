import type { VariantProps } from "class-variance-authority";
import type { buttonVariants } from "@/components/ui/button";

/** Look of a timer button, chosen by the caller: any `Button` size and variant. */
export type TimerButtonStyle = Pick<VariantProps<typeof buttonVariants>, "size" | "variant">;

/** Icon sizes (`icon`, `icon-sm`, …) show the icon only, every other size adds a label. */
export const isIconSize = (size: TimerButtonStyle["size"]) => !!size?.startsWith("icon");
