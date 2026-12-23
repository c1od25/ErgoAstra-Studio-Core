# ErgoAstra · Studio+ Web

**English** | [简体中文](README.zh-CN.md) · [Third-party licenses](https://github.com/c1od25/ErgoAstra/blob/main/doc/THIRD_PARTY_LICENSES.md)

> [!IMPORTANT]
> AI models wrote all current project documentation. Human editing and proofreading are still pending. The documentation may contain errors or omissions. Read it critically and verify key details before taking action. Human editors will revise and proofread the documents in stages.

Test save conflicts and rollback with `npm test`. Run `./scripts/test.sh` at the repository root without hardware.

[Host tests](https://github.com/c1od25/ErgoAstra/blob/main/doc/TESTING.md) · [Architecture and dependencies](https://github.com/c1od25/ErgoAstra/blob/main/doc/ARCHITECTURE.md) · [AI-assisted development](https://github.com/c1od25/ErgoAstra/blob/main/doc/AI_DEVELOPMENT.md)

> **RF performance:** It has not been verified that radio performance meets the intended requirements. No claims are made about range, latency, throughput or reliability.

[Project overview](https://github.com/c1od25/ErgoAstra) · [Protocol reference](https://github.com/zmkfirmware/zmk-studio-messages)

## Scope

Studio+ includes the graphical editor, Web Serial client, layout validation, keymap import and saving. Browse About, Keys and Releases without a device. The public catalog is empty. Firmware images, desktop packaging and internal services are excluded.

## Run locally

Use Node.js 22.12+ and npm. From the repository root:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:4173/ or choose another port with `npm run dev -- --port 5174`. In desktop Chrome or Edge, connect a compatible USB receiver and check the serial port before granting access. Use only a trusted page: saving changes the device keymap. Some fonts may load from `fonts.gstatic.com`.

Stop the dev server, then run `npm run build` and `npm run preview`. Serve all of `dist/` at the site root, including `licenses/`. Remote Web Serial requires HTTPS. Vite preview is for local checks only.

## Modules

- [Frame decoder](js/studio-framing.js): escape reserved bytes, reassemble split chunks and discard oversized frames.
- [Physical layout](js/physical-layout.js): validate geometry before drawing.
- [Keymap import](js/keymap-json.js): compare bindings and resolve [behavior parameters](js/behavior-parameters.js).
- [Keymap storage](js/device-save.js): detect conflicting edits and write only the bindings that changed.

## Conflict detection and rollback

Before saving, the editor reads the current bindings from the device and compares them with the snapshot taken at the start of the edit. If another session has changed the bindings, the editor stops before the first write.

If a write fails while the device remains connected, the editor attempts to restore the previous bindings in reverse write order. A disconnect can leave some changes on the device.

## Attribution

The editor adapts [ZMK Studio](https://github.com/zmkfirmware/zmk-studio) under [Apache-2.0](LICENSE-APACHE) with [NOTICE](NOTICE). Original docs and packaging use [MIT](LICENSE). See [separate notices](public/licenses/ASSETS.md) for HID data, schemas, fonts and icons.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)
