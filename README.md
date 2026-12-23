# ErgoAstra · Studio+ Web

**English** | [简体中文](README.zh-CN.md) · [Third-party licenses](https://github.com/c1od25/ErgoAstra/blob/main/doc/THIRD_PARTY_LICENSES.md)

> [!IMPORTANT]
> This project’s documentation was written with AI assistance. Human editing and proofreading are still pending. The documentation may contain errors or omissions. Read it critically and verify key details before taking action. Human editors will revise and proofread the documents in stages.

> **RF performance:** It has not been verified that radio performance meets the intended requirements. No claims are made about range, latency, throughput or reliability.

[Project overview](https://github.com/c1od25/ErgoAstra) · [Protocol reference](https://github.com/zmkfirmware/zmk-studio-messages)

## Scope

Studio+ includes the graphical editor, Web Serial client, layout validation, keymap import and saving. Browse About, Keys and Releases without a device. The public catalog is empty. Firmware images, desktop packaging and internal services are excluded.

## Studio+ walkthrough

### Edit a key

Before editing, use **Export** in the upper right to back up the current keymap. Choose a layer on the left, select a position on the split keyboard above, then pick a key from the keyboard below. The legend distinguishes ordinary, selected and unsaved keys.

![Studio+ editor showing the Layer 0 split layout, key picker and import and export controls](images/keymap-editor.jpeg)

### Inspect a layout and key events

This layout places an arrow cluster and Enter between the two halves. Switch between BASE, FN, WIN-LOCK and DIR on the left. The ShowKey panel at the lower right lists key presses and releases with timestamps and plots actions per minute (APM).

![BASE layer with a separate arrow cluster and the ShowKey event list and APM graph](images/layout-showkey.jpeg)

### Assign an output switch

Select a key and choose **Output Selection** on the left. Assign the key to cycle through 2.4 GHz, USB and Bluetooth Low Energy (BLE), or to switch directly to one of those outputs.

![Output Selection on Layer 1 with a cycle option and three direct output choices](images/output-selection.jpeg)

### Adjust wireless settings

Set the idle time before sleep and choose a 2.4 GHz report rate. The example shows a 300-second timeout and a target of 1000 Hz. Actual report rates require separate measurement.

![Wireless settings with a 300-second timeout and 125, 250, 500 and 1000 Hz choices](images/wireless-settings.jpeg)

## Run locally

Use Node.js 22.12+ and npm. From the repository root:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:4173/ or choose another port with `npm run dev -- --port 5174`. In desktop Chrome or Edge, connect a compatible 2.4 GHz USB dongle and check the serial port before granting access. Use only a trusted page: saving changes the device configuration. Some fonts may load from `fonts.gstatic.com`.

Stop the dev server, then run `npm run build` and `npm run preview`. Serve all of `dist/` at the site root, including `licenses/`. Remote Web Serial requires HTTPS. Vite preview is for local checks only.

Run `./scripts/test.sh` or `npm test` at the repository root to test save conflicts and rollback without a keyboard.

## Modules

- [Frame decoder](js/studio-framing.js): escape reserved bytes, reassemble split chunks and discard oversized frames.
- [Physical layout](js/physical-layout.js): validate geometry before drawing.
- [Keymap import](js/keymap-json.js): compare bindings and resolve [behavior parameters](js/behavior-parameters.js).
- [Keymap storage](js/device-save.js): detect conflicting edits and write only the bindings that changed.

## Conflict detection and rollback

This sequence applies to imported keymaps. Direct edits and wireless settings follow separate save paths in [app.js](js/app.js).

```mermaid
sequenceDiagram
    participant S as Studio+
    participant D as Dongle
    S->>D: Read current keymap
    D-->>S: Current bindings
    alt Baseline changed
        S->>S: Report conflict without writing
    else Baseline matches
        S->>D: Write changed bindings only
        opt All writes succeeded
            S->>D: Save
        end
        opt Write or save failed while connected
            S->>D: Try restoring prior bindings in reverse order
        end
    end
```

| Imported keymap | [Save logic](js/device-save.js) |
|---|---|
| Device differs from the original snapshot | Stop before writing. |
| Snapshot matches | Write only changed bindings, then save. |
| Write or save fails | While the session is active, try to restore successful writes in reverse order. A disconnect can leave partial changes. |

## Attribution

The editor adapts [ZMK Studio](https://github.com/zmkfirmware/zmk-studio) under [Apache-2.0](LICENSE-APACHE) with [NOTICE](NOTICE). Original docs and packaging use [MIT](LICENSE). See [separate notices](public/licenses/ASSETS.md) for HID data, schemas, fonts and icons.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)
