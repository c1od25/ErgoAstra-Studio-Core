# ErgoAstra · Studio+ core

> **RF performance:** It has not been verified that radio performance meets the intended requirements. No claims are made about range, latency, throughput or reliability.
>
> **射频性能：尚未验证射频性能是否符合预期。** 暂不对通信距离、时延、吞吐量或可靠性作出承诺。

[Project overview](https://github.com/c1od25/ErgoAstra) · [Protocol reference](https://github.com/zmkfirmware/zmk-studio-messages)

Suppose you import a keymap, then another session changes the keyboard. Should Save overwrite that change? The editor reads the device again, compares the binding values with the original snapshot and rejects stale drafts before the first write.

## Source guide

- [Frame decoder](js/studio-framing.js): escape reserved bytes, reassemble split chunks and discard oversized frames.
- [Physical layout](js/physical-layout.js): validate geometry before drawing.
- [Keymap import](js/keymap-json.js): compare bindings and resolve [behavior parameters](js/behavior-parameters.js).
- [Save path](js/device-save.js): compare live state, apply changed bindings and attempt rollback in reverse order while connected. Recovery can fail if the device disappears.

This is a standalone extraction of editor logic. The browser store expects `window`. The visual editor, RPC transport, downloadable images, fonts and brand assets are outside this distribution.

## 中文说明

本仓提供串口分帧、布局解析、键位导入及保存冲突处理。回滚依赖连接仍然有效。完整网页及固件不在此仓中。

## Attribution

Independent project. Thanks to [ZMK Studio](https://github.com/zmkfirmware/zmk-studio) and The ZMK Contributors. The `js/` extraction is distributed under [Apache-2.0](LICENSE-APACHE) with the upstream [NOTICE](NOTICE) preserved. Original documentation and packaging use [MIT](LICENSE). See [project credits](https://github.com/c1od25/ErgoAstra/blob/main/CREDITS.md).
