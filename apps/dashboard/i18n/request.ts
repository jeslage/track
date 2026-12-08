import { getRequestConfig } from "next-intl/server";
import { loadMessages } from "@/lib/messages";
import { currentLocale } from "@/lib/session";

export default getRequestConfig(async () => {
  const locale = await currentLocale();
  return { locale, messages: await loadMessages(locale) };
});
