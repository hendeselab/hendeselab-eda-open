# HendeseLab EDA — System Architecture & Multi-AI Engineering Blueprint

> **Purpose of this document:** Provide a single, authoritative architectural specification so any human engineer or AI coding agent (**Claude Code, Cursor, OpenAI Codex, Gemini, GitHub Copilot, Windsurf**) can onboard immediately, understand every physics & CAD invariant, and extend the platform without introducing regressions.

---

## 1. Architectural Vision & Non-Negotiable Invariants

HendeseLab EDA is a **local-first, deterministic, desktop-grade EDA workstation** built on **React 19 + TypeScript + Vite + Tailwind CSS v4 + Electron**. All engineering solvers run purely in TypeScript (`src/core/*`) with **zero external runtime servers or cloud locks**, enabling identical execution in both the browser and the packaged Windows `.exe` Electron binary.

### Core Engineering Invariants (DO NOT VIOLATE)
1. **Single Source of Truth (`ProjectGraph v1`):** Every studio (Schematic, PCB, SPICE Simulation, RF, Manufacturing) derives its views from one immutable `ProjectGraph` state tree stored in `src/App.tsx` (auto-persisted to `localStorage` and exportable as `.hleda.json`).
2. **Strict Physical vs. Simulation-Only Separation:**
   - Components carry `role: 'physical' | 'simulation-only'`.
   - `vac` (sources), `probe` (probes), and `gnd` (reference symbols) are `simulation-only`.
   - **Invariant:** `simulation-only` components MUST NEVER enter BOM (`generateBomRows`), Pick & Place (`generateCplCsv`), ECO diffs (`computeEcoDiff`), or PCB footprints.
3. **Nanometer Integer PCB Coordinates:**
   - All PCB positions, dimensions, track widths, clearances, and via drills are stored in **integer nanometers (`xNm`, `yNm`, `widthNm`)** (`1 mm = 1_000_000 nm`) to eliminate floating-point drift in DRC, Gerber RS-274X, Excellon drill, and `.kicad_pcb` exports.
   - Always use `mmToNm()` / `nmToMm()` from `src/core/library.ts`.
4. **Multi-Sheet Schematic Isolation + Global Net Linking:**
   - `ProjectGraph.components` and `ProjectGraph.wires` remain flat top-level arrays, with each item carrying an optional `sheetId?: string` (defaulting to `'sheet-1'` for 100% backwards compatibility with legacy `.hleda.json` / `.aitium.json` files).
   - **Invariant:** Geometric wire/pin snapping and T-junctions in `extractNets()` MUST be scoped per sheet (`"${sheetId}:${x},${y}"`) so identically placed symbols on different sheets never short-circuit.
   - **Invariant:** Explicit non-empty `wire.netName` labels (e.g., `GND`, `VIN`, `VOUT`, `VCC`) and all `gnd` symbols MUST union globally across ALL sheets.
5. **Pure, Headless `src/core/` Layer:**
   - Nothing inside `src/core/` may import React, DOM APIs, or browser globals (`window`, `document`, `localStorage`).
   - Every solver, rule checker, net extractor, and exporter MUST remain unit-testable directly under Node.js via `npm test` (`tsx --test src/core/edaEngine.test.ts`).
6. **Zero-Regression Desktop UI Constitution:**
   - Preserve `Plus Jakarta Sans` UI typography + `JetBrains Mono` (`tabular-nums`) for all engineering readouts.
   - Zero decorative telemetry or fake status cards. Every badge, meter, and coordinate readout must come from live `ProjectGraph` or solver outputs.
   - Toolbars must remain clean and unclipped at `1440×900` across both Dark (`Deep Navy #0B121F`) and Light (`Laboratuvar`) themes.

---

## 2. Repository Map & Module Responsibilities

```text
/
├── electron/
│   ├── main.cjs                 # Electron BrowserWindow lifecycle, security sandbox, native menu
│   ├── projectFiles.cjs         # Save folder and file access, limited to that folder and picked files
│   └── preload.cjs              # Sandboxed contextBridge (`window.hendeseDesktop`)
├── .github/workflows/
│   └── build-windows-exe.yml    # Builds the single Windows installer, tests it, publishes it on v* tags
├── electron-builder.yml         # Settings of the single Windows installer
├── vite.config.ts               # Vite config (`base: './'` when ELECTRON_BUILD=true)
├── package.json                 # Scripts (`dev`, `build`, `lint`, `test`, `dist:win`)
├── ARCHITECTURE.md              # This multi-AI engineering blueprint
├── README.md, CONTRIBUTING.md   # Introduction and contributor guide
└── src/
    ├── main.tsx                 # React 19 entry point
    ├── index.css                # Tailwind v4 + CSS custom properties (Dark / Light themes)
    ├── App.tsx                  # Root workstation shell, undo/redo history, ProjectGraph state
    ├── core/                    # PURE HEADLESS ENGINEERING KERNEL (Zero React / Zero DOM)
    │   ├── types.ts             # Canonical ProjectGraph v1, CopperLayer, Stackup, Sheet, Solver types
    │   ├── library.ts           # Symbols, footprints, 2/4/6L stackups, ISO sheets, reference circuits
    │   ├── math.ts              # Netlist extractor, MNA AC/Transient SPICE, RF Smith/Touchstone,
    │   │                        # Microstrip, IPC-2141 Stripline, Diff Pair & Inverse Width Synthesizer
    │   ├── edaRules.ts          # ERC, DRC, ECO diff/apply, Ratsnest, 45° routing geometry,
    │   │                        # Rubber-band drag + Ctrl-detach, BOM/CPL/Gerber/Excellon/KiCad export
    │   ├── pcbLayers.ts, boardGraphics.ts, boardOutline.ts, boardNotes.ts   # Layer table, drawings, Edge.Cuts profile
    │   ├── pcbSelection.ts, schematicSelection.ts, pcbGrid.ts               # Group editing in both editors, grid
    │   └── edaEngine.test.ts    # Automated Node.js unit test suite (node:test)
    └── components/              # INTERACTIVE STUDIO WORKSPACES
        ├── HendeseLogo.tsx      # Vector brand mark
        ├── SchematicStudio.tsx  # Multi-sheet ISO 5457 schematic canvas, rubber-band drag, net labels
        ├── PcbStudio.tsx        # 2/4/6-layer PCB CAD, 45° router, Impedance Synthesizer modal, 2D/3D
        ├── pcb/                 # Tool strips, Appearance panel, grid and board-shape panels, properties, drawings
        ├── SimulationStudio.tsx # 501-pt AC Bode + Transient step + Parametric sweep plots
        ├── RfStudio.tsx         # Interactive Smith Chart, Touchstone .s1p/.s2p, Rollett K/Δ/μ
        ├── ManufacturingStudio.tsx # Release gate, BOM/CPL tables, multi-layer Gerber/Drill/KiCad preview
        ├── LibraryProjectStudio.tsx # Component catalog, .hleda/.aitium import/export, architecture export
        ├── layout/              # Dock frame, edge tabs and flyouts, Panels menu, one-line toolbars, project and navigator panels
        ├── InspectorPanel.tsx   # Content of the Properties panel (component, sheet, board)
        └── BottomDock.tsx       # Content of the Messages panel: ERC, DRC, SPICE netlist, audit log
```

---

## 3. Canonical Data Model (`ProjectGraph v1`)

Defined in `src/core/types.ts`:

```ts
ProjectGraph
├── schemaVersion: 1
├── format: 'hleda-v1'
├── uuid: string
├── revision: number
├── name / description / updatedAt
├── sheet?: SchematicSheetConfig       // Legacy mirror of active sheet
├── sheets?: SchematicSheet[]          // Multi-sheet pages [{ id, name, size, orientation, company, date }]
├── activeSheetId?: string             // Currently displayed schematic sheet ID
├── components: SchematicComponent[]   // Flat list; each has uuid, refdes, value, x, y, rotation, role, sheetId?
├── wires: SchematicWire[]             // Flat list; each has uuid, netName, points[{x,y}], sheetId?
├── pcb: PcbBoard
│   ├── widthNm / heightNm / minTrackWidthNm / minClearanceNm (all integer nm)
│   ├── stackup: BoardStackup          // 2L / 4L / 6L preset with prepregHeightMm & layerStack[]
│   ├── gndPourEnabled?: boolean
│   ├── gndPourLayer?: CopperLayer     // 'F.Cu' | 'In1.Cu' | 'In2.Cu' | 'In3.Cu' | 'In4.Cu' | 'B.Cu'
│   ├── footprints: PcbFootprintInstance[]  // Linked 1:1 to physical components via uuid
│   ├── tracks: PcbTrack[]                  // Multi-layer copper polylines
│   └── vias: PcbVia[]                      // Through-hole vias
└── auditLog: AuditEntry[]
```

### Legacy Migration Contract
`parseProjectJson()` in `src/core/edaRules.ts` accepts both:
1. Native `hleda-v1` (`schemaVersion: 1`, `format: 'hleda-v1'`), and
2. Legacy `.aitium.json` (`schema_version: 1` with `{ r_ohm, c_farad }`), deterministically migrating R1/C1 into a valid `ProjectGraph v1`. Invalid schemas MUST throw an explicit error rather than silently corrupting state.

---

## 4. Physics & Engineering Solver Specifications (`src/core/math.ts`)

| Domain | Function(s) | Algorithm / Standard | Verification Target |
|---|---|---|---|
| **Net Extraction** | `extractNets(project)` | Disjoint-set Union-Find with sheet-scoped `(sheetId, x, y)` keys, segment T-junction detection, and cross-sheet global `netName` merging | Same `(x,y)` on Sheet 1 vs Sheet 2 isolated; shared `VOUT`/`GND` merged |
| **AC Frequency Sweep** | `runAcSimulation()` | Complex Modified Nodal Analysis (MNA) via Gaussian elimination with partial pivoting; 100 pts/decade (501 pts across 10 Hz – 1 MHz) | RC 1 kΩ / 100 nF: `fc = 1591.55 Hz ±1%`, magnitude error `≤ 0.1 dB` |
| **Transient Analysis** | `runTransientSimulation()` | Fixed-step Backward-Euler companion models for `C` (`G_eq = C/Δt`) and `L` (`R_eq = L/Δt`) | RC step response hits `63.2% ±1.5%` at `t = τ = RC` |
| **Microstrip Impedance** | `calculateMicrostrip()` | Hammerstad-Jensen closed-form `Z0`, `εr_eff`, `λg`, conductor & dielectric loss | FR-4 `h=1.6mm, W=3.0mm, εr=4.4` → `Z0 ≈ 50 Ω` |
| **Stripline Impedance** | `calculateStriplineZ0()` | IPC-2141 symmetric stripline `Z0 = (60/√εr) ln(4b / (0.67π(0.8W + t)))` | Inner layers (`In1.Cu`..`In4.Cu`) auto-select stripline topology |
| **Differential & Inverse Synthesis** | `calculateLayerImpedance()`, `synthesizeTrackWidthForImpedance()` | Edge-coupled microstrip & stripline `Zdiff` coupling equations + 48-iteration monotone binary search over `W ∈ [0.08, 8.0] mm`, plus `t_pd = 1000√εr_eff / 29.979` ps/cm | Hits `50 Ω`, `75 Ω`, `90 Ω USB`, `100 Ω ETH` within `±0.25 Ω` |
| **RF / Touchstone** | `parseTouchstone()`, `calculateRfLoadMetrics()` | Touchstone 1.x `.s1p`/`.s2p` (`RI`/`MA`/`DB`), reflection coefficient `Γ`, `VSWR`, `RL = -S11`, Rollett stability `K`, `|Δ|`, Edwards-Sinsky `μ` | Passive `RL > 0 dB`, `S11 < 0 dB`, `RL + S11 = 0` |

---

## 5. Interactive CAD Patterns (`src/core/edaRules.ts` & Studios)

1. **Rubber-Band Dragging vs. Ctrl-Detach:**
   - On `mousedown`, the studio captures an immutable `baseProject` drag-start snapshot.
   - On every `mousemove`, `moveSchItems()` in `schematicSelection.ts` (or `moveItems()` in `pcbSelection.ts`) computes the new geometry **purely from `baseProject`** so dragging never accumulates rounding error or ghost corners, and toggling `Ctrl` mid-drag cleanly switches between stretched and detached states in real time!
   - On `mouseup`, a single undo entry is pushed via `onCommitDragSnapshot(baseProject)`.
   - Both editors share the same gestures: left drag on empty space is a box selection (left to right = fully inside, right to left = touched), Shift adds, Ctrl removes, a drawing tool finishes on release when the pointer was dragged, the wheel zooms at the cursor, and mouse buttons 4 / 5 undo and redo.
   - `moveSchItems()` never breaks a connection: wires stretch up to the first point held by something that stays, and a pin or wire leaving a shared point gets a short joining wire (checked by random moves in `schematicSelection.test.ts`).
2. **Board Outline and Drawings (`boardOutline.ts`, `boardGraphics.ts`, `pcbLayers.ts`):**
   - The Edge.Cuts drawings are the source of the board shape. `syncBoardOutline()` chains them into one outer profile plus cutouts and derives `widthNm`, `heightNm`, `outlinePolygonMm` and `cutouts`. The profile's bounding box always starts at (0, 0); when an edit moves it, everything on the board is shifted and `outlineShiftMm` records by how much.
   - An open, branching or crossing profile keeps the last valid board and raises `DRC-018`.
   - Drawings may sit on any of the 27 technical layers or on copper. Copper drawings are handed to pour, DRC, connectivity and Gerber as copper; documentation layers are written to `documentation/*.gbr` in the release package.
   - Not covered: images on a layer, flipping the whole board view, user-defined layer names. Tables are exported to KiCad as lines and text.
3. **Grid (`pcbGrid.ts`):** steps from 0.001 mm to 100 mm, separate X / Y, movable origin, and per-object overrides. The schematic keeps its fixed pin grid so that pins always meet wires.
4. **Panel Layout (`workspaceLayout.ts`, `components/layout`):** every panel has a side (left, right, bottom) and a mode (pinned, tucked away at the edge, closed). The layout is one plain object, stored in the browser under `hendeselab_panel_layout_v1`; `parseLayout()` repairs damaged or older data. F4 and F11 only cover the panels for the session and never change the stored layout. The View panel and the PCB selection properties are rendered by `PcbStudio` into the docked panels through portals. Below 1024 px the side panels wait at the edge. Floating panels on a second window are not supported.
5. **Net names (`netNames.ts`):** `traceNets()` in `math.ts` returns every net with its wires, labels and power symbols; the text stored on a single wire is only a hint, so the UI always asks the trace. `renameNet()` is the only way to change a name: it edits all wires and labels of the net (or one branch) and `followNetNames()` carries tracks, vias, zones, net classes and rules along by comparing pins, which also covers automatic `NET_n` numbers that shift. Names are stored in capitals without spaces. A net named by a ground symbol cannot be renamed, and joining two nets has to be confirmed.
6. **Ready-made circuits (`exampleBoards.ts`):** each circuit is a list of framed blocks with one row per part (sheet place, board place, net of every pin). `referenceBoard.ts` turns it into a project: it joins facing pins, draws supply rails, adds ground and supply symbols where there is room, frames the blocks and picks the sheet size. `exampleRoutes.ts` holds the copper and is written by `npm run examples:route` (autorouter, ground stitching, thermal vias, ERC and DRC). Add a circuit by adding its table, its card in `circuitPrototypes.ts` and running that script. The tests compare the drawn netlist with the table, look for overlaps on the sheet and recompute the design values. The boards have not been built and measured; the 4–20 mA board has no reverse-polarity protection and the relay contacts are laid out for 30 VDC, not for mains.
5. **Multi-Layer PCB Routing (`2 / 4 / 6 Copper Layers`):**
   - `getActiveCopperLayers(stackup)` drives the toolbar layer bar, layer visibility drawer, SVG Z-order track rendering (`B.Cu → In4 → In3 → In2 → In1 → F.Cu`), mid-route `V` via layer cycling, `generateGerberCopper()`, and `generateKicadPcbSExpr()`.
   - `computeRouteSegment(start, end, posture, flipCorner)` implements KiCad-style 45° mitred corners (`/` flips corner direction), 90° orthogonal, and free-angle routing.
6. **ECO & Release Gate:**
   - `computeEcoDiff()` / `applyEcoToProject()` synchronizes physical schematic components across ALL sheets to `pcb.footprints` atomically while preserving existing footprint coordinates and tracks.
   - `generateReleaseManifest()` computes deterministic SHA-256 hashes over generated artifacts alongside ERC/DRC verification counts.

---

## 6. Desktop Packaging & CI/CD Architecture

- **Web Preview Mode:** `vite.config.ts` serves with `base: '/'` on port `3000`.
- **Electron Desktop Mode:** Setting `ELECTRON_BUILD=true` builds with `base: './'` so `electron/main.cjs` loads `dist/index.html` cleanly over `file://` without broken asset paths.
- **Security Hardening:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` in `electron/main.cjs`.
- **Windows installer:** `.github/workflows/build-windows-exe.yml` runs on `windows-latest` on every push to `main` and on `v*` tags. `npm run dist:win` emits one file, `installation/HendeseLab-EDA-Setup.exe`, which holds everything the app needs. `scripts/test-installer.mjs` then installs it without Node.js or internet in reach, starts it, saves a project, installs over it and removes it. A `v*` tag publishes the file on the Releases page.

---

## 7. Multi-AI Collaboration Protocol & Safe Extension Roadmap

### Mandatory Checklist for Any AI Agent Modifying This Codebase
1. **Read First:** Inspect `src/core/types.ts`, `src/core/library.ts`, and `src/core/edaEngine.test.ts` before changing any schema or solver.
2. **Keep Core Pure:** Add all new math, parsers, DRC/ERC rules, and exporters inside `src/core/` with **zero React imports**.
3. **Preserve Backwards Compatibility:** Any new `ProjectGraph` fields MUST be optional (`field?: T`) with safe defaults so existing saved projects in `localStorage` and `.hleda.json` files continue loading cleanly.
4. **Verify Before Finishing:**
   ```bash
   npm test       # Must pass 100% of unit tests in src/core/edaEngine.test.ts
   npm run lint   # Must pass TypeScript strict check with 0 errors
   npm run build  # Must emit clean Vite production bundle
   ```

### Recommended Next-Phase Extension Modules (Clean Plug-In Points)
| Module | Suggested Location | Integration Hook |
|---|---|---|
| **Nonlinear SPICE (ngspice-wasm / Newton-Raphson)** | `src/core/spiceWasm.ts` | Consume `generateSpiceNetlist(project)` and return `AcSimulationResult` / `TransientSimulationResult` |
| **Interactive Differential-Pair & Length-Tuning Meander Router** | `src/core/edaRules.ts`, `PcbStudio.tsx` | Pair `synthesizeTrackWidthForImpedance()` output `{ widthMm, spacingMm }` with parallel track generator + accordion trombone phase matcher |
| **True WebGL 3D PCB Viewer + STEP Export** | `src/components/Pcb3DViewer.tsx` | Mount inside `PcbStudio.tsx` when `view3d === true`, reading `project.pcb.stackup.layerStack`, `footprints`, `tracks`, and `vias` |
| **Native OS File Dialogs & Auto-Updater (Electron IPC)** | `electron/main.cjs`, `electron/preload.cjs` | Expose `window.hendeseDesktop.saveFile()` / `openFile()` and fall back to Blob download in web mode |
| **Push-and-Shove Routing** | `src/core/autorouter.ts`, `src/core/liveDrc.ts` | The rip-up A* autorouter exists; interactive shove and coupled differential pairs do not. Reuse `getPcbAnalysis(project)` for obstacles |

---

## 8. Formal 6-Layer Architecture & Typed Service Contracts (PRD Sections 17–20)

HendeseLab EDA enforces a strict layered separation so UI studios, Electron desktop builds, and the headless CLI share identical deterministic behavior:

| Layer | Directory / Files | Responsibility & Dependency Rule |
|---|---|---|
| **1. Presentation** | `src/components/*`, `src/App.tsx` | Interactive SVG/HTML CAD viewports, Command Palette (`Ctrl+K`), Inspector, Bottom Dock, i18n (`TR`/`EN`). May call Application/Engines; never duplicates physics/DRC math. |
| **2. Application Services** | `src/core/services.ts` | `CommandBus` (atomic transactions, stale-revision protection, 100-step undo/redo), Scoped `RuleEngine` (`board/layer/netclass/net` precedence + `explain()`), `RuleWaiver` fingerprinting, `DesignVariants` / `DNP`, and `Import Security Bounds`. |
| **3. Domain Model** | `src/core/types.ts`, `src/core/library.ts` | Canonical `ProjectGraph v1`, nanometer PCB geometry, 2/4/6/8-layer stackups (`F.Cu`, `In1.Cu`..`In6.Cu`, `B.Cu`), symbol/footprint catalog, Acceptance Boards A & B. |
| **4. Engineering Engines** | `src/core/math.ts`, `src/core/edaRules.ts` | Net extraction, ERC (`ERC-001`..`ERC-018`), scoped DRC (`DRC-001`..`DRC-018`), selective atomic ECO with pin-map warnings, AC/Transient MNA SPICE, RF Smith/Touchstone, Microstrip/Stripline impedance synthesizer. |
| **5. Export & Interop Adapters** | `src/core/edaRules.ts`, `cli/hendeselab-cli.ts` | RS-274X Gerber (`Copper 2/4/6/8L`, `F.Mask`, `B.Mask`, `F.SilkS`, `B.SilkS`, `Edge.Cuts`), Excellon Drill, DNP-aware BOM/CPL, `.kicad_pcb`, Section 14 structured Release Package (`fabrication/`, `assembly/`, `verification/`, `manifest.json`). |
| **6. Infrastructure** | `electron/*`, `vite.config.ts`, `package.json` | Electron sandbox (`contextIsolation: true`, `nodeIntegration: false`), LocalStorage persistence, Node.js CLI runner (`npm run cli`). |

### Security & Parser Bounds (`src/core/services.ts`)
- **Max Import Size:** `5 MB` (`MAX_IMPORT_BYTES`)
- **Max JSON Nesting Depth:** `32` (`MAX_JSON_DEPTH`)
- **Max Entities Per Project:** `10,000` (`MAX_ENTITIES_PER_PROJECT`)
- **Artifact Filename Sanitization:** `sanitizeArtifactFilename()` strips path traversal (`../`), null bytes, and reserved OS characters before emitting files in both browser downloads and headless CLI exports.

### Headless CLI (`cli/hendeselab-cli.ts`)
```bash
npm run cli -- inspect  preset:mcu
npm run cli -- validate preset:mcu
npm run cli -- export   preset:mcu --out ./release_out --variant var-cost-opt
```
Exit codes: `0` when 0 active (non-waived) ERC/DRC errors; `1` on validation or file errors; `2` on invalid CLI arguments.

---

## 9. Architecture Decision Records (ADRs)

### ADR-001: Hybrid Coordinate System (Schematic Grid vs. Integer Nanometer PCB)
- **Context:** Schematic editing relies on visual grid snapping (`10 px` / `100 mil`), whereas PCB fabrication requires micron-accurate track widths, clearances, drill diameters, and Gerber outputs without IEEE-754 rounding drift.
- **Decision:** Keep Schematic coordinates in grid units and store **all PCB geometry in integer nanometers (`1 mm = 1_000_000 nm`)** via `mmToNm()` / `nmToMm()`.
- **Trade-off:** Requires explicit unit conversion at the UI boundary (`PcbStudio.tsx`), but guarantees 100% deterministic DRC comparisons and Gerber/Excellon coordinates across OS/browser runtimes.

### ADR-002: Immutable CommandBus Transaction Kernel
- **Context:** Complex operations (multi-component rubber-band drags, selective ECO sync, variant edits, rule waivers) must be undoable cleanly without leaving half-mutated `ProjectGraph` states.
- **Decision:** Route state mutations through `CommandBus` (`src/core/services.ts`) with `baseRevision` stale-revision checking, atomic commit (`revision + 1`), deterministic `computeProjectSnapshotHash()`, and bounded 100-step undo/redo stacks.
- **Trade-off:** Structural cloning on commit uses slightly more memory for large boards, mitigated by immutable snapshots only on drag-commit rather than every pointer pixel.

### ADR-003: Pure TypeScript Core + Headless CLI Dual-Target Execution
- **Context:** Engineers and CI/CD pipelines need automated ERC/DRC verification and Gerber/BOM release packaging without launching Electron or a browser.
- **Decision:** Prohibit React/DOM/browser globals inside `src/core/*` and expose `cli/hendeselab-cli.ts` directly importing the exact same solver and exporter modules.
- **Trade-off:** Browser-only features (Blob downloads, Canvas PNG export) live strictly in `src/components/*`; all verification logic stays testable under `node:test`.

### ADR-004: Flat Multi-Sheet Graph with Sheet-Scoped Snapping & Global Net Labels
- **Context:** Multi-sheet schematics must isolate local `(x,y)` coordinates per page while allowing `GND`, `VCC`, and named signals (`USB_D+`, `RF_IN`) to connect across pages.
- **Decision:** Maintain flat `components[]` and `wires[]` arrays with optional `sheetId` (default `'sheet-1'`), scoping geometric union-find keys by `"${sheetId}:${x},${y}"` while globally unioning explicit `wire.netName` labels and `gnd` symbols.
- **Trade-off:** Simpler serialization and 100% backwards compatibility with single-sheet `.hleda.json` files; hierarchical multi-instance sheet reuse can layer on top via `parentSheetId`.

### ADR-005: Deterministic Scoped Rule Engine with Fingerprint-Bound Waivers
- **Context:** High-speed/RF nets (`RF_50OHM`, `USB_DIFF_90`) and power rails (`Power`) need distinct track width, clearance, and via policies without hardcoding exceptions into DRC.
- **Decision:** Implement `resolveEffectiveConstraints()` evaluating `board < layer < netclass < net` priority with explicit `explanation` rationale, paired with `RuleWaiver` records hashed via `computeTargetFingerprint()`. Modifying a waived component/track automatically invalidates its waiver.
- **Trade-off:** Slightly higher DRC evaluation cost per track/via, completely negligible (<5 ms) for boards up to 10,000 entities while delivering full auditability.

### ADR-006: Local-First Single-File `.hleda.json` + Structured Release Package
- **Context:** Hardware teams require full offline ownership, git-diffable design files, and standardized fab/assembly handoff folders.
- **Decision:** Persist designs locally in versioned `.hleda.json` (`schemaVersion: 1`) with strict import security bounds, and export structured Section 14 release trees (`fabrication/`, `assembly/`, `verification/`, `manifest.json`) with deterministic artifact hashes and release-gate status.
- **Trade-off:** No cloud lock-in or mandatory backend; team collaboration works directly over Git or local network shares.

