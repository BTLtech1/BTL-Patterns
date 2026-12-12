# Adding a pattern

Thanks for making one! Every pattern in the library is checked by a computer and then by a person before it's added.

1. Make it on the **Make or check** page (https://btlstudios.org/patterns/#/make), or write a `.btlfx` file by hand. The format and every helper are in [docs/FORMAT.md](docs/FORMAT.md).
2. Make sure the page says it **passed**: no fast flashing, sensible power, fast enough to run.
3. Send it:
   - **Easiest:** press **Send to BTL for the library** on the pattern's page. It fills in a GitHub issue for you.
   - **As a pull request:** add your file to `site/library/`, add an entry to `site/library/index.json`, and open a pull request. The checks run on it automatically.

## Rules

- Your own work, or work you have permission to share.
- No fast flashing. Anything over 3 flashes a second is refused, because it can trigger seizures.
- Patterns may not reach the internet, store anything, or run forever. The page enforces this; the check refuses code that tries.
- By sending a pattern, you agree to share it under this repository's licence ([LICENSE](LICENSE)).

Toys for the BTL Macropad (C++ firmware) aren't added here. Those go to [btl-macropad](https://github.com/BTLtech1/btl-macropad) as a carefully reviewed pull request.
