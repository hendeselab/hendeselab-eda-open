#!/usr/bin/env node
/**
 * HendeseLab EDA — Headless CLI (PRD Section 17 & AI-02 / P1)
 *
 * Reuses pure domain & engine modules directly from `src/core/*` with zero React/DOM dependencies.
 *
 * Usage:
 *   npm run cli -- validate <project.hleda.json | preset:rc | preset:rf | preset:mcu | preset:usb485>
 *   npm run cli -- inspect  <project.hleda.json | preset:rc | preset:rf | preset:mcu | preset:usb485>
 *   npm run cli -- export   <project.hleda.json | preset:rc | preset:rf | preset:mcu | preset:usb485> --out <dir> [--variant <id>]
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  create50MhzRfFilterProject,
  createRcReferenceProject,
  createRlcMvpProject,
  createMcuControlBoardProject,
  getActiveCopperLayers,
  nmToMm,
} from '../src/core/library';
import {
  generateBomCsv,
  generateCplCsv,
  generateFabricationFiles,
  generateKicadPcbSExpr,
  generateReleaseManifest,
  parseProjectJson,
  runDrc,
  runErc,
} from '../src/core/edaRules';
import { verifyFabrication } from '../src/core/camVerify';
import { createUsbRs485NodeProject } from '../src/core/showcaseBoard';
import { generateSpiceNetlist } from '../src/core/math';
import {
  computeProjectSnapshotHash,
  getActiveVariant,
  getProjectNetClasses,
  getProjectRules,
  getProjectVariants,
  sanitizeArtifactFilename,
} from '../src/core/services';
import { CIRCUIT_PROTOTYPES, type PrototypeId, getPrototypeById } from '../src/core/circuitPrototypes';
import type { ProjectGraph } from '../src/core/types';

function loadProjectTarget(target: string): ProjectGraph {
  if (target === 'preset:rc') return createRcReferenceProject();
  if (target === 'preset:rlc') return createRlcMvpProject();
  if (target === 'preset:rf') return create50MhzRfFilterProject();
  if (target === 'preset:mcu') return createMcuControlBoardProject();
  if (target === 'preset:usb485') return createUsbRs485NodeProject();

  if (target.startsWith('preset:')) {
    const sample = getPrototypeById(target.slice('preset:'.length) as PrototypeId);
    if (sample) return sample.createProject();
    throw new Error(`Ornek bulunamadi: ${target}. Secenekler: ${CIRCUIT_PROTOTYPES.map((p) => p.id).join(', ')}`);
  }

  const resolved = path.resolve(process.cwd(), target);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Proje dosyasi bulunamadi: ${resolved}`);
  }
  const raw = fs.readFileSync(resolved, 'utf8');
  return parseProjectJson(raw, createRcReferenceProject).project;
}

function parseFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function printUsage(): void {
  const usage = [
    'HendeseLab EDA Headless CLI v1.0',
    '',
    'Commands:',
    '  validate <file.hleda.json | preset:rc | preset:rlc | preset:rf | preset:mcu | preset:usb485>',
    '  inspect  <file.hleda.json | preset:rc | preset:rlc | preset:rf | preset:mcu | preset:usb485>',
    '  export   <file.hleda.json | preset:rc | preset:rlc | preset:rf | preset:mcu | preset:usb485> --out <dir> [--variant <id>]',
    '',
    `Ready circuits (preset:<id>): ${CIRCUIT_PROTOTYPES.map((p) => p.id).join(', ')}`,
  ].join('\n');
  console.log(usage);
}

function main(): void {
  const args = process.argv.slice(2);
  const command = args[0];
  const target = args[1];

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    printUsage();
    process.exit(0);
  }

  if (!target) {
    console.error('Hata: Proje dosya yolu veya preset (preset:rc | preset:rlc | preset:rf | preset:mcu | preset:usb485) belirtilmelidir.');
    printUsage();
    process.exit(2);
  }

  try {
    const project = loadProjectTarget(target);

    if (command === 'inspect') {
      const activeCopper = getActiveCopperLayers(project.pcb.stackup);
      const summary = {
        schemaVersion: project.schemaVersion,
        format: project.format,
        uuid: project.uuid,
        name: project.name,
        revision: project.revision,
        snapshotHash: computeProjectSnapshotHash(project),
        sheets: (project.sheets ?? []).map((s) => ({ id: s.id, name: s.name, size: s.size })),
        components: {
          total: project.components.length,
          physical: project.components.filter((c) => c.role === 'physical').length,
          simulationOnly: project.components.filter((c) => c.role === 'simulation-only').length,
        },
        pcb: {
          boardSizeMm: [nmToMm(project.pcb.widthNm), nmToMm(project.pcb.heightNm)],
          copperLayers: activeCopper,
          stackupName: project.pcb.stackup.name,
          footprints: project.pcb.footprints.length,
          lockedFootprints: project.pcb.footprints.filter((f) => f.locked).length,
          tracks: project.pcb.tracks.length,
          vias: project.pcb.vias.length,
        },
        netClasses: getProjectNetClasses(project).map((nc) => nc.name),
        rulesCount: getProjectRules(project).length,
        variants: getProjectVariants(project).map((v) => ({ id: v.id, name: v.name })),
        activeVariant: getActiveVariant(project).id,
      };
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    }

    if (command === 'validate') {
      const erc = runErc(project);
      const drc = runDrc(project);
      const allIssues = [...erc, ...drc];
      const activeErcErrors = erc.filter((i) => i.severity === 'error' && !i.waived).length;
      const activeDrcErrors = drc.filter((i) => i.severity === 'error' && !i.waived).length;
      const activeWarnings = allIssues.filter((i) => i.severity === 'warning' && !i.waived).length;
      const waivedCount = allIssues.filter((i) => i.waived).length;

      const cam = verifyFabrication(project, generateFabricationFiles(project));
      const releaseReady = activeErcErrors === 0 && activeDrcErrors === 0 && cam.ok;

      const report = {
        project: project.name,
        revision: project.revision,
        snapshotHash: computeProjectSnapshotHash(project),
        releaseReady,
        summary: {
          ercErrors: activeErcErrors,
          drcErrors: activeDrcErrors,
          warnings: activeWarnings,
          waived: waivedCount,
        },
        cam: { ok: cam.ok, netsChecked: cam.netsChecked, padsChecked: cam.padsChecked, findings: cam.findings },
        issues: allIssues,
      };
      console.log(JSON.stringify(report, null, 2));
      process.exit(releaseReady ? 0 : 1);
    }

    if (command === 'export') {
      const outDirRaw = parseFlag(args, '--out') || './hendeselab-release';
      const variantId = parseFlag(args, '--variant') || project.activeVariantId;
      const outDir = path.resolve(process.cwd(), outDirRaw);
      const fabDir = path.join(outDir, 'fabrication');
      const asmDir = path.join(outDir, 'assembly');
      const verDir = path.join(outDir, 'verification');

      fs.mkdirSync(fabDir, { recursive: true });
      fs.mkdirSync(asmDir, { recursive: true });
      fs.mkdirSync(verDir, { recursive: true });

      const safeProject = sanitizeArtifactFilename(project.name, 'hendeselab_board');
      const writtenFiles: string[] = [];

      const writeArtifact = (dir: string, filename: string, content: string) => {
        const fullPath = path.join(dir, filename);
        fs.writeFileSync(fullPath, content, 'utf8');
        writtenFiles.push(path.relative(outDir, fullPath));
      };

      // 1. Fabrication (Gerber RS-274X + Excellon Drill + KiCad PCB)
      const fabFiles = generateFabricationFiles(project);
      for (const [name, content] of Object.entries(fabFiles)) {
        writeArtifact(fabDir, `${safeProject}-${path.basename(name)}`, content);
      }
      writeArtifact(fabDir, `${safeProject}.kicad_pcb`, generateKicadPcbSExpr(project));

      // 2. Assembly (BOM + Pick-and-Place CPL)
      writeArtifact(asmDir, `${safeProject}_BOM.csv`, generateBomCsv(project, variantId));
      writeArtifact(asmDir, `${safeProject}_CPL.csv`, generateCplCsv(project, variantId));

      // 3. Verification (SPICE netlist + ERC/DRC JSON)
      const erc = runErc(project);
      const drc = runDrc(project);
      const cam = verifyFabrication(project, fabFiles);
      writeArtifact(verDir, `${safeProject}.cir`, generateSpiceNetlist(project));
      writeArtifact(
        verDir,
        'erc_drc_report.json',
        JSON.stringify({ erc, drc, cam: { ok: cam.ok, findings: cam.findings } }, null, 2),
      );

      // 4. Root Release Manifest (Section 14)
      const manifest = generateReleaseManifest(project, variantId);
      writeArtifact(outDir, 'manifest.json', manifest);

      console.log(
        JSON.stringify(
          {
            ok: cam.ok,
            outDir,
            project: project.name,
            variant: getActiveVariant(project, variantId).name,
            filesCount: writtenFiles.length,
            files: writtenFiles,
          },
          null,
          2,
        ),
      );
      process.exit(cam.ok ? 0 : 1);
    }

    console.error(`Bilinmeyen komut: ${command}`);
    printUsage();
    process.exit(2);
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }, null, 2));
    process.exit(1);
  }
}

main();
