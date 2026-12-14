# Contributing to lavaduct

## Reporting a bug

[Open an issue](https://github.com/Wodiom/Lavaduct/issues/new/choose) with your lavaduct version (`lavaduct --version`), your OS and Firefox version (`lavaduct --doctor` lists them), the extension (a Chrome Web Store link, or attach the `.crx` or `.zip`), the exact command you ran and its output.

For an add-on that converts but misbehaves in Firefox, a `--debug` build helps: convert with `--debug`, reproduce the problem, then paste what `lavaduct --logs <name or ID>` prints. Don't ship a `--debug` build.

## Pull requests

Pull requests that fix bugs are welcome. Keep each one to a single fix and add a regression test in `test/` that fails without it. Write general code: a fix for one extension has to be gated on the behavior it detects, never on the extension's name or ID, because every line runs in every converted add-on. For larger changes or new features, open an issue first so we can talk about it.

The [wiki](https://github.com/Wodiom/Lavaduct/wiki) explains how the conversion, the runtime shim and the install routes work, and why the odd-looking parts are there. Check it before changing them.

## License

lavaduct is licensed under the PolyForm Shield License 1.0.0. By sending a pull request you agree that your contribution is licensed under the same terms. See [LICENSE](LICENSE).
