# Notes for AI coding assistants (and humans in a hurry)

BTL Patterns: a library of light patterns for WLED strips, a browser page that previews and safety-checks them, and the tools that vet submissions.

## Layout

- `site/` is exactly what gets published at `/patterns/` (see [HOSTING.md](HOSTING.md)). No build step.
  - `engine/btlfx-core.js`: format parser, static check, safety meter (flashing, power, speed). Shared by the page, the vetting tool and the Submit Worker. Plain JS, no dependencies, works in browsers, Node and bundlers.
  - `engine/btlfx-worker.js`, `engine/btlfx-host.js`: the sandbox (a Web Worker per pattern, with a frame watchdog).
  - `render/led-view.js`: the virtual LED strip. `app.js`: the page. `library/`: the patterns and `index.json`.
  - `theme.css`, `site.json`: the only files a hosting website may replace.
- `tools/btlfx-vet.mjs`: checks patterns in Node (worker threads + `vm`, with a time limit).
- `tests/`: `node --test tests/btlfx.test.mjs`.

## Before every commit

```bash
node --test tests/btlfx.test.mjs
node tools/btlfx-vet.mjs
```

Bump `APP_VERSION` in `site/app.js` for page changes and `VERSION` in `site/engine/btlfx-core.js` for engine changes.

## Rules

1. **Safety first.** Never loosen the flash limit (3 per second), the banned-word list or the sandbox without a clear reason written in the commit.
2. **Keep the page's CSP.** Patterns may only reach this site and `api.github.com`. Don't add CDNs, inline scripts or other sites.
3. **CI must never run untrusted code with secrets.** The check workflow uses `pull_request` (read-only, no secrets). Never switch it to `pull_request_target`.
4. **The format is public.** Patterns people already made must keep working. Add new helpers; don't change what existing ones do. Bump `FORMAT` only for a breaking change.
5. **User-facing text** (page, README): short sentences, no jargon.
6. The website (a separate private repo) treats this repo as read-only and replaces only `theme.css` and `site.json`.
