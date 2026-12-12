# BTL Patterns

Light patterns for WLED LED strips. Preview them on a virtual strip, check they're safe, download them, and share them with a link.

**Live page:** https://btlstudios.org/patterns/ (also at https://btltech1.github.io/btl-macropad/patterns/)

## What's here

| Folder | What it is |
| --- | --- |
| [`site/`](site) | The page itself, the pattern engine and the library. Published as is. |
| [`site/library/`](site/library) | The patterns, one `.btlfx` file each, listed in `index.json`. |
| [`tools/`](tools) | `btlfx-vet.mjs`: checks patterns from the command line. `build-index.mjs`: rebuilds the library list from the files (runs automatically on merge). |
| [`tests/`](tests) | Tests for the engine and the checker. |
| [`docs/FORMAT.md`](docs/FORMAT.md) | How to write a pattern: the file format and every helper. |

## Safety

Every pattern runs in a sandbox: it can't reach the internet, store anything or freeze the page. That part is a rule.

Each pattern is also checked for flashing, power use and speed. Flashing is a guideline: 3 flashes a second or fewer, with extra care for deep red, because fast flashing can trigger seizures. Patterns that flash faster are allowed, but they're marked **⚠ Flashing** and never start until you press Play. The same check runs on every pattern in this repo and on every submission.

## Play on your lights

A website can't reach devices on your home network, so patterns reach real lights through a [BTL Macropad](https://github.com/BTLtech1/btl-macropad). Its settings page has a **Patterns** section that opens this library in a frame (`?pad=1`). The pattern runs here, sealed off as usual, and each frame goes to the pad's page by `postMessage`. The pad's page sends it to the pad, and the pad sends it on to the WLED lights the way its light toy does. On the public site, **Play on my lights** opens the pad's page at the pattern (`http://<pad>/#patterns/p/<id>`).

## Add a pattern

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Run the checks

Needs Node 20 or newer.

```bash
node --test tests/btlfx.test.mjs     # tests
node tools/btlfx-vet.mjs              # check every pattern in the library
node tools/btlfx-vet.mjs my.btlfx     # check one file
```

## Related

- [BTL Macropad](https://github.com/BTLtech1/btl-macropad): a pad with dials and keys for WLED lights.
- Hosting the page on another website: [HOSTING.md](HOSTING.md).

## Licence

MIT, see [LICENSE](LICENSE).
