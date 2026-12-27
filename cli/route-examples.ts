/**
 * Routes the ready-made circuits and stores their copper in src/core/exampleRoutes.ts, so that the
 * samples open instantly. Run after changing exampleBoards.ts:
 *
 *   npm run examples:route            all circuits
 *   npm run examples:route -- <id>    one circuit
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { autoRouteProject } from '../src/core/autorouter';
import { fillCopperZones } from '../src/core/copperPour';
import { runDrc, runErc } from '../src/core/edaRules';
import { EXAMPLE_BOARDS, type ExampleId, createExampleBoard } from '../src/core/exampleBoards';
import { EXAMPLE_ROUTES } from '../src/core/exampleRoutes';
import { circlePoly, pointInIsland, polyPolyNearest } from '../src/core/geometry';
import { mmToNm, nmToMm } from '../src/core/library';
import { buildPcbModel } from '../src/core/pcbModel';
import type { BoardRoutes } from '../src/core/referenceBoard';
import type { PcbVia, ProjectGraph } from '../src/core/types';

const VIA_MM = 0.6;
const DRILL_MM = 0.3;
const PITCH_MM = 7;

const gndVia = (id: string, x: number, y: number): PcbVia => ({
  uuid: id, netName: 'GND', xNm: mmToNm(x), yNm: mmToNm(y), diameterNm: mmToNm(VIA_MM), drillNm: mmToNm(DRILL_MM), protection: 'tented',
});

/** Ties the ground pours of both sides together and leads heat out of exposed pads */
function stitchGround(p: ProjectGraph): ProjectGraph {
  const model = buildPcbModel(p);
  const fills = fillCopperZones(p, model).filter((z) => z.netName === 'GND');
  if (new Set(fills.map((z) => z.layer)).size < 2) return p;
  const inPour = (layer: string, x: number, y: number) => fills.some((z) => z.layer === layer && z.islands.some((i) => pointInIsland(x, y, i)));
  const ring = (x: number, y: number, r: number) => circlePoly(x, y, r);
  const vias: PcbVia[] = [...p.pcb.vias];
  const apart = (x: number, y: number, min: number) => vias.every((v) => Math.hypot(nmToMm(v.xNm) - x, nmToMm(v.yNm) - y) >= min);

  for (const pad of model.pads) {
    if (pad.netName !== 'GND' || pad.drillMm > 0 || Math.min(pad.w, pad.h) < 2.2 || pad.refdes.startsWith('J')) continue;
    const spots = (len: number) => (len > 3 ? [-1.1, 0, 1.1] : [-0.6, 0.6]);
    for (const dx of spots(pad.w)) {
      for (const dy of spots(pad.h)) {
        const [x, y] = [pad.x + dx, pad.y + dy];
        if (apart(x, y, 0.9) && ring(x, y, VIA_MM / 2 + 0.1).every((q) => inPour('B.Cu', q.x, q.y))) vias.push(gndVia(`thermal-${vias.length}`, x, y));
      }
    }
  }
  const [w, h] = [nmToMm(p.pcb.widthNm), nmToMm(p.pcb.heightNm)];
  const steps = (len: number) => Array.from({ length: Math.max(2, Math.round((len - 3) / PITCH_MM) + 1) }, (_, i, a = Math.max(1, Math.round((len - 3) / PITCH_MM))) => 1.5 + (i * (len - 3)) / a);
  for (const gx of steps(w)) {
    for (const gy of steps(h)) {
      // The nearest clear spot around the grid point
      const spot = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]
        .map(([dx, dy]) => [Number((gx + dx).toFixed(2)), Number((gy + dy).toFixed(2))])
        .find(([x, y]) => {
          const edge = ring(x, y, VIA_MM / 2 + 0.15);
          return (
            apart(x, y, 2.5) &&
            edge.every((q) => inPour('F.Cu', q.x, q.y) && inPour('B.Cu', q.x, q.y)) &&
            model.pads.every((a) => polyPolyNearest(a.poly, edge).dist > 0.25)
          );
        });
      if (spot) vias.push(gndVia(`stitch-${vias.length}`, spot[0], spot[1]));
    }
  }
  return { ...p, pcb: { ...p.pcb, vias } };
}

/** The attenuator is a transmission line: straight, ending inside the pads, with a via fence */
function rfLine(p: ProjectGraph): ProjectGraph {
  const line = (id: string, netName: string, a: number, b: number) => ({
    uuid: id, netName, layer: 'F.Cu' as const, widthNm: mmToNm(1.4), points: [{ xNm: mmToNm(a), yNm: mmToNm(9) }, { xNm: mmToNm(b), yNm: mmToNm(9) }],
  });
  const fence = [7.2, 9.2, 13.8, 16, 18.2, 22.8, 24.8].flatMap((x) => [[x, 7.4], [x, 10.6]]).concat([[12, 12], [20, 12]]);
  return {
    ...p,
    pcb: { ...p.pcb, tracks: [line('rf-1', 'RF_IN', 3.1, 14.55), line('rf-2', 'RF_OUT', 28.9, 17.45)], vias: fence.map(([x, y], i) => gndVia(`fence-${i}`, x, y)) },
  };
}

const mm = (nm: number) => Number(nmToMm(nm).toFixed(4));
const store: Record<string, BoardRoutes> = { ...EXAMPLE_ROUTES };
const wanted = process.argv.slice(2);
let bad = 0;
for (const id of Object.keys(EXAMPLE_BOARDS) as ExampleId[]) {
  if (wanted.length > 0 && !wanted.includes(id)) continue;
  const bare = createExampleBoard(id, { routed: false });
  const routed = id === 'rf-pad-10db' ? { project: rfLine(bare), failedNets: [] } : autoRouteProject(bare, { ripUpExisting: true, timeBudgetMs: 60_000 });
  const p = stitchGround(routed.project);
  const issues = [...runErc(p), ...runDrc(p)];
  console.log(`${id}: ${p.pcb.tracks.length} tracks, ${p.pcb.vias.length} vias, ${issues.length} findings${routed.failedNets.length ? `, open: ${routed.failedNets.join(' ')}` : ''}`);
  issues.slice(0, 8).forEach((i) => console.log(`   ${i.ruleId} ${i.messageEn ?? i.message} ${JSON.stringify(i.atMm ?? '')}`));
  bad += issues.length;
  store[id] = {
    tracks: p.pcb.tracks.map((t) => [t.netName, t.layer, mm(t.widthNm), ...t.points.flatMap((q) => [mm(q.xNm), mm(q.yNm)])]),
    vias: p.pcb.vias.map((v) => [v.netName, mm(v.xNm), mm(v.yNm), mm(v.diameterNm), mm(v.drillNm)]),
  };
}

const row = (a: Array<string | number>) => `[${a.map((v) => (typeof v === 'string' ? `'${v}'` : String(v))).join(', ')}]`;
const body = (Object.keys(EXAMPLE_BOARDS) as ExampleId[])
  .filter((id) => store[id])
  .map((id) => `  '${id}': {\n    tracks: [\n${store[id].tracks.map((t) => `      ${row(t)},\n`).join('')}    ],\n    vias: [\n${store[id].vias.map((v) => `      ${row(v)},\n`).join('')}    ],\n  },\n`)
  .join('');
fs.writeFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/core/exampleRoutes.ts'),
  `/** Copper of the ready-made circuits, written by \`npm run examples:route\`; edit \`exampleBoards.ts\` instead */\nimport type { BoardRoutes } from './referenceBoard';\n\nexport const EXAMPLE_ROUTES: Record<string, BoardRoutes> = {\n${body}};\n`
);
process.exitCode = bad > 0 ? 1 : 0;
