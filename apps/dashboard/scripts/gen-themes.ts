// Writes app/themes.generated.css and public/favicons/<id>.svg from lib/themes.ts. Run: bun run themes (from apps/dashboard).
import { faviconSvg, THEMES, themeCss } from "../lib/themes";

await Bun.write(new URL("../app/themes.generated.css", import.meta.url), themeCss());
for (const t of THEMES) await Bun.write(new URL(`../public/favicons/${t.id}.svg`, import.meta.url), faviconSvg(t));
console.log(`wrote app/themes.generated.css and ${THEMES.length} favicons`);
