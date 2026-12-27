/**
 * Geometric DRC rules evaluated on the exact copper model (DRC-011 … DRC-017).
 * Complements the clearance (DRC-010) and scoped-width rules in edaRules.ts.
 */
import { graphicBox, graphicPolys } from './boardGraphics';
import { resolveBoardProfile } from './boardOutline';
import { type FilledZone, POUR_MIN_THICKNESS_MM } from './copperPour';
import { itemsTouch } from './connectivity';
import {
  boxesNear,
  pointInPoly,
  polyBox,
  polyPolyNearest,
  polyToLoopNearest,
  polyTouchesIsland,
  circlePoly,
  rectPoly,
} from './geometry';
import { resolveFootprintDef } from './edaRules';
import { type CopperItem, type PcbModel, itemPolys, netKey } from './pcbModel';
import { resolveEffectiveConstraints } from './services';
import type { CopperLayer, ProjectGraph, RuleIssue } from './types';

/** Drill wall to drill wall; below this the web between holes breaks out */
export const MIN_HOLE_TO_HOLE_MM = 0.25;

const fmt = (x: number, y: number) => `${x.toFixed(1)}, ${y.toFixed(1)} mm`;

function itemLabel(it: CopperItem): string {
  if (it.kind === 'pad') return `${it.refdes}.${it.pinNumber}`;
  if (it.kind === 'track' && it.graphic) return 'Çizim (bakır)';
  return it.kind === 'via' ? `Via ${it.netName ?? ''}`.trim() : `${it.netName ?? '?'} yolu`;
}

export function evaluateGeometricDrc(
  project: ProjectGraph,
  model: PcbModel,
  zones: FilledZone[]
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const add = (
    ruleId: string,
    severity: RuleIssue['severity'],
    id: string,
    [message, messageEn]: [tr: string, en: string],
    x: number,
    y: number,
    layer: CopperLayer | undefined,
    targetUuid: string | undefined,
    label: string
  ) =>
    issues.push({
      id,
      ruleId,
      domain: 'DRC',
      severity,
      message,
      messageEn,
      location: `${label} (${fmt(x, y)}${layer ? ` · ${layer}` : ''})`,
      targetUuid,
      atMm: { x, y, layer },
    });

  const all: CopperItem[] = [...model.pads, ...model.tracks, ...model.vias];
  const fpById = new Map(project.pcb.footprints.map((f) => [f.uuid, f]));
  const isEdgeMounted = (fpUuid: string) => {
    const fp = fpById.get(fpUuid);
    return Boolean(
      fp &&
        resolveFootprintDef(fp.footprintId, project.pcb.customFootprints).edgeOverhang
    );
  };

  // ── DRC-011: copper to board edge / cutout ────────────────────────────────
  const loops = [model.outline, ...model.cutouts];
  const seenEdge = new Set<string>();
  for (const it of all) {
    if (it.kind === 'pad' && (!it.plated || isEdgeMounted(it.fpUuid))) continue;
    if (seenEdge.has(it.uuid)) continue;
    const req = resolveEffectiveConstraints(project, {
      netName: it.netName ?? undefined,
      layer: it.layers[0],
    }).minEdgeClearanceMm;
    let worst = { dist: Infinity, ax: 0, ay: 0 };
    let outside = false;
    for (const poly of itemPolys(it)) {
      if (!pointInPoly(poly[0].x, poly[0].y, model.outline)) outside = true;
      if (model.cutouts.some((c) => pointInPoly(poly[0].x, poly[0].y, c))) outside = true;
      for (const loop of loops) {
        const r = polyToLoopNearest(poly, loop);
        if (r.dist < worst.dist) worst = r;
      }
    }
    if (outside || worst.dist < req - 1e-3) {
      seenEdge.add(it.uuid);
      add(
        'DRC-011',
        'error',
        `drc-copper-edge-${it.uuid}`,
        [outside
          ? `${itemLabel(it)} bakırı kart sınırının dışında veya bir kesimin içinde.`
          : `${itemLabel(it)} bakırı kart kenarına çok yakın: ${worst.dist.toFixed(2)} mm < ${req.toFixed(2)} mm.`, outside
          ? `Copper of ${itemLabel(it)} is outside the board or inside a cutout.`
          : `Copper of ${itemLabel(it)} is too close to the board edge: ${worst.dist.toFixed(2)} mm < ${req.toFixed(2)} mm.`],
        worst.ax,
        worst.ay,
        it.layers[0],
        it.kind === 'pad' ? it.fpUuid : it.uuid,
        itemLabel(it)
      );
    }
  }

  // ── DRC-012: hole-to-hole web ─────────────────────────────────────────────
  const holes = [
    ...model.pads
      .filter((p) => p.drillMm > 0)
      .map((p) => {
        const sx = p.slotLenMm > p.drillMm && p.w >= p.h ? p.slotLenMm / 2 : p.drillMm / 2;
        const sy = p.slotLenMm > p.drillMm && p.h > p.w ? p.slotLenMm / 2 : p.drillMm / 2;
        const poly =
          p.slotLenMm > p.drillMm
            ? rectPoly(p.x - sx, p.y - sy, p.x + sx, p.y + sy)
            : circlePoly(p.x, p.y, p.drillMm / 2);
        return { id: p.uuid, target: p.fpUuid, fp: p.fpUuid, label: `${p.refdes}.${p.pinNumber}`, x: p.x, y: p.y, poly };
      }),
    ...model.vias.map((v) => ({
      id: v.uuid,
      target: v.uuid,
      fp: '',
      label: `Via ${v.netName ?? ''}`.trim(),
      x: v.x,
      y: v.y,
      poly: circlePoly(v.x, v.y, v.drillMm / 2),
    })),
  ].map((h) => ({ ...h, box: polyBox(h.poly) }));
  for (let i = 0; i < holes.length; i++) {
    for (let j = i + 1; j < holes.length; j++) {
      const a = holes[i];
      const b = holes[j];
      if (a.fp && a.fp === b.fp) continue; // library footprint is the authority
      if (!boxesNear(a.box, b.box, MIN_HOLE_TO_HOLE_MM)) continue;
      const d = polyPolyNearest(a.poly, b.poly).dist;
      if (d < MIN_HOLE_TO_HOLE_MM - 1e-3) {
        add(
          'DRC-012',
          'error',
          `drc-hole-${a.id}-${b.id}`,
          [`Delik-delik mesafesi yetersiz: ${a.label} ↔ ${b.label} arası ${d.toFixed(2)} mm < ${MIN_HOLE_TO_HOLE_MM.toFixed(2)} mm.`, `Holes too close: ${a.label} ↔ ${b.label} ${d.toFixed(2)} mm < ${MIN_HOLE_TO_HOLE_MM.toFixed(2)} mm.`],
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
          undefined,
          a.target,
          `${a.label} ↔ ${b.label}`
        );
      }
    }
  }

  // ── DRC-013: user silkscreen over solderable copper ───────────────────────
  for (const g of project.pcb.graphics ?? []) {
    if (g.layer !== 'F.SilkS' && g.layer !== 'B.SilkS') continue;
    const cu: CopperLayer = g.layer === 'F.SilkS' ? 'F.Cu' : 'B.Cu';
    const ink = graphicPolys(g);
    const inkBox = graphicBox(g);
    const hit = model.pads.find(
      (p) =>
        p.layers.includes(cu) &&
        boxesNear(p.box, inkBox) &&
        ink.some((poly) => polyPolyNearest(poly, p.poly).dist <= 1e-3)
    );
    if (hit) {
      add(
        'DRC-013',
        'warning',
        `drc-silk-${g.uuid}`,
        [`Serigrafi çizimi ${hit.refdes}.${hit.pinNumber} padinin üzerinden geçiyor (lehimlenebilirlik).`, `Silkscreen drawing crosses pad ${hit.refdes}.${hit.pinNumber} (solderability).`],
        hit.x,
        hit.y,
        cu,
        g.uuid,
        `${hit.refdes}.${hit.pinNumber}`
      );
    }
  }

  // ── DRC-010 for drawings on copper: text and logos are unconnected copper ─
  const drawn = model.tracks.filter((t) => t.graphic);
  const reportedGfx = new Set<string>();
  for (const d of drawn) {
    for (const o of all) {
      if ((o.kind === 'track' && o.graphic) || (o.kind === 'pad' && !o.plated)) continue;
      if (!o.layers.includes(d.layers[0]) || !boxesNear(d.box, o.box, 1)) continue;
      const id = `drc-clr-gfx-${d.uuid}-${o.uuid}`;
      if (reportedGfx.has(id)) continue;
      const req = resolveEffectiveConstraints(project, { netName: o.netName ?? undefined, layer: d.layers[0] }).minClearanceMm;
      let near = { dist: Infinity, ax: 0, ay: 0 };
      for (const a of d.polys) {
        for (const b of itemPolys(o)) {
          const n = polyPolyNearest(a, b);
          if (n.dist < near.dist) near = n;
        }
      }
      if (near.dist >= req - 2e-3) continue;
      reportedGfx.add(id);
      add(
        'DRC-010',
        'error',
        id,
        [`Bakır çizim ${itemLabel(o)} bakırına çok yakın (${d.layers[0]}): ${near.dist.toFixed(2)} mm < ${req.toFixed(2)} mm.`, `Copper drawing is too close to ${itemLabel(o)} (${d.layers[0]}): ${near.dist.toFixed(2)} mm < ${req.toFixed(2)} mm.`],
        near.ax,
        near.ay,
        d.layers[0],
        d.uuid,
        itemLabel(o)
      );
    }
  }

  // ── DRC-018: the board profile must be one closed, simple contour ─────────
  const edges = (project.pcb.graphics ?? []).filter((g) => g.layer === 'Edge.Cuts');
  if (edges.length > 0) {
    const profile = resolveBoardProfile(edges);
    if (!profile.outline && profile.problems.length === 0) {
      profile.problems.push({ kind: 'open', x: edges[0].x1Mm, y: edges[0].y1Mm, uuid: edges[0].uuid });
    }
    const TEXT: Record<(typeof profile.problems)[number]['kind'], [string, string]> = {
      open: ['Kart konturu kapalı değil: Edge.Cuts çiziminin ucu boşta.', 'Board profile is not closed: an Edge.Cuts end is loose.'],
      branch: ['Kart konturunda ikiden fazla çizgi aynı noktada birleşiyor.', 'More than two Edge.Cuts segments meet at one point.'],
      crossing: ['Kart konturu kendini kesiyor.', 'The board profile crosses itself.'],
      separate: ['Edge.Cuts üzerinde kartın dışında ayrı bir şekil var.', 'Edge.Cuts holds a separate shape outside the board.'],
    };
    profile.problems.forEach((p, k) =>
      add('DRC-018', 'error', `drc-profile-${p.kind}-${p.uuid}-${k}`, TEXT[p.kind], p.x, p.y, undefined, p.uuid, 'Edge.Cuts')
    );
  }

  // ── DRC-014: dangling track ends & single-layer vias ──────────────────────
  const zoneAt = (net: string, layer: CopperLayer, poly: ReturnType<typeof circlePoly>) =>
    zones.some(
      (z) =>
        z.layer === layer &&
        netKey(z.netName) === net &&
        z.islands.some((isl) => polyTouchesIsland(poly, isl))
    );
  for (const t of model.tracks) {
    if (t.graphic) continue;
    const net = netKey(t.netName);
    const ends = [t.points[0], t.points[t.points.length - 1]];
    ends.forEach((e, idx) => {
      const tip = circlePoly(e.x, e.y, t.widthMm / 2);
      const probe: CopperItem = {
        kind: 'via', uuid: '', netName: t.netName, layers: t.layers,
        x: e.x, y: e.y, diaMm: t.widthMm, drillMm: 0, poly: tip, box: polyBox(tip),
      };
      const connected =
        all.some((o) => o.uuid !== t.uuid && netKey(o.netName) === net && itemsTouch(probe, o)) ||
        zoneAt(net, t.layers[0], tip);
      if (!connected) {
        add(
          'DRC-014',
          'warning',
          `drc-dangling-${t.uuid}-${idx}`,
          [`${t.netName ?? '?'} yolunun ucu boşta kalıyor (anten etkisi / eksik bağlantı).`, `${t.netName ?? '?'} track has a dangling end (antenna / missing connection).`],
          e.x,
          e.y,
          t.layers[0],
          t.uuid,
          `${t.netName ?? '?'}`
        );
      }
    });
  }
  for (const v of model.vias) {
    const net = netKey(v.netName);
    const touching = new Set<CopperLayer>();
    for (const o of all) {
      if (o.uuid === v.uuid || netKey(o.netName) !== net || !itemsTouch(v, o)) continue;
      o.layers.forEach((l) => touching.add(l));
    }
    for (const l of model.layers) if (!touching.has(l) && zoneAt(net, l, v.poly)) touching.add(l);
    if (touching.size < 2) {
      add(
        'DRC-014',
        'warning',
        `drc-via-single-${v.uuid}`,
        [`${v.netName ?? '?'} via'sı ${touching.size === 0 ? 'hiçbir bakıra bağlı değil' : `yalnızca ${[...touching][0]} katmanına bağlı`}.`, `${v.netName ?? '?'} via is ${touching.size === 0 ? 'not connected to any copper' : `connected on ${[...touching][0]} only`}.`],
        v.x,
        v.y,
        undefined,
        v.uuid,
        `Via ${v.netName ?? ''}`
      );
    }
  }

  // ── DRC-015: starved thermals ─────────────────────────────────────────────
  // A through-hole pad may be fed from several layers, so spokes are summed per pad
  const fed = new Map<string, { c: FilledZone['padConnections'][number]; z: FilledZone; spokes: number }>();
  for (const z of zones) {
    if (z.islands.length === 0) continue; // reported once as an empty pour below
    for (const c of z.padConnections) {
      if (c.mode === 'none') continue;
      const e = fed.get(c.pad.uuid);
      if (e) e.spokes += c.spokes;
      else fed.set(c.pad.uuid, { c, z, spokes: c.spokes });
    }
  }
  for (const { c, z, spokes } of fed.values()) {
    // Fine-pitch pads carry little current and rarely have room for a second bridge
    const need = Math.min(c.pad.w, c.pad.h) < 1.2 ? 1 : Math.min(2, c.requestedSpokes);
    if (spokes >= need) continue;
    // Pads that also reach the net by track are electrically fine
    if (model.tracks.some((t) => netKey(t.netName) === netKey(z.netName) && itemsTouch(t, c.pad))) continue;
    add(
      'DRC-015',
      'warning',
      `drc-starved-${z.zone.uuid}-${c.pad.uuid}`,
      [`Yetersiz termal köprü: ${c.pad.refdes}.${c.pad.pinNumber} padi ${z.netName} dolgusuna toplam ${spokes}/${c.requestedSpokes} köprüyle bağlı.`, `Starved thermal: pad ${c.pad.refdes}.${c.pad.pinNumber} has only ${spokes}/${c.requestedSpokes} spokes into the ${z.netName} pour.`],
      c.pad.x,
      c.pad.y,
      z.layer,
      c.pad.fpUuid,
      `${c.pad.refdes}.${c.pad.pinNumber}`
    );
  }
  for (const z of zones) {
    if (z.islands.length === 0) {
      const c = polyBox(model.outline);
      add(
        'DRC-015',
        'warning',
        `drc-zone-empty-${z.zone.uuid}`,
        [`${z.layer} ${z.netName} dolgusu boş: bu ağın hiçbir pad, via veya yolu dolguya ulaşmıyor veya alanı daha öncelikli bir bölge kaplıyor (min. kalınlık ${POUR_MIN_THICKNESS_MM} mm).`, `${z.layer} ${z.netName} pour is empty: no pad, via or track of this net reaches it, or a higher-priority zone covers the area (min. thickness ${POUR_MIN_THICKNESS_MM} mm).`],
        (c.minX + c.maxX) / 2,
        (c.minY + c.maxY) / 2,
        z.layer,
        undefined,
        z.netName
      );
    }
  }

  // ── DRC-016: copper assigned to a net the schematic does not have ─────────
  const known = new Set(model.nets.map((n) => netKey(n.name)));
  const reported = new Set<string>();
  for (const it of [...model.tracks, ...model.vias]) {
    const k = netKey(it.netName);
    if (known.has(k) || reported.has(k)) continue;
    reported.add(k);
    const at = it.kind === 'via' ? { x: it.x, y: it.y } : it.points[0];
    add(
      'DRC-016',
      'warning',
      `drc-orphan-net-${k || 'none'}`,
      [`PCB'de "${it.netName ?? '(boş)'}" ağına ait bakır var, ama şematikte bu ağ yok (ECO gerekli olabilir).`, `The board has copper on net "${it.netName ?? '(none)'}", which is not in the schematic (an ECO may be needed).`],
      at.x,
      at.y,
      it.layers[0],
      it.uuid,
      it.netName ?? '(boş)'
    );
  }

  // ── DRC-017: plated-through pad annular ring ──────────────────────────────
  for (const p of model.pads) {
    if (p.drillMm <= 0 || !p.plated) continue;
    const slot = p.slotLenMm > p.drillMm ? p.slotLenMm : p.drillMm;
    const ring = Math.min(
      (Math.min(p.w, p.h) - p.drillMm) / 2,
      (Math.max(p.w, p.h) - slot) / 2
    );
    const req = resolveEffectiveConstraints(project, { netName: p.netName ?? undefined }).minAnnularRingMm;
    if (ring < req - 1e-3) {
      add(
        'DRC-017',
        'error',
        `drc-pad-ring-${p.uuid}`,
        [`${p.refdes}.${p.pinNumber} pad halkası ${ring.toFixed(2)} mm, en az ${req.toFixed(2)} mm olmalı.`, `${p.refdes}.${p.pinNumber} pad annular ring is ${ring.toFixed(2)} mm, minimum ${req.toFixed(2)} mm.`],
        p.x,
        p.y,
        undefined,
        p.fpUuid,
        `${p.refdes}.${p.pinNumber}`
      );
    }
  }

  return issues;
}
