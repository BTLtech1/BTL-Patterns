# BTL Patterns

Light patterns for WLED LED strips. Preview them on a virtual strip, check they're safe, download them, and share them with a link.

**Live page:** https://btlstudios.org/patterns/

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

Each pattern is also checked for flashing. That's a guideline: 3 flashes a second or fewer, with extra care for deep red, because fast flashing can trigger seizures in people with photosensitive epilepsy. Patterns that flash faster are allowed, but they're marked **⚠ Flashing** and never start until you press Play. The same check runs on every pattern in this repo and on every submission.

The check also estimates how much power a pattern draws and how heavy it is to run. Those are for planning (sizing a power supply, picking a board), not safety.

## Play on your lights

A website can't reach devices on your home network, so patterns reach real lights through a [BTL Macropad](https://github.com/BTLtech1/btl-macropad). **Play on my lights** opens the pad's own page at the pattern (`http://<pad>/#patterns/p/<id>`, `/s/<code>` or a playlist `/l/<seconds>/<ids>`). That page loads [`site/player.html`](site/player.html) in a hidden frame: the pattern runs there, sealed off as usual, and each frame goes to the pad's page by `postMessage`, then to the pad, which sends it to the WLED lights the way its light toy does.

## Light toys

The **Toys** page shows the BTL Macropad's light toys, running the pad's own toy code built for the browser ([`toys/`](toys), `tools/build-toys.sh` makes `site/toys/toys.wasm` from btl-macropad's `toy_logic.h`). Play them with virtual dials; **Play on my lights** starts the toy on the pad (`#toy/<number>`), where it runs natively with the real dials.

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
