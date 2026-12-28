// The react-day-picker (date-fns) locale of each dashboard language, for the calendars. Safe in the browser.
import { de, enGB } from "react-day-picker/locale";

const LOCALES: Record<string, typeof enGB> = { en: enGB, de };

export const calendarLocale = (code: string) => LOCALES[code] ?? enGB;
