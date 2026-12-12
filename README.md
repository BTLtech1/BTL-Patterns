# BTL Patterns

Light patterns for WLED LED strips. Preview them on a virtual strip, check they're safe, download them, and share them with a link.

**Live page:** https://btlstudios.org/patterns/ (also at https://btltech1.github.io/btl-macropad/patterns/)

## What's here

| Folder | What it is |
| --- | --- |
| [`site/`](site) | The page itself, the pattern engine and the library. Published as is. |
| [`site/library/`](site/library) | The patterns, one `.btlfx` file each, listed in `index.json`. |
| [`tools/`](tools) | `btlfx-vet.mjs`: checks patterns from the command line. |
| [`tests/`](tests) | Tests for the engine and the checker. |
| [`docs/FORMAT.md`](docs/FORMAT.md) | How to write a pattern: the file format and every helper. |

## Safety

Every pattern runs in a sandbox: it can't reach the internet, store anything or freeze the page. Before a pattern plays, it's checked for fast flashing (anything over 3 flashes a second is refused, because it can trigger seizures), for power use, and for speed. The same check runs on every pattern in this repo and on every submission.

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
