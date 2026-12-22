# ErgoAstra · Studio+ core

**English** | [简体中文](README.zh-CN.md)

> [!IMPORTANT]
> AI models wrote all current project documentation. Human editing and proofreading are still pending. The documentation may contain errors or omissions. Read it critically and verify key details before taking action. Human editors will revise and proofread the documents in stages.

> **RF performance:** It has not been verified that radio performance meets the intended requirements. No claims are made about range, latency, throughput or reliability.

[Project overview](https://github.com/c1od25/ErgoAstra) · [Protocol reference](https://github.com/zmkfirmware/zmk-studio-messages)

Suppose you import a keymap, then another session changes the keyboard. Should Save overwrite that change? The editor reads the device again, compares the binding values with the original snapshot and rejects stale drafts before the first write.

## Source guide

- [Frame decoder](js/studio-framing.js): escape reserved bytes, reassemble split chunks and discard oversized frames.
- [Physical layout](js/physical-layout.js): validate geometry before drawing.
- [Keymap import](js/keymap-json.js): compare bindings and resolve [behavior parameters](js/behavior-parameters.js).
- [Save path](js/device-save.js): compare live state, apply changed bindings and attempt rollback in reverse order while connected. Recovery can fail if the device disappears.

This is a standalone extraction of editor logic. The browser store expects `window`. The visual editor, RPC transport, downloadable images, fonts and brand assets are outside this distribution.

## Attribution

Independent project. Thanks to [ZMK Studio](https://github.com/zmkfirmware/zmk-studio) and The ZMK Contributors. The `js/` extraction is distributed under [Apache-2.0](LICENSE-APACHE) with the upstream [NOTICE](NOTICE) preserved. Original documentation and packaging use [MIT](LICENSE). See [project credits](https://github.com/c1od25/ErgoAstra/blob/main/CREDITS.md).

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)
