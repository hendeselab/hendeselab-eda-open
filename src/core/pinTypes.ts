/**
 * Resolves library pin declarations to real electrical behaviour and holds the
 * pin-to-pin compatibility matrix used by the ERC.
 *
 * Library data only distinguishes passive/input/output/power/rf. A regulator's
 * VOUT and an MCU's VDD are both `power` there, yet one sources and the other
 * needs current, so the resolver splits them by symbol, category and pin name.
 */
import type { ComponentDefinition, PinDefinition } from './types';

export type ResolvedPinType =
  | 'passive'
  | 'input'
  | 'output'
  | 'bidirectional'
  | 'open_drain'
  | 'power_in'
  | 'power_out'
  /** Connector / battery / power-port pin: may feed the net, never conflicts */
  | 'external'
  | 'ground'
  | 'no_connect';

/** Parts whose data-sheet behaviour cannot be told from the pin name alone */
const PIN_OVERRIDES: Record<string, Record<string, ResolvedPinType>> = {
  potentiometer: { '2': 'passive' },
  ne555: { '7': 'open_drain' },
  opto_pc817: { '1': 'passive', '4': 'open_drain' },
  drv_uln2003a: { '16': 'open_drain', '15': 'open_drain', '14': 'open_drain', '13': 'open_drain', '9': 'passive' },
  vref_tl431: { '1': 'passive', '2': 'passive', '3': 'passive' },
  ic_ch340c: { '4': 'passive' },
  cp2102n: { '6': 'power_out' },
  swd_header_10p: { '1': 'external' },
  sma: { '2': 'ground' },
};

const GROUND_NAME = /^(A|D|P|E?PAD_?)?(GND|VSS)\w*$|^(EP|EPAD|SHLD|SHIELD)\w*$/i;
const REGULATOR_OUTPUT = /^(VOUT\w*|OUT\w*|BAT|3V3OUT|VO|REGOUT)$/i;
const OPEN_DRAIN_NAME =
  /(^|_)(SDA|SCL)\d*$|^(SD\d|SC\d|CHRG|STDBY|ALERT|ALRT|FLT|INT|n?RESET|PG|PGOOD)$/i;

export function resolvePinType(def: ComponentDefinition, pin: PinDefinition): ResolvedPinType {
  const override = PIN_OVERRIDES[def.id]?.[pin.number];
  if (override) return override;
  if (def.symbol === 'gnd') return 'ground';
  if (def.symbol === 'vcc') return 'external';
  if (def.category === 'source') return 'external';
  if (def.category === 'probe') return 'passive';

  switch (pin.type) {
    case 'power_in':
    case 'power_out':
    case 'open_drain':
    case 'bidirectional':
    case 'no_connect':
      return pin.type;
    case 'rf':
      return 'passive';
    case 'power':
      if (GROUND_NAME.test(pin.name)) return 'ground';
      if (def.category === 'connector' || def.symbol === 'connector_multi' || def.symbol === 'usb_c') {
        return 'external';
      }
      return REGULATOR_OUTPUT.test(pin.name) ? 'power_out' : 'power_in';
    case 'output':
      if (def.category === 'connector') return 'external';
      return OPEN_DRAIN_NAME.test(pin.name) ? 'open_drain' : 'output';
    case 'input':
      // Bases, gates and LEDs of discretes are inputs, but a passive bias network drives them
      return def.category === 'connector' ? 'external' : 'input';
    default:
      if (def.category === 'connector') return 'external';
      if (def.symbol === 'ic_generic' || def.symbol === 'ic8') {
        return OPEN_DRAIN_NAME.test(pin.name) ? 'open_drain' : 'bidirectional';
      }
      return 'passive';
  }
}

export type PinConflict = 'error' | 'warning' | null;

const pair = (a: ResolvedPinType, b: ResolvedPinType) => [a, b].sort().join('|');

const CONFLICTS = new Map<string, PinConflict>([
  [pair('output', 'output'), 'error'],
  [pair('output', 'power_out'), 'error'],
  [pair('output', 'open_drain'), 'warning'],
  [pair('output', 'ground'), 'error'],
  [pair('power_out', 'power_out'), 'error'],
  [pair('power_out', 'ground'), 'error'],
  [pair('power_out', 'open_drain'), 'error'],
  [pair('power_out', 'bidirectional'), 'warning'],
]);

export function pinConflict(a: ResolvedPinType, b: ResolvedPinType): PinConflict {
  if (a === 'no_connect' || b === 'no_connect') return 'error';
  return CONFLICTS.get(pair(a, b)) ?? null;
}

export const PIN_TYPE_LABEL: Record<ResolvedPinType, { tr: string; en: string }> = {
  passive: { tr: 'pasif', en: 'passive' },
  input: { tr: 'giriş', en: 'input' },
  output: { tr: 'çıkış', en: 'output' },
  bidirectional: { tr: 'çift yönlü', en: 'bidirectional' },
  open_drain: { tr: 'açık drain', en: 'open drain' },
  power_in: { tr: 'güç girişi', en: 'power input' },
  power_out: { tr: 'güç çıkışı', en: 'power output' },
  external: { tr: 'harici', en: 'external' },
  ground: { tr: 'toprak', en: 'ground' },
  no_connect: { tr: 'bağlanmaz', en: 'no-connect' },
};
