/**
 * Electrical Rules Check. Every rule works on the extracted netlist plus the
 * resolved pin types, never on drawing position alone, and reports a schematic
 * location so the editor can mark and zoom to it.
 *
 *  ERC-001 no ground reference          ERC-010 two names shorted together
 *  ERC-002 duplicate RefDes             ERC-011 same name on separate nets
 *  ERC-003 floating pin                 ERC-012 dangling wire end
 *  ERC-004 missing footprint            ERC-013 label not on a wire or pin
 *  ERC-005 invalid passive value        ERC-014 misplaced no-connect flag
 *  ERC-006 shorted source               ERC-015 names differ only by case
 *  ERC-007 pin type conflict            ERC-016 symbol pin has no footprint pad
 *  ERC-008 empty RefDes                 ERC-017 open-drain bus without pull-up
 *  ERC-009 unpowered supply / undriven input  ERC-018 library part does not match the device
 */
import { resolveFootprintDef } from './edaRules';
import { LIBRARY_ADVISORIES } from './libraryAdvisories';
import { DEFAULT_SHEET_ID, getComponentDef, getItemSheetId, getProjectSheets } from './library';
import { extractNets, getComponentPinWorldPos, parseEngineeringValue } from './math';
import { PIN_TYPE_LABEL, type ResolvedPinType, pinConflict, resolvePinType } from './pinTypes';
import { applyWaiversToIssues } from './services';
import type {
  ComponentDefinition,
  ExtractedNet,
  ProjectGraph,
  RuleIssue,
  SchematicComponent,
} from './types';

interface NetPin {
  comp: SchematicComponent;
  def: ComponentDefinition;
  number: string;
  name: string;
  type: ResolvedPinType;
  x: number;
  y: number;
  sheetId: string;
}

interface ErcNet {
  net: ExtractedNet;
  pins: NetPin[];
}

const GROUND_NET = /^(0|[ADP]?GND\w*|VSS\w*|EARTH|CHASSIS)$/i;
const RAIL_NET = /^(\+|V(CC|DD|BUS|BAT|IN|REF|SYS)|\d+V\d*|\d+V$)/i;

/** Two-terminal parts through which a supply still counts as present downstream */
function isPowerPath(comp: SchematicComponent, def: ComponentDefinition): boolean {
  switch (def.symbol) {
    case 'inductor':
    case 'ferrite':
    case 'fuse':
    case 'diode':
    case 'switch':
    case 'relay':
      return true;
    case 'resistor': {
      // Shunts and zero-ohm links; anything larger is a bias resistor, not a supply
      const r = parseEngineeringValue(comp.value);
      return /^0+$|^0r$/i.test(comp.value.trim()) || (Number.isFinite(r) && r <= 10);
    }
    default:
      return false;
  }
}

const isMosfet = (def: ComponentDefinition) => def.symbol === 'pmos' || def.symbol === 'nmos';

export function runErc(project: ProjectGraph): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const nets = extractNets(project);
  const compById = new Map(project.components.map((c) => [c.uuid, c]));

  const add = (
    ruleId: string,
    severity: RuleIssue['severity'],
    id: string,
    tr: string,
    en: string,
    location: string,
    extra?: Pick<RuleIssue, 'targetUuid' | 'atGrid'>
  ) => issues.push({ id, ruleId, domain: 'ERC', severity, message: tr, messageEn: en, location, ...extra });

  const ercNets: ErcNet[] = nets.map((net) => ({
    net,
    pins: net.pins.flatMap((p): NetPin[] => {
      const comp = compById.get(p.componentUuid);
      if (!comp) return [];
      const def = getComponentDef(comp.definitionId);
      const pin = def.pins.find((d) => d.number === p.pinNumber);
      if (!pin) return [];
      const pos = getComponentPinWorldPos(comp, pin.dx, pin.dy);
      return [
        {
          comp,
          def,
          number: pin.number,
          name: pin.name,
          type: resolvePinType(def, pin),
          x: pos.x,
          y: pos.y,
          sheetId: getItemSheetId(comp, DEFAULT_SHEET_ID),
        },
      ];
    }),
  }));
  const at = (p: NetPin) => ({
    targetUuid: p.comp.uuid,
    atGrid: { x: p.x, y: p.y, sheetId: p.sheetId },
  });
  const pinLabel = (p: NetPin) => `${p.comp.refdes}.${p.number} (${p.name})`;

  // ── ERC-001: ground reference ─────────────────────────────────────────────
  if (project.components.length > 0 || project.wires.length > 0 || nets.length === 0) {
    if (!project.components.some((c) => c.definitionId === 'gnd')) {
      add(
        'ERC-001',
        'error',
        'erc-no-gnd',
        'Devrede toprak (GND / Node 0) referansı eksik.',
        'The schematic has no ground (GND / node 0) reference.',
        'Şematik Genel'
      );
    }
  }

  // ── ERC-008 / ERC-002: reference designators ──────────────────────────────
  const byRef = new Map<string, SchematicComponent[]>();
  for (const c of project.components) {
    const ref = (c.refdes ?? '').trim();
    const here = { x: c.x, y: c.y, sheetId: getItemSheetId(c, DEFAULT_SHEET_ID) };
    if (!ref) {
      add(
        'ERC-008',
        'error',
        `erc-empty-ref-${c.uuid}`,
        `Bileşen referans tasarım kodu (RefDes) boş bırakılamaz (${c.definitionId}).`,
        `Component has an empty reference designator (${c.definitionId}).`,
        c.uuid,
        { targetUuid: c.uuid, atGrid: here }
      );
      continue;
    }
    byRef.set(ref, [...(byRef.get(ref) ?? []), c]);
  }
  for (const [ref, comps] of byRef) {
    if (comps.length < 2) continue;
    const dup = comps[1];
    add(
      'ERC-002',
      'error',
      `erc-dup-${ref}`,
      `Çift referans tasarım kodu (RefDes) tespit edildi: ${ref} (${comps.length} adet).`,
      `Duplicate reference designator: ${ref} (${comps.length} parts).`,
      ref,
      { targetUuid: dup.uuid, atGrid: { x: dup.x, y: dup.y, sheetId: getItemSheetId(dup, DEFAULT_SHEET_ID) } }
    );
  }

  // ── ERC-003 / ERC-014: floating pins and no-connect flags ─────────────────
  const gridKey = (sheetId: string, x: number, y: number) => `${sheetId}:${x},${y}`;
  const flags = (project.annotations ?? []).filter((a) => a.type === 'no-connect');
  const flagKeys = new Set(
    flags.map((a) => gridKey(getItemSheetId(a, DEFAULT_SHEET_ID), a.x, a.y))
  );
  const pinKeys = new Map<string, number>();
  for (const { pins } of ercNets) {
    for (const p of pins) {
      const key = gridKey(p.sheetId, p.x, p.y);
      pinKeys.set(key, Math.max(pinKeys.get(key) ?? 0, pins.length));
      if (pins.length >= 2 || flagKeys.has(key) || p.type === 'no_connect') continue;
      add(
        'ERC-003',
        p.def.symbol === 'gnd' ? 'warning' : 'error',
        `erc-float-${p.comp.uuid}-${p.number}`,
        `Bağlantısız (yüzer) pin: ${p.comp.refdes} Pin ${p.number} (${p.name}).`,
        `Unconnected pin: ${p.comp.refdes} pin ${p.number} (${p.name}).`,
        `${p.comp.refdes}.${p.number}`,
        at(p)
      );
    }
  }
  for (const f of flags) {
    const sheetId = getItemSheetId(f, DEFAULT_SHEET_ID);
    const degree = pinKeys.get(gridKey(sheetId, f.x, f.y));
    if (degree === 1) continue;
    add(
      'ERC-014',
      'warning',
      `erc-nc-${f.uuid}`,
      degree === undefined
        ? 'Bağlantısız (×) işareti hiçbir pinin üzerinde değil.'
        : 'Bağlantısız (×) işareti, bağlı bir pinin üzerinde duruyor.',
      degree === undefined
        ? 'No-connect flag is not placed on a pin.'
        : 'No-connect flag sits on a pin that is connected.',
      `(${f.x}, ${f.y})`,
      { atGrid: { x: f.x, y: f.y, sheetId } }
    );
  }

  // ── Per component: ERC-004, ERC-005, ERC-006, ERC-016 ─────────────────────
  for (const comp of project.components) {
    const def = getComponentDef(comp.definitionId);
    const here = {
      targetUuid: comp.uuid,
      atGrid: { x: comp.x, y: comp.y, sheetId: getItemSheetId(comp, DEFAULT_SHEET_ID) },
    };
    if (comp.role === 'physical' && !comp.footprintId) {
      add(
        'ERC-004',
        'error',
        `erc-nofp-${comp.uuid}`,
        `Fiziksel bileşen ${comp.refdes} için PCB footprint atanmamış.`,
        `Physical part ${comp.refdes} has no PCB footprint assigned.`,
        comp.refdes,
        here
      );
    }
    if (comp.role === 'physical' && comp.footprintId) {
      const pads = new Set(
        resolveFootprintDef(comp.footprintId, project.pcb.customFootprints).pads.map((p) => p.pinNumber)
      );
      const missing = def.pins.filter((p) => !pads.has(p.number));
      if (missing.length > 0) {
        const list = missing.map((p) => `${p.number} (${p.name})`).join(', ');
        add(
          'ERC-016',
          'error',
          `erc-pinmap-${comp.uuid}`,
          `${comp.refdes}: sembol pini ${list} için ${comp.footprintId} ayak izinde pad yok.`,
          `${comp.refdes}: symbol pin ${list} has no pad in footprint ${comp.footprintId}.`,
          comp.refdes,
          here
        );
      }
    }
    const advisory = comp.role === 'physical' ? LIBRARY_ADVISORIES[def.id] : undefined;
    if (advisory) {
      add(
        'ERC-018',
        advisory.severity,
        `erc-advisory-${comp.uuid}`,
        `${comp.refdes}: ${advisory.tr} Üretimden önce datasheet ile düzeltin.`,
        `${comp.refdes}: ${advisory.en} Correct it from the data sheet before manufacturing.`,
        comp.refdes,
        here
      );
    }
    if (['resistor', 'capacitor', 'cap_pol', 'inductor'].includes(def.symbol)) {
      const parsed = parseEngineeringValue(comp.value);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        add(
          'ERC-005',
          'error',
          `erc-val-${comp.uuid}`,
          `${comp.refdes} için geçersiz veya sıfır bileşen değeri: "${comp.value}".`,
          `${comp.refdes} has an invalid or zero value: "${comp.value}".`,
          comp.refdes,
          here
        );
      }
    }
    if (def.symbol === 'vac' || def.symbol === 'vpulse') {
      const on = ercNets.filter((n) => n.pins.some((p) => p.comp.uuid === comp.uuid));
      if (on.length === 1 && on[0].pins.filter((p) => p.comp.uuid === comp.uuid).length > 1) {
        add(
          'ERC-006',
          'error',
          `erc-short-${comp.uuid}`,
          `Gerilim kaynağı ${comp.refdes} kısa devre edilmiş (Pin 1 ve Pin 2 aynı ağda: ${on[0].net.name}).`,
          `Voltage source ${comp.refdes} is shorted (both pins on net ${on[0].net.name}).`,
          comp.refdes,
          here
        );
      }
    }
  }

  // ── ERC-007: pin compatibility matrix ─────────────────────────────────────
  for (const { net, pins } of ercNets) {
    let worst: { a: NetPin; b: NetPin; sev: 'error' | 'warning' } | null = null;
    for (let i = 0; i < pins.length && worst?.sev !== 'error'; i++) {
      for (let j = i + 1; j < pins.length; j++) {
        // Paralleled outputs inside one package (gate drivers, dual pads) are intentional
        if (pins[i].comp.uuid === pins[j].comp.uuid) continue;
        const sev = pinConflict(pins[i].type, pins[j].type);
        if (!sev || (worst && sev === 'warning')) continue;
        worst = { a: pins[i], b: pins[j], sev };
        if (sev === 'error') break;
      }
    }
    if (!worst) continue;
    const { a, b, sev } = worst;
    add(
      'ERC-007',
      sev,
      `erc-out-conflict-${net.name}`,
      `Pin tipi çakışması: ${net.name} ağında ${pinLabel(a)} [${PIN_TYPE_LABEL[a.type].tr}] ile ${pinLabel(b)} [${PIN_TYPE_LABEL[b.type].tr}] aynı hatta.`,
      `Pin conflict on ${net.name}: ${pinLabel(a)} [${PIN_TYPE_LABEL[a.type].en}] against ${pinLabel(b)} [${PIN_TYPE_LABEL[b.type].en}].`,
      net.name,
      at(b)
    );
  }

  // ── ERC-009: supplies that nothing feeds, inputs that nothing drives ──────
  const netOfPin = new Map<string, number>();
  ercNets.forEach((n, i) => n.pins.forEach((p) => netOfPin.set(`${p.comp.uuid}:${p.number}`, i)));
  // Debug and bus headers usually take the rail outwards, so they are the weaker evidence of a source
  const isSignalHeader = (def: ComponentDefinition) =>
    def.category === 'connector' &&
    def.symbol !== 'usb_c' &&
    def.pins.some((p) => p.type === 'power' && resolvePinType(def, p) !== 'ground') &&
    def.pins.some((p) => p.type !== 'power');
  const poweredBy = (accept: (p: NetPin) => boolean) => {
    const powered = new Set<number>();
    ercNets.forEach((n, i) => {
      // A power-port symbol only names the rail; a real source must exist elsewhere on it
      if (
        n.pins.some(
          (p) =>
            accept(p) &&
            (p.type === 'power_out' ||
              p.type === 'output' ||
              (p.type === 'external' && p.def.symbol !== 'vcc'))
        )
      ) {
        powered.add(i);
      }
    });
    for (let grew = true; grew; ) {
      grew = false;
      for (const comp of project.components) {
        const def = getComponentDef(comp.definitionId);
        if (!isPowerPath(comp, def) && !isMosfet(def)) continue;
        const ids = def.pins
          .filter((p) => !(isMosfet(def) && p.name === 'G'))
          .map((p) => netOfPin.get(`${comp.uuid}:${p.number}`))
          .filter((i): i is number => i !== undefined && !GROUND_NET.test(ercNets[i].net.name));
        if (!ids.some((i) => powered.has(i))) continue;
        for (const i of ids) {
          if (!powered.has(i)) {
            powered.add(i);
            grew = true;
          }
        }
      }
    }
    return powered;
  };
  const powered = poweredBy(() => true);
  const solid = poweredBy((p) => !isSignalHeader(p.def));
  const hasEntry = ercNets.some(
    (n, i) => solid.has(i) && !GROUND_NET.test(n.net.name) && n.pins.some((p) => p.type === 'external' || p.type === 'power_out')
  );
  ercNets.forEach(({ net, pins }, i) => {
    if (pins.length < 2) return;
    const supply = pins.find((p) => p.type === 'power_in');
    if (powered.has(i)) {
      // The board has a proper power entry elsewhere, yet this rail could only come in through a header
      const header = pins.find((p) => p.type === 'external' && isSignalHeader(p.def));
      if (supply && header && hasEntry && !solid.has(i) && !GROUND_NET.test(net.name)) {
        add(
          'ERC-009',
          'warning',
          `erc-header-fed-${net.name}`,
          `${net.name} hattını besleyen regülatör yok: ${pinLabel(supply)} yalnızca ${pinLabel(header)} konnektöründen güç alabilir. Regülatör eksikse ekleyin, bilinçliyse istisna verin.`,
          `No regulator feeds ${net.name}: ${pinLabel(supply)} can only be powered through connector ${pinLabel(header)}. Add the regulator, or waive this if intended.`,
          net.name,
          at(supply)
        );
      }
      return;
    }
    if (supply && !GROUND_NET.test(net.name)) {
      add(
        'ERC-009',
        'warning',
        `erc-unpowered-${net.name}`,
        `${net.name} hattını besleyen kaynak yok: ${pinLabel(supply)} güç bekliyor (regülatör, konnektör veya besleme kaynağı bağlayın).`,
        `Nothing feeds ${net.name}: ${pinLabel(supply)} expects power (connect a regulator, connector or source).`,
        net.name,
        at(supply)
      );
      return;
    }
    const input = pins.find((p) => p.type === 'input');
    if (input && pins.every((p) => p.type === 'input')) {
      add(
        'ERC-009',
        'warning',
        `erc-undriven-${net.name}`,
        `Sürülmeyen giriş: ${net.name} ağında yalnızca giriş pinleri var (${pins.map((p) => `${p.comp.refdes}.${p.number}`).join(', ')}).`,
        `Undriven input: ${net.name} has only input pins (${pins.map((p) => `${p.comp.refdes}.${p.number}`).join(', ')}).`,
        net.name,
        at(input)
      );
    }
  });

  // ── ERC-010 / 011 / 015: net naming ───────────────────────────────────────
  for (const { net, pins } of ercNets) {
    const names = net.aliases ?? [];
    if (names.length < 2) continue;
    const isSupply = (n: string) => GROUND_NET.test(n) || RAIL_NET.test(n);
    const supplies = names.filter(isSupply);
    const short = supplies.length > 1;
    add(
      'ERC-010',
      short ? 'error' : 'warning',
      `erc-alias-${net.name}`,
      short
        ? `Besleme hatları KISA DEVRE: ${supplies.join(' ile ')} aynı ağda birleşiyor.`
        : `Aynı ağa birden fazla isim verilmiş: ${names.join(', ')} (PCB'de "${net.name}" kullanılacak).`,
      short
        ? `Supply rails SHORTED: ${supplies.join(' and ')} join on one net.`
        : `One net carries several names: ${names.join(', ')} (the PCB uses "${net.name}").`,
      net.name,
      pins[0] ? at(pins[0]) : undefined
    );
  }
  const splitNames = new Map<string, ErcNet[]>();
  const caseNames = new Map<string, Set<string>>();
  for (const n of ercNets) {
    const base = n.net.localName ?? n.net.name;
    splitNames.set(base, [...(splitNames.get(base) ?? []), n]);
    const k = n.net.name.toUpperCase();
    caseNames.set(k, (caseNames.get(k) ?? new Set()).add(n.net.name));
  }
  for (const [name, list] of splitNames) {
    if (list.length < 2) continue;
    const p = list[1].pins[0];
    add(
      'ERC-011',
      'warning',
      `erc-split-${name}`,
      `"${name}" etiketi ${list.length} ayrı ağda kullanılıyor ama bu ağlar birbirine bağlı değil. Sayfalar arası bağlantı için global etiket kullanın.`,
      `Label "${name}" names ${list.length} separate nets that are not connected. Use a global label to join sheets.`,
      name,
      p ? at(p) : undefined
    );
  }
  for (const names of caseNames.values()) {
    if (names.size < 2) continue;
    const list = [...names];
    add(
      'ERC-015',
      'error',
      `erc-case-${list.join('-')}`,
      `Yalnızca büyük/küçük harfle ayrılan ağ isimleri: ${list.join(', ')}. PCB bunları tek ağ sayar.`,
      `Net names differ only by letter case: ${list.join(', ')}. The PCB treats them as one net.`,
      list[0]
    );
  }

  // ── ERC-012 / 013: loose wire ends and labels ─────────────────────────────
  const sheetIds = new Set(getProjectSheets(project).map((s) => s.id));
  type Pt = { x: number; y: number };
  const onSeg = (p: Pt, a: Pt, b: Pt) =>
    Math.abs((p.y - a.y) * (b.x - a.x) - (p.x - a.x) * (b.y - a.y)) < 1e-6 &&
    p.x >= Math.min(a.x, b.x) - 1e-6 &&
    p.x <= Math.max(a.x, b.x) + 1e-6 &&
    p.y >= Math.min(a.y, b.y) - 1e-6 &&
    p.y <= Math.max(a.y, b.y) + 1e-6;
  const labels = (project.annotations ?? []).filter(
    (a) => a.type === 'net-label' || a.type === 'global-label'
  );
  const labelKeys = new Set(labels.map((a) => gridKey(getItemSheetId(a, DEFAULT_SHEET_ID), a.x, a.y)));
  const touchesWire = (sheetId: string, p: Pt, exceptUuid?: string) =>
    project.wires.some(
      (w) =>
        w.uuid !== exceptUuid &&
        getItemSheetId(w, DEFAULT_SHEET_ID) === sheetId &&
        w.points.some((q, i) => i > 0 && onSeg(p, w.points[i - 1], q))
    );
  // A named stub joins its net by name, the same way a label does
  const nameUses = new Map<string, number>();
  const use = (n: string | undefined) => n && nameUses.set(n, (nameUses.get(n) ?? 0) + 1);
  project.wires.forEach((w) => use(w.netName));
  labels.forEach((l) => use(l.text?.trim()));
  project.components.forEach((c) => getComponentDef(c.definitionId).symbol === 'vcc' && use(c.value.trim()));
  for (const w of project.wires) {
    if (w.points.length < 2) continue;
    if (w.netName && (nameUses.get(w.netName) ?? 0) > 1) continue;
    const sheetId = getItemSheetId(w, DEFAULT_SHEET_ID);
    [w.points[0], w.points[w.points.length - 1]].forEach((end, idx) => {
      const key = gridKey(sheetId, end.x, end.y);
      if (pinKeys.has(key) || labelKeys.has(key) || flagKeys.has(key)) return;
      if (touchesWire(sheetId, end, w.uuid)) return;
      add(
        'ERC-012',
        'warning',
        `erc-dangling-${w.uuid}-${idx}`,
        `Kablo ucu boşta: ${w.netName || 'isimsiz ağ'} (${end.x}, ${end.y}) noktasında hiçbir pine bağlanmıyor.`,
        `Dangling wire end: ${w.netName || 'unnamed net'} connects to nothing at (${end.x}, ${end.y}).`,
        `${w.netName || '—'} (${end.x}, ${end.y})`,
        { targetUuid: w.uuid, atGrid: { ...end, sheetId } }
      );
    });
  }
  for (const l of labels) {
    const sheetId = getItemSheetId(l, DEFAULT_SHEET_ID);
    if (!sheetIds.has(sheetId) && sheetIds.size > 0) continue;
    if (pinKeys.has(gridKey(sheetId, l.x, l.y)) || touchesWire(sheetId, l)) continue;
    add(
      'ERC-013',
      'warning',
      `erc-label-${l.uuid}`,
      `"${l.text ?? ''}" etiketi hiçbir kabloya veya pine değmiyor.`,
      `Label "${l.text ?? ''}" touches no wire or pin.`,
      `${l.text ?? ''} (${l.x}, ${l.y})`,
      { atGrid: { x: l.x, y: l.y, sheetId } }
    );
  }

  // ── ERC-017: open-drain lines need a pull-up ──────────────────────────────
  for (const { net, pins } of ercNets) {
    const drains = pins.filter((p) => p.type === 'open_drain');
    const ics = new Set(drains.map((p) => p.comp.uuid));
    if (ics.size < 2) continue; // a lone pin may use an internal or off-board pull-up
    const pulledUp = pins.some((p) => {
      if (p.def.symbol !== 'resistor') return false;
      const other = p.def.pins.find((d) => d.number !== p.number);
      const idx = other ? netOfPin.get(`${p.comp.uuid}:${other.number}`) : undefined;
      return idx !== undefined && !GROUND_NET.test(ercNets[idx].net.name);
    });
    if (pulledUp) continue;
    add(
      'ERC-017',
      'warning',
      `erc-pullup-${net.name}`,
      `${net.name} açık drain hattında pull-up direnci yok (${drains.map((p) => `${p.comp.refdes}.${p.number}`).join(', ')}).`,
      `Open-drain net ${net.name} has no pull-up resistor (${drains.map((p) => `${p.comp.refdes}.${p.number}`).join(', ')}).`,
      net.name,
      at(drains[0])
    );
  }

  return applyWaiversToIssues(project, issues);
}
