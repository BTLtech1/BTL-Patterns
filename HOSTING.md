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
| `site.json` | The host's own home link in the footer, and its services if it has them: `{"home": {"name": "BTL Studios", "url": "https://btlstudios.org/"}, "submit": {"url": "/api/patterns/submit"}, "votes": {"list": "/api/patterns/votes", "vote": "/api/patterns/vote"}}`. Use `{"home": null}` for no link. Only `https://` or same-site links are shown, and the service URLs must be on the same site (start with `/`). Without them the page still works: no Send button (GitHub only), and the star is just a favourite on that device. |

Everything else stays as published. Changes to the page, the engine or the patterns go through this repo, so every copy of the library behaves the same and the safety rules exist in one place.

## Security rules the page needs

The page carries its own Content-Security-Policy (in `index.html`). Patterns run in a sandboxed Web Worker built from a blob, which needs:

- `script-src 'self' 'unsafe-eval' blob:` and `worker-src 'self' blob:`
- `connect-src 'self'` (the library, and the host's Submit and vote services)

If the host adds its own CSP **header**, the browser applies both, so the header must allow the same things for `/patterns/`, or patterns won't play. Don't add `'unsafe-inline'` scripts or other sites; the page doesn't need them.

`.btlfx` files can be served as any type; the page fetches them as text.

## The Submit button (Cloudflare Worker)

- The Worker can parse a pattern and run the quick checks in `site/engine/btlfx-core.js` (`parse`, `staticCheck`, size limit). It's a plain script with `module.exports`, so a bundler such as Wrangler can `require` it. Import it from this repo; don't copy the rules into the Worker.
- The Worker **can't run** a pattern: Cloudflare Workers block `eval` and `new Function`. The full check (flashing, power, speed, freezing) runs on the pull request in GitHub Actions (`node tools/btlfx-vet.mjs`). So: Worker does the quick checks, opens a pull request, Actions runs the full check, BTL approves.
- The page sends `POST <submit url>` with JSON `{"pattern": "<the .btlfx text>"}`. The name, optional author and id are already written into the pattern's header (`setMeta`, `slugify` in the engine). Reply with JSON: `{"ok": true, "editLink": "https://..."}` (the private link for sending a new version later; optional) or `{"ok": false, "error": "a short sentence for the person"}`.
- Run `parse` on it and refuse anything with errors: that includes the name word filter (`badWords`) and the 32 KB limit. Flashing patterns are allowed (they're labelled), so don't refuse those.
- Library patterns also need a description (15+ characters) and 1 to `MAX_TAGS` tags, all from `TAGS` (both exported by the engine). The page asks for these; check them in the Worker too, or the pull request's check will fail.
- Pull requests from submissions add only the `.btlfx` file to `site/library/`. The library list is rebuilt automatically when BTL merges.
- **New versions:** the first Send's `editLink` (`.../patterns/#/update/<id>/<token>`) opens the editor in update mode. The page takes the token out of the address bar, keeps it in memory only, keeps the id fixed, asks for a higher version, and sends `{"pattern": "<text>", "edit": "<token>"}`. Reply 403 if the token doesn't match the id, and 422 with `"Please raise the version number above X"` if the version didn't go up; the page shows `error` as it is.
- The bot check (Cloudflare Turnstile) needs a change to the page and its CSP. When the Worker is ready, ask the coding side to add it; don't add scripts to the page yourself.

## Votes

- `GET <votes.list>` → `{"ok": true, "votes": {"<library id>": <count>, ...}}`. The page reads it once per visit.
- `POST <votes.vote>` with `{"id": "<library id>", "device": "<random id>", "on": true|false}` → `{"ok": true, "id", "votes": <count>, "on"}`, or `{"ok": false, "error": "..."}` (429 when too many). The device id is 16-100 characters of `A-Z a-z 0-9 _ -`, made once per browser and kept in its storage.
- On the page, the ☆ on each pattern is both: a favourite on that device and, where the host takes votes, a vote. Un-starring takes the vote back. The count shows next to the star, and "Most votes" / "Crowd favourites" sort by it.

## For AI agents and search engines

`llms.txt` (in the site folder) tells AI agents what the library is and points them at
`library/catalog.txt` and `library/catalog.json`, which list every pattern and toy with what it looks like.
Agents look for `llms.txt` at a site's root, so a host that serves the library from a folder (such as
`/patterns/`) should add a line to its own root `llms.txt` pointing at `/patterns/llms.txt`.
The links inside those files use `https://btlstudios.org/patterns/`; a different host rebuilds them with
`node tools/build-index.mjs --site=https://example.org/patterns/`.
