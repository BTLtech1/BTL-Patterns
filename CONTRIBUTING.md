# Adding a pattern

Thanks for making one! Every pattern in the library is checked automatically and then reviewed by BTL before it's added.

## Two ways to send one

**On the website (no account needed).** Open the **Make or check** page (https://btlstudios.org/patterns/#/make), paste your pattern or drop in the `.btlfx` file, then press **Send to BTL for the library**. Give it a name (BTL may tweak it) and, if you like, your name or nickname. Leave that blank to stay anonymous. Until the website's own Send button is live, this route opens a pre-filled GitHub issue instead.

**On GitHub yourself.** Fork this repo, add just your file as `site/library/<id>.btlfx` (the `id` from its header, for example `slow-breath.btlfx`), and open a pull request. That's all: the library list is updated automatically when it's merged. The checks run on your pull request and post a short report.

## Guidelines

- **Your own work**, or work you have permission to share.
- **Names stay friendly.** Names, authors, descriptions and setting labels can't contain slurs, hate symbols or swearing. There's an automatic filter, and BTL reviews everything.
- **Go easy on flashing.** Most people use these at home, so the guideline is 3 flashes a second or fewer, with extra care for deep red. DJ-style strobe effects are still accepted, and if you have something cool, please share it: patterns that flash faster aren't refused, they're marked **⚠ Flashing** and never start until someone presses Play. Where a pattern doesn't need the strobe, prefer short fades over hard snaps between bright and dark.
- **Rules the page enforces:** patterns can't reach the internet, store anything, or freeze. Code that tries is refused.
- By sending a pattern, you agree to share it under this repository's licence ([MIT](LICENSE)).

Toys for the BTL Macropad (C++ firmware) aren't added here. Those go to [btl-macropad](https://github.com/BTLtech1/btl-macropad) as a carefully reviewed pull request.
