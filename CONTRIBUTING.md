# Contributing

Thank you for helping. Issues and pull requests may be written in English or Turkish. *(Katkılarınızı Türkçe de yazabilirsiniz.)*

## Set up

```bash
git clone <your fork>
cd <folder>
npm install
npm run dev      # http://localhost:3000
```

Node.js 22.12 or newer. No API key is needed for development.

## Where things are

| You want to change | Look in |
|---|---|
| A rule check, solver, importer or output | `src/core/` with a test next to it |
| A symbol, footprint or part | `src/core/library*.ts` |
| The 3D body of a part | `src/core/packageBodies.ts` |
| A ready-made circuit | `src/core/exampleBoards.ts`, then `npm run examples:route` |
| The schematic or board editor | `src/components/SchematicStudio.tsx`, `src/components/PcbStudio.tsx` |
| Saving, opening, desktop files | `src/hooks/useProjectFiles.ts`, `src/platform/projectStore.ts`, `electron/` |
| Interface texts | `localizeText(lang, tr, en)` in place, or `src/core/i18n.ts` |

## Rules

1. `src/core/` stays free of React, the DOM and browser storage, so that every function runs under Node.
2. All changes to a project go through `commitProject` in `src/App.tsx`; that is what makes undo work.
3. Board coordinates are whole nanometres. Convert with `mmToNm` and `nmToMm`.
4. New fields in the project format are optional, so that older files still open.
5. Every visible text exists in Turkish and English. If you know only one of them, write it and say so in the pull request.
6. Take pin numbers and dimensions from the manufacturer's data sheet and name it in the pull request. Do not copy data whose licence does not allow it.
7. Never commit keys, personal data or project files of your employer.

[`AGENTS.md`](./AGENTS.md) has the complete list.

## Before you open a pull request

```bash
npm test
npm run lint
npm run build
npm run cli -- validate preset:mcu
npm run cli -- validate preset:usb485
```

The same checks run on every pull request. Add a test for new logic, keep a pull request to one topic, and attach a screenshot when the interface changes.

## Good first contributions

- Compare a library part with its data sheet; parts that raise `ERC-018` are known to need it.
- Add a footprint together with its 3D body.
- Complete a German, French, Spanish or Italian text.
- Build one of the ready-made circuits and report what you measured.

By contributing you agree that your work is published under the [MIT licence](./LICENSE).
