# HendeseLab EDA

[Türkçe](./README.tr.md)

An open-source application for designing electronic boards, from the schematic to the manufacturing files. It runs in the browser and as a Windows desktop app, and your projects stay on your own computer.

> **Status:** under active development. The ready-made circuits and the outputs pass the software checks, but they have not been verified on manufactured boards. Review the schematic, the footprints and the Gerber files yourself before ordering.

## Features

- **Schematic:** multiple sheets with title block, nets joined by name across sheets, connected dragging, editable net names, rectangular and free-form blocks, ERC with a pin type matrix.
- **PCB:** 2 to 8 copper layers, all technical layers, board outline on Edge.Cuts, interactive and automatic routing, real copper pours, geometric DRC, impedance calculator, DXF import.
- **Shaping copper:** pull tracks, vias and schematic wires onto a new place on the grid without losing connections; draw copper zones and edit their corners, edges, openings, fill and pad connection; via stitching and via fences for RF lines.
- **3D view:** bodies of all library parts drawn to size, export as GLB, STL, OBJ and WRL.
- **Simulation:** AC and transient analysis, parametric sweep, Smith chart, Touchstone files, stability factors.
- **Manufacturing:** Gerber X2, Excellon, BOM, pick and place, KiCad board export. The written files are read back and their connections compared with the schematic before release.
- **24 ready-made circuits** with design calculations on the sheet: ESP32-S3, USB-UART, LiPo charger, buck converter, 0–10 V ADC, 4–20 mA receiver, CAN, relays, motor driver and more.
- **Projects:** a default save folder, new / open / save / save as, and a question before unsaved work is closed.
- Interface in Turkish and English, with partial German, French, Spanish and Italian.

## Getting started

**Windows:** download [HendeseLab-EDA-Setup.exe](../../releases/latest/download/HendeseLab-EDA-Setup.exe) and double-click it. That one file is all you need: no Node.js, no administrator rights, no internet connection. It is not code-signed, so SmartScreen may warn.

**Browser, macOS, Linux or development:** you need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run dev      # http://localhost:3000
```

To build the installer yourself on Windows, run `npm run dist:win`.

AI commands and the Mouser search are optional and need a key in `.env`; see `.env.example`. Everything else works without a key. More detail, in Turkish: [`KURULUM.md`](./KURULUM.md).

## Contributing

Bug reports, parts, ready-made circuits and code are welcome. Start with [`CONTRIBUTING.md`](./CONTRIBUTING.md).

- Rules the code relies on and the required checks: [`AGENTS.md`](./AGENTS.md)
- Architecture and equations: [`ARCHITECTURE.md`](./ARCHITECTURE.md)
- Module map, in Turkish: [`DEVELOPER_GUIDE.md`](./DEVELOPER_GUIDE.md)
- Reporting a vulnerability: [`SECURITY.md`](./SECURITY.md)

## License

[MIT](./LICENSE)
