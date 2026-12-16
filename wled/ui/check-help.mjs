// Checks wled/ui/help against WLED's settings pages: every note must match a field on its page.
//   node wled/ui/check-help.mjs path/to/WLED/wled00/data
// Fields that WLED builds while the page runs are written in the page as name="LC${s}"; those placeholders count
// as one character or number here. Exits 1 (and says which) if a note matches nothing, so a WLED update that
// renames a setting is caught at build time instead of leaving its help out without anyone noticing.
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const data = process.argv[2];
if (!data) { console.error("give WLED's wled00/data folder"); process.exit(2); }
const helpDir = join(dirname(fileURLToPath(import.meta.url)), "help");
let bad = 0;
for (const f of readdirSync(helpDir).filter(f => f.endsWith(".js"))) {
	const page = f.replace(/\.js$/, "");
	const html = readFileSync(join(data, `settings_${page}.htm`), "utf8");
	const fill = s => s.replace(/\$\{[^}]*\}/g, "0").replace(/'\s*\+\s*\w+\s*\+\s*'/g, "0");
	const names = [...html.matchAll(/name=\\?["']([^"'\\]+)/g)].map(m => fill(m[1]));
	const ids = [...html.matchAll(/id=\\?["']([^"'\\]+)/g)].map(m => fill(m[1]));
	const ctx = {};
	vm.runInNewContext(readFileSync(join(helpDir, f), "utf8"), ctx);
	for (const [field] of ctx.BTL_HELP) {
		const byId = field[0] == "#";
		const re = new RegExp("^(?:" + (byId ? field.slice(1) : field) + ")$");
		if (!(byId ? ids : names).some(n => re.test(n))) { console.log(`settings_${page}.htm has no field for the help on "${field}"`); bad++; }
	}
	console.log(`${page}: ${ctx.BTL_HELP.length} notes checked`);
}
process.exit(bad ? 1 : 0);
