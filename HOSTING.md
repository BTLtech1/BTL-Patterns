# Hosting BTL Patterns on a website

Notes for the website that shows the library (btlstudios.org/patterns, and the copy on the BTL Macropad install page).

## What to publish

Copy the **`site/`** folder as is (including `player.html` and `toys/`) to the path you want (for example `/patterns/`). Every link inside it is relative, so any path works.

```bash
git clone --depth 1 https://github.com/BTLtech1/BTL-Patterns patterns-src
cp -r patterns-src/site/. public/patterns/
```

`main` is the published version: every push and pull request runs the tests and the safety check on every pattern (see `.github/workflows/check.yml`).

## The only two files a host may replace

| File | What it's for |
| --- | --- |
| `theme.css` | Colours and font, as CSS variables. The list is in the file. Fonts must come from the same website. |
| `site.json` | The host's own home link in the footer, and the Submit service if there is one: `{"home": {"name": "BTL Studios", "url": "https://btlstudios.org/"}, "submit": {"url": "/api/patterns/submit"}}`. Use `{"home": null}` for no link. Only `https://` or same-site links are shown, and the submit URL must be on the same site (starts with `/`). |

Everything else stays as published. Changes to the page, the engine or the patterns go through this repo, so every copy of the library behaves the same and the safety rules exist in one place.

## Security rules the page needs

The page carries its own Content-Security-Policy (in `index.html`). Patterns run in a sandboxed Web Worker built from a blob, which needs:

- `script-src 'self' 'unsafe-eval' blob:` and `worker-src 'self' blob:`
- `connect-src 'self' https://api.github.com` (vote counts)

If the host adds its own CSP **header**, the browser applies both, so the header must allow the same things for `/patterns/`, or patterns won't play. Don't add `'unsafe-inline'` scripts or other sites; the page doesn't need them.

`.btlfx` files can be served as any type; the page fetches them as text.

## The Submit button (Cloudflare Worker)

- The Worker can parse a pattern and run the quick checks in `site/engine/btlfx-core.js` (`parse`, `staticCheck`, size limit). It's a plain script with `module.exports`, so a bundler such as Wrangler can `require` it. Import it from this repo; don't copy the rules into the Worker.
- The Worker **can't run** a pattern: Cloudflare Workers block `eval` and `new Function`. The full check (flashing, power, speed, freezing) runs on the pull request in GitHub Actions (`node tools/btlfx-vet.mjs`). So: Worker does the quick checks, opens a pull request, Actions runs the full check, BTL approves.
- The page sends `POST <submit url>` with JSON `{"pattern": "<the .btlfx text>"}`. The name, optional author and id are already written into the pattern's header (`setMeta`, `slugify` in the engine). Reply with JSON: `{"ok": true, "editLink": "https://..."}` (the private link for sending a new version later; optional) or `{"ok": false, "error": "a short sentence for the person"}`.
- Run `parse` on it and refuse anything with errors: that includes the name word filter (`badWords`) and the 32 KB limit. Flashing patterns are allowed (they're labelled), so don't refuse those.
- Library patterns also need a description (15+ characters) and 1 to `MAX_TAGS` tags, all from `TAGS` (both exported by the engine). The page asks for these; check them in the Worker too, or the pull request's check will fail.
- Pull requests from submissions add only the `.btlfx` file to `site/library/`. The library list is rebuilt automatically when BTL merges.
- The bot check (Cloudflare Turnstile) needs a change to the page and its CSP. When the Worker is ready, ask the coding side to add it; don't add scripts to the page yourself.
