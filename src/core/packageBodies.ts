/**
 * 3D bodies of the library parts, drawn from boxes and cylinders.
 *
 * Coordinates are millimetres in the footprint's own frame: x and z are the pad x and y,
 * h is the height above the board surface (negative goes into the board).
 * To give a new footprint a shape, add a line to SIZES or a rule to `packageBody`;
 * everything that is not listed gets a body derived from its pads.
 */
import type { FootprintDefinition, PadDefinition } from './types';

export type BodyMaterial =
  | 'ic_epoxy' | 'res_body' | 'cap_ceramic' | 'ferrite_core' | 'metal_lead' | 'gold_pin' | 'brass_rf' | 'ptfe_white' | 'plastic_dark'
  | 'led_lens' | 'steel_cover' | 'aluminium' | 'tantalum' | 'plastic_blue' | 'plastic_green' | 'marking';

export type BodyPart =
  | { shape: 'box'; name: string; mat: BodyMaterial; x: number; z: number; w: number; d: number; h0: number; h: number }
  | { shape: 'cyl'; name: string; mat: BodyMaterial; x: number; z: number; r: number; rTop?: number; h0: number; h: number }
  /** Lying cylinder; `y` is the height of its axis */
  | { shape: 'rod'; name: string; mat: BodyMaterial; x: number; z: number; y: number; r: number; len: number; axis: 'x' | 'z' };

/** Body sizes from the package drawings: width (x), depth (y), height */
const SIZES: Array<[RegExp, number, number, number]> = [
  [/^SOIC_8/, 3.9, 4.9, 1.6],
  [/^SOIC_14/, 3.9, 8.65, 1.6],
  [/^SOIC_16/, 3.9, 9.9, 1.6],
  [/^SOIC_20W/, 7.5, 12.8, 2.5],
  [/TSSOP_16/, 4.4, 5, 1.05],
  [/TSSOP_20/, 4.4, 6.5, 1.05],
  [/^MSOP_10/, 3, 3, 0.95],
  [/^SOT_23/, 1.6, 2.9, 1.15],
  [/^SOT_223/, 3.5, 6.5, 1.65],
  [/^QFN_24_4x4/, 4, 4, 0.85],
  [/^QFN_48/, 7, 7, 0.85],
  [/^WSON_8/, 6, 5, 0.75],
  [/^LGA_8_BME280/, 2.5, 2.5, 0.93],
  [/^LQFP_(32|48)_7x7/, 7, 7, 1.45],
  [/^LQFP_64_10x10/, 10, 10, 1.45],
  [/^SOD_123/, 2.7, 1.6, 1.15],
  [/^SOD_323/, 1.7, 1.25, 0.95],
  [/DO_?214AC/, 4.3, 2.6, 2.2],
  [/DO_?214AA/, 4.5, 3.6, 2.3],
  [/DO_?214AB/, 7, 5.9, 2.3],
  [/^C_Tant_B/, 3.5, 2.8, 1.9],
  [/^L_Power_5x5/, 5.2, 5.2, 3],
  [/^L_Power_7x7/, 7.3, 7.3, 4.2],
  [/^LED_5050/, 5, 5, 1.55],
];

/** Chip sizes: length, width, resistor height, capacitor height */
const CHIPS: Record<string, [number, number, number, number]> = {
  '0201': [0.6, 0.3, 0.23, 0.3],
  '0402': [1, 0.5, 0.35, 0.5],
  '0603': [1.6, 0.8, 0.45, 0.8],
  '0805': [2, 1.25, 0.5, 1.15],
  '1206': [3.2, 1.6, 0.55, 1.4],
  '1210': [3.2, 2.5, 0.55, 2.1],
  '2010': [5, 2.5, 0.6, 2.1],
  '2512': [6.3, 3.2, 0.6, 2.2],
};

const smallestPitch = (pads: PadDefinition[]): number => {
  let best = Infinity;
  for (const [i, a] of pads.entries()) for (const b of pads.slice(i + 1)) best = Math.min(best, Math.hypot(a.xMm - b.xMm, a.yMm - b.yMm) || Infinity);
  return Number.isFinite(best) ? best : 2.54;
};

export function packageBody(def: FootprintDefinition, boardThicknessMm = 1.6): BodyPart[] {
  const id = def.id;
  const parts: BodyPart[] = [];
  const box = (name: string, mat: BodyMaterial, x: number, z: number, w: number, d: number, h0: number, h: number) => {
    if (w > 0 && d > 0 && h > 0) parts.push({ shape: 'box', name, mat, x, z, w, d, h0, h });
  };
  const cyl = (name: string, mat: BodyMaterial, x: number, z: number, r: number, h0: number, h: number, rTop?: number) =>
    parts.push({ shape: 'cyl', name, mat, x, z, r, rTop, h0, h });
  const rod = (name: string, mat: BodyMaterial, x: number, z: number, y: number, r: number, len: number, axis: 'x' | 'z') =>
    parts.push({ shape: 'rod', name, mat, x, z, y, r, len, axis });

  const pads = def.pads.filter((p) => p.pinNumber !== '');
  const drilled = pads.filter((p) => p.drillMm > 0);
  const size = SIZES.find(([re]) => re.test(id));
  const pin1 = pads.find((p) => p.pinNumber === '1') ?? pads[0];
  const envelope = { w: def.bodyWMm ?? Math.max(0.6, def.courtyardW - 0.8), d: def.bodyHMm ?? Math.max(0.6, def.courtyardH - 0.8) };
  /** Leads of drilled pads: from inside the body down through the board */
  const legs = (top: number, thick = 0.6, mat: BodyMaterial = 'metal_lead') => {
    for (const [i, p] of drilled.entries()) {
      const t = Math.min(thick, p.drillMm * 0.8);
      box(`leg_${i + 1}`, mat, p.xMm, p.yMm, p.drillSlotLenMm ? Math.min(p.widthMm * 0.6, 2.2) : t, t, -boardThicknessMm - 1.3, boardThicknessMm + 1.3 + top);
    }
  };

  // A hole for a screw has no body
  if (/^MountingHole/i.test(id) || pads.length === 0) return parts;

  if (/^PinHeader|^PinSocket/i.test(id)) {
    const pitch = Math.min(2.54, smallestPitch(pads));
    const pin = pitch * 0.25;
    for (const [i, p] of pads.entries()) {
      box(`shroud_${i + 1}`, 'plastic_dark', p.xMm, p.yMm, pitch * 0.985, pitch * 0.985, 0, pitch);
      box(`pin_${i + 1}`, 'gold_pin', p.xMm, p.yMm, pin, pin, -boardThicknessMm - 1.4, boardThicknessMm + 1.4 + pitch + 6 * (pitch / 2.54));
    }
    return parts;
  }

  if (/^SMA_Edge/.test(id)) {
    box('flange', 'brass_rf', -3.4, 0, 1.6, 9.5, -4, 8);
    for (const z of [-4.25, 4.25]) box(`leg_top_${z}`, 'brass_rf', -0.2, z, 4.8, 1, 0, 0.95);
    for (const z of [-4.25, 4.25]) box(`leg_bottom_${z}`, 'brass_rf', -0.2, z, 4.8, 1, -boardThicknessMm - 1.05, 0.95);
    rod('barrel', 'brass_rf', -8.9, 0, 0.35, 3.1, 9.4, 'x');
    rod('ptfe', 'ptfe_white', -8.98, 0, 0.35, 2.05, 9.4, 'x');
    rod('center_pin', 'gold_pin', -5.6, 0, 0.35, 0.6, 16.2, 'x');
    return parts;
  }

  if (/^UFL/.test(id)) {
    box('base', 'ptfe_white', 0, 0, 2.6, 2.6, 0, 0.35);
    for (const p of pads) box(`pad_${p.pinNumber}_${p.yMm}`, 'metal_lead', p.xMm, p.yMm, p.widthMm * 0.8, p.heightMm * 0.7, 0, 0.16);
    cyl('ring', 'brass_rf', 0, 0, 1, 0.35, 0.9);
    cyl('ptfe', 'ptfe_white', 0, 0, 0.75, 0.35, 0.92);
    cyl('center_pin', 'gold_pin', 0, 0, 0.22, 0.35, 1);
    return parts;
  }

  if (/^USB_C/.test(id)) {
    const [w, h, z0, z1] = [8.94, 3.26, -3.6, 3.75];
    const [mid, len, r] = [(z0 + z1) / 2, z1 - z0, h / 2];
    box('shell', 'steel_cover', 0, mid, w - h, len, 0, h);
    for (const s of [-1, 1]) rod(`shell_side_${s}`, 'steel_cover', s * (w / 2 - r), mid, r, r, len, 'z');
    // The opening faces +Y
    box('mouth', 'plastic_dark', 0, z1 - 0.2, w - h, 0.5, 0.35, h - 0.7);
    for (const s of [-1, 1]) rod(`mouth_side_${s}`, 'plastic_dark', s * (w / 2 - r), z1 - 0.2, r, r - 0.35, 0.5, 'z');
    box('tongue', 'gold_pin', 0, z1 - 0.15, 6.7, 0.5, r - 0.35, 0.7);
    for (const [i, p] of pads.filter((q) => q.drillMm === 0).entries()) box(`lead_${i + 1}`, 'metal_lead', p.xMm, p.yMm + 0.2, p.widthMm * 0.75, p.heightMm * 0.8, 0, 0.18);
    legs(0.4, 0.5, 'steel_cover');
    return parts;
  }

  if (/^MICRO_SD/.test(id)) {
    box('base', 'plastic_dark', 0, 0.4, 13.8, 14.8, 0, 0.6);
    box('shell', 'steel_cover', 0, 0.4, 14, 15, 0.6, 1.25);
    box('slot', 'plastic_dark', 0, 7.8, 11.4, 0.4, 0.6, 0.9);
    for (const p of pads) box(`lead_${p.pinNumber}`, 'metal_lead', p.xMm, p.yMm, p.widthMm * 0.8, p.heightMm * 0.8, 0, 0.2);
    return parts;
  }

  if (/^RJ45/.test(id)) {
    const [w, d, h] = [16, 21.3, 13.4];
    box('shell', 'steel_cover', 0, 0, w, d, 0.2, h);
    box('opening', 'plastic_dark', 0, d / 2, 11.8, 0.3, 2.4, 7.2);
    box('latch', 'plastic_dark', 0, d / 2, 6, 0.3, 9.6, 1.7);
    for (const s of [-1, 1]) box(`led_${s}`, 'led_lens', s * 6, d / 2, 2.4, 0.4, 10.6, 1.8);
    for (let i = 0; i < 8; i++) box(`contact_${i}`, 'gold_pin', -4.45 + i * 1.27, d / 2 + 0.05, 0.4, 0.3, 7.4, 1.8);
    legs(0.3, 0.6);
    return parts;
  }

  if (/^BARREL_JACK/.test(id)) {
    const [w, z0, z1, h] = [9, -6.9, 7.1, 11];
    box('body', 'plastic_dark', 0, (z0 + z1 - 3.4) / 2, w, z1 - z0 - 3.4, 0, h - 1.6);
    box('face', 'plastic_dark', 0, z1 - 1.7, w, 3.4, 0, h);
    rod('back', 'plastic_dark', 0, (z0 + z1 - 3.4) / 2, h - 4.6, 4.45, z1 - z0 - 3.4, 'z');
    rod('hole', 'steel_cover', 0, z1 - 0.1, 6.5, 3.2, 0.4, 'z');
    rod('hole_dark', 'res_body', 0, z1 - 0.05, 6.5, 2.75, 0.4, 'z');
    rod('center_pin', 'metal_lead', 0, z1, 6.5, 1, 0.5, 'z');
    legs(0.3, 1);
    return parts;
  }

  if (/^TerminalBlock/i.test(id)) {
    const { w, d } = envelope;
    box('body', 'plastic_green', 0, 0, w, d, 0, 7.6);
    box('top', 'plastic_green', 0, -d * 0.08, w, d * 0.62, 7.6, 2.4);
    for (const [i, p] of pads.entries()) {
      cyl(`screw_${i + 1}`, 'metal_lead', p.xMm, -d * 0.08, 1.75, 9.4, 0.72);
      box(`slot_${i + 1}`, 'res_body', p.xMm, -d * 0.08, 3, 0.5, 9.6, 0.56);
      // Wire entry on the +Y face
      box(`entry_${i + 1}`, 'res_body', p.xMm, d / 2, 3.2, 0.14, 1.4, 3.8);
      box(`clamp_${i + 1}`, 'metal_lead', p.xMm, d / 2 + 0.02, 2.4, 0.16, 1.7, 0.7);
    }
    legs(0.3, 1);
    return parts;
  }

  if (/^JST_XH/i.test(id)) {
    const { w, d } = { w: envelope.w, d: 5.75 };
    const t = 0.75;
    box('base', 'ptfe_white', 0, 0.2, w, d, 0, 1.4);
    for (const s of [-1, 1]) box(`side_${s}`, 'ptfe_white', s * (w / 2 - t / 2), 0.2, t, d, 1.4, 5.6);
    box('back', 'ptfe_white', 0, 0.2 - d / 2 + t / 2, w - 2 * t, t, 1.4, 5.6);
    for (const s of [-1, 1]) box(`front_${s}`, 'ptfe_white', s * (w / 2 - t - 1.4), 0.2 + d / 2 - t / 2, 2.8, t, 1.4, 5.6);
    legs(7, 0.64);
    return parts;
  }

  if (/^JST_SH/i.test(id)) {
    const w = envelope.w - 0.4;
    box('body', 'ptfe_white', 0, 0.75, w, 4.25, 0.1, 2.85);
    box('mouth', 'res_body', 0, 2.88, w - 1.2, 0.12, 0.7, 1.6);
    for (const p of pads) {
      if (/^MP/.test(p.pinNumber)) box(`tab_${p.pinNumber}`, 'metal_lead', p.xMm, p.yMm, p.widthMm * 0.8, p.heightMm * 0.8, 0, 0.3);
      else box(`lead_${p.pinNumber}`, 'metal_lead', p.xMm, p.yMm, 0.25, p.heightMm, 0, 0.2);
    }
    return parts;
  }

  if (/^Relay/i.test(id)) {
    const blue = /SRD/i.test(id);
    const [w, d, h] = blue ? [19.1, 15.5, 15.3] : [12.5, 7.5, 10];
    box('base', 'plastic_dark', 0, 0, w, d, 0.3, 1);
    box('case', blue ? 'plastic_blue' : 'plastic_dark', 0, 0, w - 0.1, d - 0.1, 1.3, h - 1);
    legs(0.4, 0.9);
    return parts;
  }

  if (/^Buzzer/i.test(id)) {
    const r = Math.min(envelope.w, envelope.d) / 2;
    cyl('case', 'plastic_dark', 0, 0, r, 0.2, 8.6);
    cyl('hole', 'res_body', 0, 0, 1.1, 8.75, 0.08);
    legs(0.3, 0.6);
    return parts;
  }

  if (/^POT/i.test(id)) {
    box('case', 'plastic_blue', 0, 0, 6.6, 7, 0.4, 4.6);
    cyl('screw', 'brass_rf', 0, 0, 1.6, 5, 0.25);
    box('slot', 'res_body', 0, 0, 2.6, 0.5, 5.2, 0.07);
    legs(0.5, 0.5);
    return parts;
  }

  if (/^SW_TACT/i.test(id)) {
    box('base', 'plastic_dark', 0, 0, 6, 6, 0.1, 3.1);
    box('cover', 'steel_cover', 0, 0, 5.9, 5.9, 3.2, 0.3);
    cyl('plunger', 'plastic_dark', 0, 0, 1.75, 3.5, 1.5, 1.65);
    for (const p of pads) box(`lead_${p.pinNumber}_${p.xMm}`, 'metal_lead', p.xMm * 0.96, p.yMm, 0.3, 0.7, -boardThicknessMm - 0.8, boardThicknessMm + 1.8);
    return parts;
  }

  if (/^XTAL/i.test(id)) {
    box('base', 'ptfe_white', 0, 0, 3.2, 2.5, 0, 0.35);
    box('lid', 'steel_cover', 0, 0, 2.85, 2.15, 0.35, 0.4);
    return parts;
  }

  if (/WROOM|WROVER/i.test(id)) {
    const [w, d] = [18, 25.5];
    box('module', 'res_body', 0, 0, w, d, 0, 0.8);
    box('shield', 'steel_cover', 0, 2.6, 15.8, 17.6, 0.8, 2.3);
    // Meander antenna on the free end
    for (let i = 0; i < 6; i++) box(`antenna_${i}`, 'brass_rf', -6 + i * 2.4, -9.6, 0.5, 4.2, 0.8, 0.04);
    for (let i = 0; i < 5; i++) box(`antenna_turn_${i}`, 'brass_rf', -4.8 + i * 2.4, i % 2 ? -7.75 : -11.45, 2.9, 0.5, 0.8, 0.04);
    for (const p of pads.filter((q) => Math.abs(q.xMm) > w / 2 - 1.5)) box(`edge_${p.pinNumber}`, 'gold_pin', Math.sign(p.xMm) * (w / 2 - 0.35), p.yMm, 0.76, p.heightMm * 0.9, 0, 0.84);
    return parts;
  }

  if (/^CP_Elec/i.test(id)) {
    const big = /8x10/.test(id);
    const [r, h] = big ? [4, 10.2] : [3.15, 5.4];
    box('base', 'plastic_dark', 0, 0, r * 2 + 0.3, r * 2 + 0.3, 0, 0.9);
    cyl('can', 'aluminium', 0, 0, r, 0.9, h - 0.9);
    // Dark mark on the negative side (pad 2)
    const minus = pads.find((p) => p.pinNumber === '2') ?? pads[pads.length - 1];
    const side = Math.sign(minus.xMm) || 1;
    box('minus', 'res_body', side * r * 0.72, 0, r * 0.36, r * 1.1, h, 0.04);
    for (const p of pads) box(`lead_${p.pinNumber}`, 'metal_lead', p.xMm, p.yMm, p.widthMm * 0.8, 0.8, 0, 0.2);
    return parts;
  }

  if (/^L_Power/i.test(id)) {
    const [, w, d, h] = size ?? [null, envelope.w, envelope.d, 3];
    box('core', 'ferrite_core', 0, 0, w, d, 0.1, h - 0.1);
    cyl('winding', 'res_body', 0, 0, Math.min(w, d) * 0.36, h, 0.05);
    for (const p of pads) box(`term_${p.pinNumber}`, 'metal_lead', Math.sign(p.xMm) * (w / 2 - 0.5), p.yMm, 1.1, Math.min(d * 0.7, p.heightMm), 0, 0.25);
    return parts;
  }

  if (/^LED_5050/i.test(id)) {
    box('carrier', 'ptfe_white', 0, 0, 5, 5, 0.05, 1.5);
    cyl('lens', 'led_lens', 0, 0, 1.9, 1.55, 0.05);
    for (const p of pads) box(`lead_${p.pinNumber}`, 'metal_lead', p.xMm, p.yMm, 0.9, 0.9, 0, 0.7);
    return parts;
  }

  // Two-terminal chips, sized by their inch code
  const chip = CHIPS[/_(\d{4})(?:_|$)/.exec(id)?.[1] ?? ''];
  if (chip && pads.length === 2 && !/^C_Tant/i.test(id)) {
    const [len, wid, hr, hc] = chip;
    const kind = /^LED/i.test(id) ? 'led' : /^(C|CP)_/i.test(id) ? 'c' : /^L_/i.test(id) ? 'l' : /^(F|Fuse)_/i.test(id) ? 'f' : 'r';
    const h = kind === 'c' || kind === 'l' ? hc : hr;
    const end = Math.max(0.15, len * 0.18);
    if (kind === 'led') {
      box('carrier', 'ptfe_white', 0, 0, len, wid, 0, h * 0.7);
      box('lens', 'led_lens', 0, 0, len * 0.62, wid * 0.94, h * 0.7, h * 0.9);
      box('cathode', 'marking', pin1.xMm < 0 ? -len * 0.36 : len * 0.36, 0, len * 0.08, wid * 0.9, h * 0.7, 0.03);
    } else {
      const body: BodyMaterial = kind === 'c' ? 'cap_ceramic' : kind === 'l' ? 'ferrite_core' : 'ptfe_white';
      box('body', body, 0, 0, len - 2 * end, wid, 0.01, h - 0.02);
      if (kind === 'r') box('film', 'res_body', 0, 0, len - 2.3 * end, wid * 0.96, h - 0.02, 0.05);
      if (kind === 'f') box('film', 'plastic_green', 0, 0, len - 2.6 * end, wid * 0.8, h - 0.02, 0.05);
    }
    if (kind !== 'led') for (const s of [-1, 1]) box(`term_${s < 0 ? 'l' : 'r'}`, 'metal_lead', s * (len / 2 - end / 2), 0, end, wid + 0.01, 0, h + 0.01);
    else for (const s of [-1, 1]) box(`term_${s < 0 ? 'l' : 'r'}`, 'metal_lead', s * (len / 2 - end / 2), 0, end + 0.02, wid + 0.02, 0, h * 0.35);
    return parts;
  }

  // Moulded two-terminal parts: diodes and tantalum capacitors
  if (pads.length === 2 && drilled.length === 0) {
    const [, w, d, h] = size ?? [null, envelope.w * 0.75, envelope.d * 0.85, Math.min(2.2, envelope.d * 0.7)];
    const tant = /Tant/i.test(id);
    const lead = tant ? d * 0.75 : Math.min(d * 0.55, 3);
    box('body', tant ? 'tantalum' : 'ic_epoxy', 0, 0, w, d, 0.08, h - 0.08);
    // Band: cathode of a diode, plus side of a tantalum capacitor; both are pad 1
    box('band', 'marking', Math.sign(pin1.xMm) * w * 0.36, 0, w * 0.1, d * 0.98, h, 0.02);
    for (const p of pads) {
      const s = Math.sign(p.xMm);
      const out = Math.max(w / 2 + 0.12, Math.abs(p.xMm) + p.widthMm * 0.2);
      box(`foot_${p.pinNumber}`, 'metal_lead', s * (w / 2 - 0.3 + (out - w / 2 + 0.3) / 2), 0, out - w / 2 + 0.3, lead, 0, 0.16);
      box(`riser_${p.pinNumber}`, 'metal_lead', s * (w / 2 + 0.06), 0, 0.14, lead, 0, h * 0.55);
    }
    return parts;
  }

  if (/^TO_252|^TO_263/i.test(id)) {
    // The tab pad is the biggest one; the leads leave the body on the opposite side
    const tab = pads.reduce((a, b) => (a.widthMm * a.heightMm >= b.widthMm * b.heightMm ? a : b));
    const leads = pads.filter((p) => p !== tab);
    const alongX = Math.abs(leads[0].xMm - tab.xMm) > Math.abs(leads[0].yMm - tab.yMm);
    const dpak = /^TO_252/i.test(id);
    const [across, length, h, tabLen] = dpak ? [6.6, 6.1, 2.3, 1] : [10.2, 8.8, 4.4, 1.4];
    const away = alongX ? Math.sign(tab.xMm - leads[0].xMm) : Math.sign(tab.yMm - leads[0].yMm);
    const c0 = (alongX ? tab.xMm : tab.yMm) - away * 0.6;
    const put = (name: string, mat: BodyMaterial, along: number, side: number, l: number, a: number, h0: number, hh: number) =>
      alongX ? box(name, mat, along, side, l, a, h0, hh) : box(name, mat, side, along, a, l, h0, hh);
    put('body', 'ic_epoxy', c0, 0, length, across, 0.1, h - 0.1);
    put('tab', 'metal_lead', c0 + away * (length / 2 + tabLen / 2), 0, tabLen, across * 0.82, 0, dpak ? 0.5 : 1.27);
    for (const p of leads) {
      const [at, side] = alongX ? [p.xMm, p.yMm] : [p.yMm, p.xMm];
      const edge = c0 - away * (length / 2);
      const t = dpak ? 0.76 : 0.8;
      put(`foot_${p.pinNumber}`, 'metal_lead', at, side, Math.min(1.8, alongX ? p.widthMm : p.heightMm), t, 0, 0.5);
      const reach = Math.abs(edge - at);
      put(`arm_${p.pinNumber}`, 'metal_lead', (edge + at) / 2, side, reach, t, h * 0.42, 0.5);
      put(`riser_${p.pinNumber}`, 'metal_lead', at, side, 0.5, t, 0, h * 0.42 + 0.5);
    }
    return parts;
  }

  if (/^TO_220/i.test(id)) {
    box('body', 'ic_epoxy', 0, 0.3, 10.1, 3.2, 4, 9.2);
    box('tab', 'metal_lead', 0, -1.7, 10.1, 1.3, 4, 15.4);
    legs(4.2, 0.8);
    return parts;
  }

  // Everything else with drilled pads: dual in-line packages and unknown through-hole parts
  if (drilled.length > 0) {
    const dip = /^DIP/i.test(id);
    const [w, d, h] = dip ? [6.4, envelope.d, 3.4] : [envelope.w, envelope.d, Math.min(12, Math.max(3, Math.min(envelope.w, envelope.d) * 0.7))];
    box('body', 'ic_epoxy', 0, 0, w, d, 0.5, h);
    if (dip) {
      const sx = Math.sign(pin1.xMm);
      for (const [i, p] of drilled.entries()) {
        const s = Math.sign(p.xMm);
        box(`shoulder_${i + 1}`, 'metal_lead', s * (w / 2 + (Math.abs(p.xMm) - w / 2) / 2), p.yMm, Math.abs(p.xMm) - w / 2 + 0.15, 1.3, 2, 0.25);
      }
      legs(2.2, 0.5);
      cyl('pin1', 'marking', sx * w * 0.32, pin1.yMm, 0.4, h + 0.5, 0.02);
    } else legs(0.6);
    return parts;
  }

  // Surface-mount packages with leads or lands on two or four sides
  const lands = pads.filter((p) => Math.hypot(p.xMm, p.yMm) > 0.3 || pads.length < 4);
  const leadless = /QFN|DFN|SON|LGA|BGA/i.test(`${id} ${def.name}`);
  const byRule = () => {
    const inner = (axis: 'x' | 'y') => {
      const at = lands.map((p) => (axis === 'x' ? Math.abs(p.xMm) - p.widthMm / 2 : Math.abs(p.yMm) - p.heightMm / 2));
      return Math.max(0.6, Math.max(...at) * 2 + (leadless ? 1.2 : 0.5));
    };
    const spread = (axis: 'x' | 'y') => 2 * Math.max(...lands.map((p) => Math.abs(axis === 'x' ? p.xMm : p.yMm) + (axis === 'x' ? p.widthMm : p.heightMm) / 2)) + 0.4;
    const row = (axis: 'x' | 'y') => lands.filter((p) => (axis === 'x' ? p.widthMm >= p.heightMm : p.heightMm > p.widthMm)).length > 0;
    const w = def.bodyWMm ?? (row('x') ? inner('x') : spread('x'));
    const d = def.bodyHMm ?? (row('y') ? inner('y') : spread('y'));
    return [w, d, leadless ? 0.85 : Math.min(2.5, Math.max(1, Math.min(w, d) * 0.3))] as const;
  };
  const [w, d, h] = size ? [size[1], size[2], size[3]] : byRule();
  const bme = /BME280|BMP/i.test(id);
  box('body', bme ? 'steel_cover' : 'ic_epoxy', 0, 0, w, d, leadless ? 0.02 : 0.1, h - (leadless ? 0.02 : 0.1));
  if (bme) cyl('vent', 'res_body', w * 0.22, d * 0.22, 0.2, h, 0.02);

  for (const [i, p] of lands.entries()) {
    const name = `lead_${i + 1}`;
    const outX = Math.abs(p.xMm) - w / 2;
    const outZ = Math.abs(p.yMm) - d / 2;
    const onX = outX >= outZ;
    const s = Math.sign(onX ? p.xMm : p.yMm);
    const wide = (onX ? p.heightMm : p.widthMm) * 0.72;
    const put = (n: string, along: number, len: number, h0: number, hh: number) =>
      onX ? box(n, 'metal_lead', s * along, p.yMm, len, wide, h0, hh) : box(n, 'metal_lead', p.xMm, s * along, wide, len, h0, hh);
    const edge = (onX ? w : d) / 2;
    const padAt = Math.abs(onX ? p.xMm : p.yMm);
    const padEnd = padAt + (onX ? p.widthMm : p.heightMm) / 2;
    if (leadless || padEnd <= edge + 0.15) {
      put(name, edge - 0.15, 0.34, 0, 0.22); // land wrapped to the side of the body
      continue;
    }
    // Gull wing: shoulder out of the body, down, and a foot on the pad
    const t = Math.min(0.2, h * 0.16);
    const knee = edge + Math.max(0.12, (padEnd - edge) * 0.32);
    put(`${name}_arm`, (edge - 0.05 + knee) / 2, knee - edge + 0.05, h * 0.45, t);
    put(`${name}_riser`, knee, t, 0, h * 0.45 + t);
    put(`${name}_foot`, (knee + padEnd - 0.2) / 2, Math.max(t, padEnd - 0.2 - knee), 0, t);
  }
  if (lands.length > 3) {
    const r = Math.min(0.35, Math.min(w, d) * 0.07);
    const inset = Math.min(1, Math.min(w, d) * 0.17);
    cyl('pin1', 'marking', Math.sign(pin1.xMm || 1) * Math.min(Math.abs(pin1.xMm), w / 2 - inset), Math.sign(pin1.yMm || 1) * Math.min(Math.abs(pin1.yMm), d / 2 - inset), r, h, 0.015);
  }
  return parts;
}
