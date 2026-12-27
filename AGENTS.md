# AGENTS.md — HendeseLab EDA Engineering Contract

This document defines the architectural boundaries, invariants, and verification workflow for human engineers and AI coding agents contributing to **HendeseLab EDA** (see also `ARCHITECTURE.md`).

## 1. Repository Layer Boundaries

```
cli/hendeselab-cli.ts        # Headless CLI (validate, simulate, export-gerber, export-kicad)
electron/               # Desktop shell, file access, question before quitting
src/
├── core/               # Pure headless TypeScript domain layer (ZERO React/DOM imports)
│   ├── types.ts        # Canonical UUID ProjectGraph v1 schema & PCB/Schematic models
│   ├── library.ts      # Built-in symbol/footprint catalog, stackups, reference boards
│   ├── math.ts         # Deterministic MNA SPICE AC/Transient solver, RF S-parameters, Z0 solver
│   ├── netNames.ts     # Renaming nets on the schematic and the board; never write netName by hand in the UI
│   ├── edaRules.ts     # Netlist extraction, ERC/DRC engine, ECO diff/apply, Gerber/Excellon/KiCad exporters
│   ├── geometry.ts / pcbModel.ts / copperPour.ts / connectivity.ts # Exact copper shapes, zone filling, ratsnest
│   ├── drcGeometry.ts / erc.ts / pinTypes.ts / libraryAdvisories.ts # DRC-011…018, ERC-001…018
│   ├── autorouter.ts / neckdown.ts / liveDrc.ts # Rule-aware router and live conflict check while drawing
│   ├── gerber.ts / gerberParser.ts / camVerify.ts # Gerber X2 writer, reader, and netlist check on the written files
│   ├── kicadExport.ts / silkscreen.ts / strokeFont.ts # KiCad 7+ board, silkscreen strokes
│   ├── showcaseBoard.ts / pcbEngine.test.ts # USB-C / RS-485 reference board and engine tests
│   ├── exampleBoards.ts / referenceBoard.ts # Ready-made circuits as part tables and their builder; after a change run `npm run examples:route`
│   ├── schematicLabels.ts # Where reference and value of a part are written; used by the editor and the builder
│   ├── pcbLayers.ts / boardGraphics.ts / boardOutline.ts / assemblyDrawing.ts / boardNotes.ts # All board layers, drawings, Edge.Cuts profile
│   ├── pcbSelection.ts / schematicSelection.ts / pcbGrid.ts # Box selection, group moves, grid steps and overrides
│   ├── newProject.ts / projectFiles.ts # Empty project, file names, saved / changed state
│   ├── schematicBlocks.ts # Resizing blocks, free outlines and their handles
│   ├── polylineEdit.ts / trackEditing.ts / zoneEditing.ts # Pulling tracks, wires, vias and zone outlines; held points never move
│   ├── viaStitching.ts # Vias inside a zone, fence beside a track, sizes from the net class
│   ├── packageBodies.ts / export3d.ts # 3D bodies of the parts, GLB / STL / OBJ / WRL
│   ├── dxfImporter.ts  # ASCII DXF board outline & cutout parser + DXF exporter + DWG version guard
│   ├── pcbCadTools.ts  # Knife track split, meander length tuning, diff-pair router, IPC-7351 footprint wizard, design blocks
│   ├── services.ts     # Scoped DRC rule resolver, waiver fingerprinting, project migration & release packaging
│   ├── i18n.ts         # TR / EN localization tables
│   └── edaEngine.test.ts # Deterministic node:test verification suite
├── platform/           # Save folder (desktop, browser folder, download)
├── hooks/              # React state around the core, e.g. useProjectFiles.ts
└── components/         # React + Tailwind UI views (consumes core services only)
    ├── HomeWorkspace.tsx
    ├── SchematicStudio.tsx
    ├── PcbStudio.tsx
    ├── layout/         # Dock frame, Panels menu, toolbars; state lives in core/workspaceLayout.ts
    ├── pcb/            # PCB tool strips, Appearance panel, grid / shape / properties panels, drawings
    ├── PcbCadModals.tsx
    ├── SimulationStudio.tsx
    ├── RfStudio.tsx
    ├── ManufacturingStudio.tsx
    └── ...
```

### Non-Negotiable Invariants
1. **Pure Core (`src/core/`)**: Never import React, `window`, `document`, or browser-only globals inside `src/core/`. Every solver, parser, rule check, and exporter must remain deterministically testable via Node.js (`node:test`) and callable from `cli/hendeselab-cli.ts`.
2. **Single UUID ProjectGraph**: Schematic components, PCB footprints, tracks, vias, cutouts, keepout zones, and simulation models share one UUID-keyed `ProjectGraph`. Never duplicate electrical truth in UI-only state.
3. **Deterministic Engineering vs. Advisory Tools**: ERC, DRC, MNA SPICE, impedance synthesis, and DXF geometry parsing are strictly deterministic. Any future AI assistant features must remain read-only by default and present proposed changes as reviewable diffs.
4. **Physical & Manufacturing Fidelity**:
   - All PCB coordinates use integer nanometers (`xNm`, `yNm`) to prevent floating-point drift.
   - Custom DXF board outlines (`outlinePolygonMm`) and mechanical cutouts (`cutouts[]`) must propagate consistently to canvas rendering, `Edge.Cuts.gbr`, and `.kicad_pcb`.
   - Keepout zones (`keepoutZones[]`) are enforced by `DRC-007`.

## 2. Mandatory Verification Commands

Before concluding any task or opening a PR, run and verify all four checks:

```bash
# 1. Unit & golden regression tests (Node native runner via tsx)
npm test

# 2. TypeScript type-check & ESLint / lint check
npm run lint

# 3. Production Vite bundle check
npm run build

# 4. Headless CLI validation on reference boards
npm run cli -- validate preset:mcu
npm run cli -- validate preset:usb485
```

## 3. Adding New Features Checklist
- **Domain logic first**: Implement math/geometry/rule functions in `src/core/` with explicit TypeScript interfaces.
- **Add deterministic tests**: Add `node:test` assertions covering both happy-path and malformed/edge inputs in `src/core/edaEngine.test.ts`.
- **Wire UI cleanly**: Keep toolbars unclipped at `1440×900`, support both `tr` and `en`, and expose stable `data-testid` attributes for automated browser checks.
- **Record limitations**: If a proprietary binary format (e.g., encrypted binary `.dwg` AC10xx) cannot be decoded client-side without native CAD libraries, detect its header explicitly and provide actionable conversion instructions rather than failing silently.

## Projects and files

- `projectFingerprint()` decides whether a project differs from its file. Bookkeeping fields (`revision`, `updatedAt`, `auditLog`, `activeSheetId`) are left out; add new bookkeeping there, or every project looks unsaved.
- `projectStore()` picks the storage: the desktop bridge (`electron/projectFiles.cjs`), a folder of the browser, or a download. The desktop side accepts only paths in the save folder and files the user picked.
- Opening a file adds a project. It never replaces one with unsaved changes.

## Known limits of the PCB engine

- Library pin maps were compared with official KiCad libraries or manufacturer data only for the parts used in the samples and those listed in `libraryAdvisories.ts`. Parts raising `ERC-018` still need their pins or footprint corrected from the datasheet.
- The autorouter routes each net on its own. Differential pairs are not coupled or length-matched, and controlled impedance is not a routing goal.
- 3D bodies are simple shapes at data sheet size, not vendor models. STEP files can be neither read nor written, and copper pours are not drawn in 3D.
- Custom footprints and parts are kept in the application and are not embedded in the project file.
- Track corners are straight: there are no arcs, fillets or teardrops on copper. Parts turn in steps of 90°.
- Sheets are linked by global labels; hierarchical sheet pins do not exist. Buses are drawings and connect nothing.
- Exported KiCad zones carry their outline and rules; press `B` in KiCad to fill them.
- `camVerify.ts` proves that the written Gerber and drill files connect the same nets as the schematic. It does not replace the fabricator's own DFM check.
