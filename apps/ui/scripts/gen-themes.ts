// Writes src/themes.generated.css and public/favicons/<id>.svg from @track/shared/themes. Run: bun run themes (from apps/ui).
import { faviconSvg, THEMES, themeCss } from "@track/shared/themes";

await Bun.write(new URL("../src/themes.generated.css", import.meta.url), themeCss());
for (const t of THEMES) await Bun.write(new URL(`../public/favicons/${t.id}.svg`, import.meta.url), faviconSvg(t));
console.log(`wrote src/themes.generated.css and ${THEMES.length} favicons`);
