# ErgoAstra · Studio+ core

**English** | [简体中文](README.zh-CN.md)

> [!IMPORTANT]
> AI models wrote all current project documentation. Human editing and proofreading are still pending. The documentation may contain errors or omissions. Read it critically and verify key details before taking action. Human editors will revise and proofread the documents in stages.

> **RF performance:** It has not been verified that radio performance meets the intended requirements. No claims are made about range, latency, throughput or reliability.

[Project overview](https://github.com/c1od25/ErgoAstra) · [Protocol reference](https://github.com/zmkfirmware/zmk-studio-messages)

## Scope

Studio+ Core decodes protocol frames, validates physical layouts, imports keymaps and saves key bindings. The browser state store requires `window`. This repository excludes the graphical editor, RPC transport, downloadable images, fonts and brand assets.

## Modules

- [Frame decoder](js/studio-framing.js): escape reserved bytes, reassemble split chunks and discard oversized frames.
- [Physical layout](js/physical-layout.js): validate geometry before drawing.
- [Keymap import](js/keymap-json.js): compare bindings and resolve [behavior parameters](js/behavior-parameters.js).
- [Keymap storage](js/device-save.js): detect conflicting edits and write only the bindings that changed.

## Conflict detection and rollback

Before saving, the editor reads the current bindings from the device and compares them with the snapshot taken at the start of the edit. If another session has changed the bindings, the editor stops before the first write.

If a write fails while the device remains connected, the editor attempts to restore the previous bindings in reverse write order. A disconnect can leave some changes on the device.

## Attribution

Independent project. Thanks to [ZMK Studio](https://github.com/zmkfirmware/zmk-studio) and The ZMK Contributors. The `js/` extraction is distributed under [Apache-2.0](LICENSE-APACHE) with the upstream [NOTICE](NOTICE) preserved. Original documentation and packaging use [MIT](LICENSE). See [project credits](https://github.com/c1od25/ErgoAstra/blob/main/doc/CREDITS.md).

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)
