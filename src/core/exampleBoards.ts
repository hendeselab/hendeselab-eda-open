/**
 * Ready-made circuits that can be built as they are: complete part lists with order codes, values
 * worked out on the sheet, supply decoupling, protection and a routed two-layer board. Each board
 * is a list of framed blocks with one row per part; `referenceBoard.ts` draws it and
 * `exampleRoutes.ts` holds its copper (made with `npm run examples:route`).
 */
import { EXAMPLE_ROUTES } from './exampleRoutes';
import { type SectionBoardSpec, buildSectionBoard } from './referenceBoard';
import type { NetClass, ProjectGraph } from './types';

const DATE = '2026-12-27';
const [CYAN, GOLD, VIOLET, GREEN] = ['#20B1C8', '#E6A444', '#8B5CF6', '#10B981'];

const signal = (): NetClass => ({
  id: 'nc-default', name: 'Default', minWidthMm: 0.2, clearanceMm: 0.2, viaDiameterMm: 0.6, viaDrillMm: 0.3, nets: [],
});
const power = (nets: string[], minWidthMm = 0.4, more: Partial<NetClass> = {}): NetClass => ({
  id: `nc-${(more.name ?? 'Power').toLowerCase()}`, name: 'Power', minWidthMm, clearanceMm: 0.2, viaDiameterMm: 0.8, viaDrillMm: 0.4, nets, ...more,
});
const GND_BOTH: SectionBoardSpec['board']['zones'] = [
  { name: 'GND alt', netName: 'GND', layer: 'B.Cu', priority: 0 },
  { name: 'GND üst', netName: 'GND', layer: 'F.Cu', priority: 0 },
];
const rect = (x: number, y: number, x2: number, y2: number) => [
  { xMm: x, yMm: y }, { xMm: x2, yMm: y }, { xMm: x2, yMm: y2 }, { xMm: x, yMm: y2 },
];
/** Outline from x/y pairs */
const outline = (...v: number[]) => Array.from({ length: v.length / 2 }, (_, i) => ({ xMm: v[i * 2], yMm: v[i * 2 + 1] }));

export type ExampleId =
  | 'usb-uart' | 'lipo-charger' | 'buck-12v-5v' | 'power-monitor' | 'adc-4ch' | 'env-sensor' | 'can-node'
  | 'relay-2ch' | 'pwm-dimmer' | 'loop-4-20ma' | 'dual-motor' | 'esp32-s3' | 'rf-pad-10db';

export const EXAMPLE_BOARDS: Record<ExampleId, SectionBoardSpec> = {
  'usb-uart': {
    key: 'usbuart',
    uuid: 'hleda-proj-usb-uart-012',
    name: 'USB_UART_Converter',
    description: 'USB-C → 3.3 V UART dönüştürücü: CH340C, USBLC6-2 ESD koruma, AP2112K LDO, TX/RX LED.',
    sheetName: '1. USB-UART Dönüştürücü',
    date: DATE,
    sections: [
      {
        title: 'USB-C & ESD', color: CYAN,
        parts: [
          { ref: 'J1', def: 'usb_c_16p', value: 'USB-C', sch: [0, 0], pcb: [5.3, 12, 90], nets: { '1': 'GND', '2': 'VBUS', '5': 'CC1', '6': 'USB_DP', '7': 'USB_DN', '8': 'CC2', S1: 'GND' } },
          { ref: 'U1', def: 'usblc6_esd', value: 'USBLC6-2SC6', sch: [14, 1], pcb: [16.2, 12, 0], nets: { '1': 'USB_DP', '2': 'GND', '3': 'USB_DN', '4': 'D_N', '5': 'VBUS', '6': 'D_P' } },
          { ref: 'R1', def: 'resistor_0603', value: '5k1', sch: [3, 8], pcb: [13.5, 5.8, 0], nets: { '1': 'CC1', '2': 'GND' } },
          { ref: 'R2', def: 'resistor_0603', value: '5k1', sch: [13, 8], pcb: [13.5, 18.2, 0], nets: { '1': 'CC2', '2': 'GND' } },
        ],
      },
      {
        title: 'USB-UART KÖPRÜSÜ', color: VIOLET,
        parts: [
          { ref: 'U3', def: 'ic_ch340c', value: 'CH340C', sch: [0, 0], pcb: [28.5, 14.2, 0], nets: { '1': 'GND', '2': 'TXD', '3': 'RXD', '4': '+3V3', '5': 'D_P', '6': 'D_N', '13': 'DTR', '14': 'RTS', '16': '+3V3' } },
          { ref: 'J2', def: 'header6', value: 'UART_3V3', sch: [11, 0], pcb: [45, 12, 0], nets: { '1': 'GND', '2': 'RTS', '3': '+3V3', '4': 'TXD', '5': 'RXD', '6': 'DTR' } },
        ],
      },
      {
        title: '3.3 V BESLEME', color: GOLD,
        notes: ['AP2112K: Iout ≤ 600 mA'],
        parts: [
          { ref: 'C1', def: 'cap_0603_1u', value: '1u', sch: [0, 1, 90], pcb: [19, 4.5, 90], nets: { '1': 'VBUS', '2': 'GND' } },
          { ref: 'U2', def: 'ldo_ap2112', value: 'AP2112K-3.3', sch: [10, 0], pcb: [23, 4.5, 0], nets: { '1': 'VBUS', '2': 'GND', '3': 'VBUS', '5': '+3V3' } },
          { ref: 'C2', def: 'cap_0603_1u', value: '1u', sch: [17, 2, 90], pcb: [27, 4.5, 90], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'C3', def: 'cap_0603_100n', value: '100n', sch: [21, 2, 90], pcb: [22.4, 13.6, 90], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'C4', def: 'cap_0603_10u', value: '10u', sch: [25, 2, 90], pcb: [35, 9.4, 0], nets: { '1': '+3V3', '2': 'GND' } },
        ],
      },
      {
        title: 'TX / RX LED', color: GREEN,
        notes: ['I(LED) = (3.3 − 2.1) V / 1 kΩ = 1.2 mA'],
        parts: [
          { ref: 'R3', def: 'resistor_0603', value: '1k', sch: [0, 0], pcb: [35.5, 13, 0], nets: { '1': '+3V3', '2': 'TX_A' } },
          { ref: 'D1', def: 'led_green_0603', value: 'TX', sch: [6, 0], pcb: [39.8, 13, 0], nets: { '1': 'TX_A', '2': 'TXD' } },
          { ref: 'R4', def: 'resistor_0603', value: '1k', sch: [0, 5], pcb: [35.5, 16, 0], nets: { '1': '+3V3', '2': 'RX_A' } },
          { ref: 'D2', def: 'led_blue_0603', value: 'RX', sch: [6, 5], pcb: [39.8, 16, 0], nets: { '1': 'RX_A', '2': 'RXD' } },
        ],
      },
    ],
    netClasses: [signal(), power(['VBUS', '+3V3', 'GND'])],
    board: { w: 48, h: 24, holes: [], zones: GND_BOTH },
  },

  'lipo-charger': {
    key: 'lipo',
    uuid: 'hleda-proj-lipo-charger-013',
    name: 'LiPo_Charger_Power_Path',
    description: 'USB-C LiPo şarj kartı: TP4056 500 mA, P-MOSFET güç yolu, AP2112K 3.3 V çıkış.',
    sheetName: '1. LiPo Şarj & Güç Yolu',
    date: DATE,
    sections: [
      {
        title: 'USB-C GİRİŞ', color: CYAN,
        parts: [
          { ref: 'J1', def: 'usb_c_16p', value: 'USB-C 5V', sch: [0, 0], pcb: [5.3, 13, 90], nets: { '1': 'GND', '2': 'VBUS', '5': 'CC1', '8': 'CC2', S1: 'GND' } },
          { ref: 'R1', def: 'resistor_0603', value: '5k1', sch: [12, -2], pcb: [13.5, 6.5, 0], nets: { '1': 'CC1', '2': 'GND' } },
          { ref: 'R2', def: 'resistor_0603', value: '5k1', sch: [12, 2], pcb: [13.5, 19.5, 0], nets: { '1': 'CC2', '2': 'GND' } },
        ],
      },
      {
        title: 'ŞARJ (CC/CV 4.2 V)', color: VIOLET,
        notes: ['Ibat = 1200 V / R3 = 1200 / 2.4 kΩ = 500 mA'],
        parts: [
          { ref: 'C1', def: 'cap_0603_10u', value: '10u', sch: [0, 1, 90], pcb: [14.8, 9.6, 90], nets: { '1': 'VBUS', '2': 'GND' } },
          { ref: 'U1', def: 'charger_tp4056', value: 'TP4056', sch: [10, 0], pcb: [21, 13, 0], nets: { '1': 'GND', '2': 'PROG', '3': 'GND', '4': 'VBUS', '5': 'VBAT', '6': 'STDBY', '7': 'CHRG', '8': 'VBUS', '9': 'GND' } },
          { ref: 'R3', def: 'resistor_0603', value: '2k4', sch: [13, 7], pcb: [14.8, 14.6, 90], nets: { '1': 'PROG', '2': 'GND' } },
          { ref: 'R4', def: 'resistor_0603', value: '1k', sch: [21, -2], pcb: [20, 4, 0], nets: { '1': 'VBUS', '2': 'CHG_A' } },
          { ref: 'D1', def: 'led_red_0603', value: 'CHARGE', sch: [27, -2], pcb: [24.5, 4, 0], nets: { '1': 'CHG_A', '2': 'CHRG' } },
          { ref: 'R5', def: 'resistor_0603', value: '1k', sch: [21, 3], pcb: [20, 7, 0], nets: { '1': 'VBUS', '2': 'FULL_A' } },
          { ref: 'D2', def: 'led_green_0603', value: 'FULL', sch: [27, 3], pcb: [24.5, 7, 0], nets: { '1': 'FULL_A', '2': 'STDBY' } },
        ],
      },
      {
        title: 'GÜÇ YOLU & 3.3 V', color: GOLD,
        notes: ['USB varken yük USB’den, yokken pilden beslenir (Q1 iletime geçer)'],
        parts: [
          { ref: 'Q1', def: 'pmos', value: 'AO3401A', sch: [0, 0], pcb: [32.2, 14.5, 0], nets: { '1': 'VBUS', '2': 'VSYS', '3': 'VBAT' } },
          { ref: 'D3', def: 'diode', value: '1N5819W', sch: [8, -2], pcb: [32.2, 9.5, 0], nets: { '1': 'VBUS', '2': 'VSYS' } },
          { ref: 'R6', def: 'resistor_0603', value: '100k', sch: [8, 3], pcb: [32.2, 19, 0], nets: { '1': 'VBUS', '2': 'GND' } },
          { ref: 'C3', def: 'cap_0603_10u', value: '10u', sch: [14, 1, 90], pcb: [37, 12.5, 90], nets: { '1': 'VSYS', '2': 'GND' } },
          { ref: 'U2', def: 'ldo_ap2112', value: 'AP2112K-3.3', sch: [24, -1], pcb: [41, 12.5, 0], nets: { '1': 'VSYS', '2': 'GND', '3': 'VSYS', '5': '+3V3' } },
          { ref: 'C4', def: 'cap_0603_10u', value: '10u', sch: [30, 1, 90], pcb: [45, 12.5, 90], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'J3', def: 'terminal_2p', value: '3V3 OUT', sch: [35, -1], pcb: [45, 25.3, 0], nets: { '1': '+3V3', '2': 'GND' } },
        ],
      },
      {
        title: 'PİL', color: GREEN,
        parts: [
          { ref: 'J2', def: 'terminal_2p', value: 'LiPo 1S', sch: [0, 1], pcb: [22, 25.3, 0], nets: { '1': 'VBAT', '2': 'GND' } },
          { ref: 'C2', def: 'cap_0603_10u', value: '10u', sch: [7, 3, 90], pcb: [27.2, 15.5, 90], nets: { '1': 'VBAT', '2': 'GND' } },
        ],
      },
    ],
    netClasses: [signal(), power(['VBUS', 'VBAT', 'VSYS', '+3V3', 'GND'])],
    board: { w: 52, h: 31, holes: [], zones: GND_BOTH },
  },

  'buck-12v-5v': {
    key: 'buck5',
    uuid: 'hleda-proj-buck-12-5-014',
    name: 'Buck_12V_to_5V_3A',
    description: '12 V → 5 V / 3 A senkron buck: TPS54302, ters kutup ve aşırı gerilim koruması, SRP7050 bobin.',
    sheetName: '1. 12 V → 5 V Buck Dönüştürücü',
    date: DATE,
    sections: [
      {
        title: 'GİRİŞ & KORUMA', color: GOLD,
        notes: ['Vin = 9–12 V · ters kutup: SS54 · darbe: SMBJ12A'],
        parts: [
          { ref: 'J1', def: 'conn_barrel_dc', value: '12V DC', sch: [0, 0], pcb: [8.4, 15, 90], nets: { '1': 'VIN_RAW', '2': 'GND', '3': 'GND' } },
          { ref: 'D1', def: 'diode_ss54', value: 'SS54', sch: [13, 0, 180], pcb: [22, 6.5, 180], nets: { '1': 'VIN', '2': 'VIN_RAW' } },
          { ref: 'D2', def: 'tvs_smbj12a', value: 'SMBJ12A', sch: [18, 3, 90], pcb: [22, 15, 90], nets: { '1': 'VIN', '2': 'GND' } },
          { ref: 'C1', def: 'cap_1206_47u', value: '10u', sch: [23, 3, 90], pcb: [27.2, 15, 90], nets: { '1': 'VIN', '2': 'GND' } },
          { ref: 'C2', def: 'cap_1206_47u', value: '10u', sch: [27, 3, 90], pcb: [30.4, 15, 90], nets: { '1': 'VIN', '2': 'GND' } },
          { ref: 'C3', def: 'cap_0603_100n', value: '100n', sch: [31, 3, 90], pcb: [33.2, 18.4, 0], nets: { '1': 'VIN', '2': 'GND' } },
        ],
      },
      {
        title: 'BUCK 400 kHz', color: VIOLET,
        notes: ['Vout = 0.596 V × (1 + 100k / 13.3k) = 5.08 V', 'ΔIL = (12 − 5) × 5 / (12 × 10 µH × 400 kHz) = 0.73 A'],
        parts: [
          { ref: 'U1', def: 'buck_tps54302', value: 'TPS54302', sch: [0, 0], pcb: [34.6, 14, 0], nets: { '1': 'GND', '2': 'SW', '3': 'VIN', '4': 'FB', '6': 'BOOT' } },
          { ref: 'C4', def: 'cap_0603_100n', value: '100n', sch: [9, 4], pcb: [38, 13, 0], nets: { '1': 'BOOT', '2': 'SW' } },
          { ref: 'L1', def: 'inductor_power_22u_6a', value: '10u', mpn: 'SRP7050TA-100M', sch: [14, -1], pcb: [44, 9, 0], nets: { '1': 'SW', '2': '+5V' } },
          { ref: 'R1', def: 'resistor_0603', value: '100k', sch: [18, 2, 90], pcb: [39.5, 17.6, 0], nets: { '1': '+5V', '2': 'FB' } },
          { ref: 'R2', def: 'resistor_0603', value: '13.3k', sch: [18, 7, 90], pcb: [39.5, 20.4, 0], nets: { '1': 'FB', '2': 'GND' } },
          { ref: 'C5', def: 'cap_0805_22u', value: '22u', sch: [23, 2, 90], pcb: [50.5, 11.5, 90], nets: { '1': '+5V', '2': 'GND' } },
          { ref: 'C6', def: 'cap_0805_22u', value: '22u', sch: [27, 2, 90], pcb: [53, 11.5, 90], nets: { '1': '+5V', '2': 'GND' } },
          { ref: 'J2', def: 'terminal_2p', value: '5V 3A', sch: [31, 0], pcb: [58, 20, 90], nets: { '1': '+5V', '2': 'GND' } },
          { ref: 'R3', def: 'resistor_0603', value: '1k', sch: [23, 8], pcb: [46.5, 21, 0], nets: { '1': '+5V', '2': 'PWR_A' } },
          { ref: 'D3', def: 'led_green_0603', value: '5V OK', sch: [29, 8], pcb: [46.5, 24, 180], nets: { '1': 'PWR_A', '2': 'GND' } },
        ],
      },
    ],
    netClasses: [signal(), power(['VIN_RAW', 'VIN', '+5V', 'GND', 'SW'])],
    board: {
      w: 64,
      h: 30,
      holes: [[3.5, 3.5], [60.5, 3.5], [51.5, 26.5]],
      zones: [
        ...GND_BOTH,
        { name: 'VIN', netName: 'VIN', layer: 'F.Cu', priority: 2, polygonMm: outline(23.7, 4.8, 27.2, 4.8, 27.2, 10, 31.6, 10, 31.6, 14.5, 34, 14.5, 34, 15.4, 19, 15.4, 19, 10, 23.7, 10), config: { connectionType: 'solid' } },
        { name: 'VIN_RAW', netName: 'VIN_RAW', layer: 'F.Cu', priority: 2, polygonMm: outline(13.2, 4.8, 20, 4.8, 20, 9.4, 16.6, 9.4, 16.6, 16.2, 13.2, 16.2), config: { connectionType: 'solid' } },
        { name: 'SW', netName: 'SW', layer: 'F.Cu', priority: 3, polygonMm: outline(33.1, 13.65, 33.95, 13.65, 33.95, 6, 42.6, 6, 42.6, 13.6, 38.2, 13.6, 38.2, 11.9, 35.1, 11.9, 35.1, 14.35, 33.1, 14.35), config: { connectionType: 'solid' } },
        { name: '+5V', netName: '+5V', layer: 'F.Cu', priority: 2, polygonMm: outline(45.4, 6.5, 62.4, 6.5, 62.4, 19.3, 55.2, 19.3, 55.2, 11.6, 45.4, 11.6), config: { connectionType: 'solid' } },
      ],
    },
  },

  'power-monitor': {
    key: 'pmon',
    uuid: 'hleda-proj-power-monitor-015',
    name: 'INA226_Power_Monitor',
    description: 'I²C akım / gerilim / güç ölçer: INA226, 10 mΩ şönt, 0–36 V hat, ±8.19 A tam ölçek, Qwiic.',
    sheetName: '1. INA226 Güç Ölçer',
    date: DATE,
    sections: [
      {
        title: 'ÖLÇÜLEN HAT (0–36 V)', color: GOLD,
        notes: ['Tam ölçek: 81.92 mV / 10 mΩ = 8.19 A · P(R1) = 0.25 W @ 5 A', 'Şönt filtresi: 2 × 10 Ω + 100 nF → fc ≈ 80 kHz'],
        parts: [
          { ref: 'J1', def: 'terminal_2p', value: 'SOURCE', sch: [0, 1], pcb: [5.6, 13, 90], nets: { '1': 'SRC_P', '2': 'GND' } },
          { ref: 'R1', def: 'res_2512_shunt_10m', value: '0.01', sch: [14, 0], pcb: [25, 10.5, 0], nets: { '1': 'SRC_P', '2': 'LOAD_P' } },
          { ref: 'J2', def: 'terminal_2p', value: 'LOAD', sch: [27, -1, 180], pcb: [44.4, 13, 90], nets: { '1': 'LOAD_P', '2': 'GND' } },
          { ref: 'R2', def: 'resistor_0603', value: '10', sch: [8, 4, 90], pcb: [21.6, 16, 90], nets: { '1': 'SRC_P', '2': 'IN_P' } },
          { ref: 'R3', def: 'resistor_0603', value: '10', sch: [20, 4, 90], pcb: [28.4, 16, 90], nets: { '1': 'LOAD_P', '2': 'IN_N' } },
          { ref: 'C1', def: 'cap_0603_100n', value: '100n', sch: [14, 7], pcb: [25, 18, 0], nets: { '1': 'IN_P', '2': 'IN_N' } },
        ],
      },
      {
        title: 'INA226 · I²C 0x40', color: VIOLET,
        parts: [
          { ref: 'U1', def: 'power_ina226', value: 'INA226', sch: [0, 0], pcb: [25, 22.6, 90], nets: { '1': 'GND', '2': 'GND', '3': 'ALERT', '4': 'SDA', '5': 'SCL', '6': '+3V3', '7': 'GND', '8': 'LOAD_P', '9': 'IN_N', '10': 'IN_P' } },
          { ref: 'C2', def: 'cap_0603_100n', value: '100n', sch: [9, 1, 90], pcb: [31, 21.5, 0], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'R4', def: 'resistor_0603', value: '4k7', sch: [14, 1, 90], pcb: [16.5, 23.5, 90], nets: { '1': '+3V3', '2': 'SDA' } },
          { ref: 'R5', def: 'resistor_0603', value: '4k7', sch: [18, 1, 90], pcb: [14, 23.5, 90], nets: { '1': '+3V3', '2': 'SCL' } },
          { ref: 'R6', def: 'resistor_0603', value: '10k', sch: [22, 1, 90], pcb: [19, 23.5, 90], nets: { '1': '+3V3', '2': 'ALERT' } },
          { ref: 'J3', def: 'conn_jst_sh_qwiic', value: 'QWIIC', sch: [31, 0], pcb: [37, 29, 0], nets: { '1': 'GND', '2': '+3V3', '3': 'SDA', '4': 'SCL' } },
          { ref: 'J4', def: 'header6', value: 'I2C', sch: [40, 0], pcb: [22, 31.2, 90], nets: { '1': '+3V3', '2': 'SDA', '3': 'SCL', '4': 'ALERT', '5': 'GND', '6': 'GND' } },
        ],
      },
    ],
    netClasses: [signal(), power(['+3V3', 'GND']), power(['SRC_P', 'LOAD_P'], 0.4, { name: 'Line' })],
    board: {
      w: 50,
      h: 34,
      holes: [[3.5, 30.5], [46.5, 30.5], [3.5, 3.5], [46.5, 3.5]],
      zones: [
        ...GND_BOTH,
        ...(['F.Cu', 'B.Cu'] as const).flatMap((layer) => [
          { name: `SRC ${layer}`, netName: 'SRC_P', layer, priority: 2, polygonMm: rect(3.6, 7, 23, 12.6), config: { connectionType: 'solid' as const } },
          { name: `LOAD ${layer}`, netName: 'LOAD_P', layer, priority: 2, polygonMm: rect(27, 7, 46.4, 12.6), config: { connectionType: 'solid' as const } },
        ]),
      ],
    },
  },

  'adc-4ch': {
    key: 'adc4',
    uuid: 'hleda-proj-adc-4ch-016',
    name: 'ADC_4CH_0_10V',
    description: '4 kanal 0–10 V analog giriş kartı: ADS1115 16-bit, bölücü + RC filtre, Qwiic I²C.',
    sheetName: '1. 4 Kanal 0–10 V Analog Giriş',
    date: DATE,
    sections: [
      {
        title: 'KANAL 0 – 1', color: CYAN,
        parts: [
          { ref: 'J1', def: 'conn_terminal_3p', value: 'AIN0 AIN1 GND', sch: [0, 0], pcb: [5.4, 11, 90], nets: { '1': 'IN0', '2': 'IN1', '3': 'GND' } },
          { ref: 'R1', def: 'resistor_0603', value: '30k', sch: [12, 0], pcb: [14, 5, 0], nets: { '1': 'IN0', '2': 'AIN0' } },
          { ref: 'R2', def: 'resistor_0603', value: '10k', sch: [17, 3, 90], pcb: [18.6, 5.8, 90], nets: { '1': 'AIN0', '2': 'GND' } },
          { ref: 'C1', def: 'cap_0603_100n', value: '100n', sch: [21, 3, 90], pcb: [21.4, 5.8, 90], nets: { '1': 'AIN0', '2': 'GND' } },
          { ref: 'R3', def: 'resistor_0603', value: '30k', sch: [30, 0], pcb: [14, 10.5, 0], nets: { '1': 'IN1', '2': 'AIN1' } },
          { ref: 'R4', def: 'resistor_0603', value: '10k', sch: [35, 3, 90], pcb: [18.6, 11.3, 90], nets: { '1': 'AIN1', '2': 'GND' } },
          { ref: 'C2', def: 'cap_0603_100n', value: '100n', sch: [39, 3, 90], pcb: [21.4, 11.3, 90], nets: { '1': 'AIN1', '2': 'GND' } },
        ],
      },
      {
        title: 'KANAL 2 – 3', color: CYAN,
        notes: ['Kazanç = 10k / (30k + 10k) = 1/4 → 10 V = 2.5 V · fc = 1 / (2π × 7.5 kΩ × 100 nF) = 212 Hz'],
        parts: [
          { ref: 'J2', def: 'conn_terminal_3p', value: 'AIN2 AIN3 GND', sch: [0, 0], pcb: [5.4, 28, 90], nets: { '1': 'IN2', '2': 'IN3', '3': 'GND' } },
          { ref: 'R5', def: 'resistor_0603', value: '30k', sch: [12, 0], pcb: [14, 24.5, 0], nets: { '1': 'IN2', '2': 'AIN2' } },
          { ref: 'R6', def: 'resistor_0603', value: '10k', sch: [17, 3, 90], pcb: [18.6, 25.3, 90], nets: { '1': 'AIN2', '2': 'GND' } },
          { ref: 'C3', def: 'cap_0603_100n', value: '100n', sch: [21, 3, 90], pcb: [21.4, 25.3, 90], nets: { '1': 'AIN2', '2': 'GND' } },
          { ref: 'R7', def: 'resistor_0603', value: '30k', sch: [30, 0], pcb: [14, 30, 0], nets: { '1': 'IN3', '2': 'AIN3' } },
          { ref: 'R8', def: 'resistor_0603', value: '10k', sch: [35, 3, 90], pcb: [18.6, 30.8, 90], nets: { '1': 'AIN3', '2': 'GND' } },
          { ref: 'C4', def: 'cap_0603_100n', value: '100n', sch: [39, 3, 90], pcb: [21.4, 30.8, 90], nets: { '1': 'AIN3', '2': 'GND' } },
        ],
      },
      {
        title: 'ADS1115 · I²C 0x48', color: VIOLET,
        parts: [
          { ref: 'U1', def: 'adc_ads1115', value: 'ADS1115', sch: [0, 0], pcb: [30, 18.5, 0], nets: { '1': 'GND', '2': 'ALERT', '3': 'GND', '4': 'AIN0', '5': 'AIN1', '6': 'AIN2', '7': 'AIN3', '8': '+3V3', '9': 'SDA', '10': 'SCL' } },
          { ref: 'C5', def: 'cap_0603_100n', value: '100n', sch: [9, 1, 90], pcb: [35.5, 18.5, 0], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'C6', def: 'cap_0603_10u', value: '10u', sch: [13, 1, 90], pcb: [35.5, 21.5, 0], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'R9', def: 'resistor_0603', value: '4k7', sch: [17, 1, 90], pcb: [33, 11, 90], nets: { '1': '+3V3', '2': 'SDA' } },
          { ref: 'R10', def: 'resistor_0603', value: '4k7', sch: [21, 1, 90], pcb: [30, 11, 90], nets: { '1': '+3V3', '2': 'SCL' } },
          { ref: 'R11', def: 'resistor_0603', value: '10k', sch: [25, 1, 90], pcb: [27, 11, 90], nets: { '1': '+3V3', '2': 'ALERT' } },
          { ref: 'J3', def: 'conn_jst_sh_qwiic', value: 'QWIIC', sch: [34, 0], pcb: [47, 11, 270], nets: { '1': 'GND', '2': '+3V3', '3': 'SDA', '4': 'SCL' } },
          { ref: 'J4', def: 'header6', value: 'I2C', sch: [43, 0], pcb: [47.5, 27, 0], nets: { '1': '+3V3', '2': 'SDA', '3': 'SCL', '4': 'ALERT', '5': 'GND', '6': 'GND' } },
        ],
      },
    ],
    netClasses: [signal(), power(['+3V3', 'GND'])],
    board: { w: 51, h: 39, holes: [[47.5, 3.5], [28, 3.5], [28, 35.5]], zones: GND_BOTH },
  },

  'env-sensor': {
    key: 'env',
    uuid: 'hleda-proj-env-sensor-017',
    name: 'BME688_Qwiic_Sensor',
    description: 'Sıcaklık, nem, basınç ve gaz sensörü kartı: BME688, iki Qwiic konnektör, I²C 0x76.',
    sheetName: '1. BME688 Ortam Sensörü',
    date: DATE,
    sections: [
      {
        title: 'SENSÖR & QWIIC', color: CYAN,
        notes: ['SDO = GND → 0x76 · CSB = 3V3 → I²C'],
        parts: [
          { ref: 'J1', def: 'conn_jst_sh_qwiic', value: 'QWIIC', sch: [0, 0], pcb: [4, 10, 90], nets: { '1': 'GND', '2': '+3V3', '3': 'SDA', '4': 'SCL' } },
          { ref: 'U1', def: 'sensor_bme688', value: 'BME688', sch: [13, 0], pcb: [16, 10, 0], nets: { '1': 'GND', '2': '+3V3', '3': 'SDA', '4': 'SCL', '5': 'GND', '6': '+3V3', '7': 'GND', '8': '+3V3' } },
          { ref: 'J2', def: 'conn_jst_sh_qwiic', value: 'QWIIC', sch: [26, 0], pcb: [28, 10, 270], nets: { '1': 'GND', '2': '+3V3', '3': 'SDA', '4': 'SCL' } },
        ],
      },
      {
        title: 'BESLEME · I²C PULL-UP · LED', color: GOLD,
        parts: [
          { ref: 'C1', def: 'cap_0603_100n', value: '100n', sch: [0, 0, 90], pcb: [20.6, 8, 90], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'C2', def: 'cap_0603_100n', value: '100n', sch: [4, 0, 90], pcb: [20.6, 12, 90], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'R1', def: 'resistor_0603', value: '4k7', sch: [8, 0, 90], pcb: [11, 7.5, 90], nets: { '1': '+3V3', '2': 'SDA' } },
          { ref: 'R2', def: 'resistor_0603', value: '4k7', sch: [12, 0, 90], pcb: [11, 12.5, 90], nets: { '1': '+3V3', '2': 'SCL' } },
          { ref: 'R3', def: 'resistor_0603', value: '1k', sch: [19, 0], pcb: [13.5, 17, 0], nets: { '1': '+3V3', '2': 'PWR_A' } },
          { ref: 'D1', def: 'led_green_0603', value: 'PWR', sch: [25, 0], pcb: [18, 17, 0], nets: { '1': 'PWR_A', '2': 'GND' } },
        ],
      },
    ],
    netClasses: [signal(), power(['+3V3', 'GND'])],
    board: { w: 32, h: 20, holes: [], zones: GND_BOTH },
  },

  'can-node': {
    key: 'can',
    uuid: 'hleda-proj-can-node-018',
    name: 'CAN_Transceiver_3V3',
    description: '3.3 V CAN alıcı-verici modülü: SN65HVD230, atlamayla seçilen bölünmüş 120 Ω sonlandırma.',
    sheetName: '1. CAN Alıcı-Verici',
    date: DATE,
    sections: [
      {
        title: 'MCU & ALICI-VERİCİ', color: VIOLET,
        notes: ['R1 = 10 kΩ → eğim ≈ 15 V/µs'],
        parts: [
          { ref: 'J1', def: 'header6', value: 'MCU', sch: [0, 0], pcb: [3.4, 12, 0], nets: { '1': '+3V3', '2': 'GND', '3': 'CAN_TX', '4': 'CAN_RX', '5': 'CAN_RS', '6': 'GND' } },
          { ref: 'U1', def: 'ic_can_sn65hvd230', value: 'SN65HVD230', sch: [13, 0], pcb: [15, 12, 0], nets: { '1': 'CAN_TX', '2': 'GND', '3': '+3V3', '4': 'CAN_RX', '6': 'CANL', '7': 'CANH', '8': 'CAN_RS' } },
          { ref: 'R1', def: 'resistor_0603', value: '10k', sch: [21, 4, 90], pcb: [15, 6, 0], nets: { '1': 'CAN_RS', '2': 'GND' } },
        ],
      },
      {
        title: 'BESLEME', color: GOLD,
        parts: [
          { ref: 'C1', def: 'cap_0603_100n', value: '100n', sch: [0, 0, 90], pcb: [9.4, 12.6, 90], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'C2', def: 'cap_0603_10u', value: '10u', sch: [4, 0, 90], pcb: [9.4, 17.4, 90], nets: { '1': '+3V3', '2': 'GND' } },
        ],
      },
      {
        title: 'BÖLÜNMÜŞ SONLANDIRMA & HAT', color: CYAN,
        notes: ['JP1 takılı: hat uçta 120 Ω ile sonlanır'],
        parts: [
          { ref: 'R2', def: 'resistor_0603', value: '60.4', sch: [0, 0, 90], pcb: [22.6, 8, 90], nets: { '1': 'CANH', '2': 'TERM_M' } },
          { ref: 'R3', def: 'resistor_0603', value: '60.4', sch: [0, 5, 90], pcb: [22.6, 12, 90], nets: { '1': 'TERM_M', '2': 'TERM_L' } },
          { ref: 'C3', def: 'cap_0603_100n', value: '4n7', mpn: 'CL10B472KB8NNNC', sch: [6, 5, 90], pcb: [25.4, 9.8, 90], nets: { '1': 'TERM_M', '2': 'GND' } },
          { ref: 'JP1', def: 'jumper_2p', value: '120R', sch: [12, 2], pcb: [23.6, 18, 0], nets: { '1': 'TERM_L', '2': 'CANL' } },
          { ref: 'J2', def: 'conn_terminal_3p', value: 'CANH CANL GND', sch: [24, 1], pcb: [34.4, 12, 90], nets: { '1': 'CANH', '2': 'CANL', '3': 'GND' } },
        ],
      },
    ],
    netClasses: [signal(), power(['+3V3', 'GND'])],
    board: { w: 40, h: 24, holes: [], zones: GND_BOTH },
  },

  'relay-2ch': {
    key: 'relay2',
    uuid: 'hleda-proj-relay-2ch-019',
    name: 'Relay_2CH_Isolated',
    description: '2 kanal opto-izoleli röle kartı: PC817, MMBT2222A sürücü, SRD-05VDC röle. Kontaklar 30 VDC / 5 A için yönlendirildi.',
    sheetName: '1. İzoleli 2 Kanal Röle',
    date: DATE,
    sections: [
      {
        title: 'İZOLE GİRİŞ (3.3–5 V)', color: CYAN,
        notes: ['I(opto) = (3.3 − 1.2) V / 470 Ω = 4.5 mA'],
        parts: [
          { ref: 'J1', def: 'conn_terminal_3p', value: 'IN1 IN2 GND', sch: [0, 0], pcb: [5.6, 28, 90], nets: { '1': 'IN1', '2': 'IN2', '3': 'GND_IN' } },
        ],
      },
      {
        title: '5 V BESLEME', color: GOLD,
        notes: ['I(bobin) = 5 V / 70 Ω = 71 mA · Ib ≈ 4 mA'],
        parts: [
          { ref: 'J2', def: 'terminal_2p', value: '5V', sch: [0, 1], pcb: [38, 28, 90], nets: { '1': '+5V', '2': 'GND' } },
          { ref: 'C1', def: 'cap_elec_470u', value: '470u', sch: [7, 3, 90], pcb: [49, 28, 90], nets: { '1': '+5V', '2': 'GND' } },
          { ref: 'C2', def: 'cap_0603_100n', value: '100n', sch: [12, 3, 90], pcb: [56, 28, 90], nets: { '1': '+5V', '2': 'GND' } },
        ],
      },
      {
        title: 'RÖLE 1', color: VIOLET,
        parts: [
          { ref: 'R1', def: 'resistor_0603', value: '470', sch: [0, 0], pcb: [16, 11.7, 0], nets: { '1': 'IN1', '2': 'OPT1' } },
          { ref: 'U1', def: 'opto_pc817', value: 'PC817', sch: [9, 0], pcb: [24, 13, 0], nets: { '1': 'OPT1', '2': 'GND_IN', '3': 'DRV1', '4': '+5V' } },
          { ref: 'R2', def: 'resistor_0603', value: '1k', sch: [17, 1], pcb: [32.5, 14.3, 0], nets: { '1': 'DRV1', '2': 'B1' } },
          { ref: 'R3', def: 'resistor_0603', value: '10k', sch: [21, 4, 90], pcb: [32.5, 17, 0], nets: { '1': 'B1', '2': 'GND' } },
          { ref: 'Q1', def: 'bjt_npn', value: 'MMBT2222A', sch: [25, 1], pcb: [37.6, 15.3, 0], nets: { '1': 'B1', '2': 'GND', '3': 'COIL1' } },
          { ref: 'D1', def: 'diode_1n4148', value: '1N4148W', sch: [33, -1, 270], pcb: [42.4, 12.5, 270], nets: { '1': 'COIL1', '2': '+5V' } },
          { ref: 'K1', def: 'relay_srd_5v', value: 'SRD-05VDC-SL-C', sch: [42, -1], pcb: [57, 13, 0], nets: { '1': 'COM1', '2': '+5V', '3': 'NO1', '4': 'NC1', '5': 'COIL1' } },
          { ref: 'J3', def: 'conn_terminal_3p', value: 'NC COM NO', sch: [54, -1], pcb: [77, 13, 90], nets: { '1': 'NC1', '2': 'COM1', '3': 'NO1' } },
          { ref: 'R4', def: 'resistor_0603', value: '1k', sch: [39, 4], pcb: [32.5, 8, 0], nets: { '1': '+5V', '2': 'LED1' } },
          { ref: 'D2', def: 'led_red_0603', value: 'CH1', sch: [45, 4], pcb: [37, 8, 0], nets: { '1': 'LED1', '2': 'COIL1' } },
        ],
      },
      {
        title: 'RÖLE 2', color: VIOLET,
        notes: ['Kontak bakırı 30 VDC / 5 A içindir; şebeke gerilimi için uygun değildir'],
        parts: [
          { ref: 'R5', def: 'resistor_0603', value: '470', sch: [0, 0], pcb: [16, 41.7, 0], nets: { '1': 'IN2', '2': 'OPT2' } },
          { ref: 'U2', def: 'opto_pc817', value: 'PC817', sch: [9, 0], pcb: [24, 43, 0], nets: { '1': 'OPT2', '2': 'GND_IN', '3': 'DRV2', '4': '+5V' } },
          { ref: 'R6', def: 'resistor_0603', value: '1k', sch: [17, 1], pcb: [32.5, 44.3, 0], nets: { '1': 'DRV2', '2': 'B2' } },
          { ref: 'R7', def: 'resistor_0603', value: '10k', sch: [21, 4, 90], pcb: [32.5, 47, 0], nets: { '1': 'B2', '2': 'GND' } },
          { ref: 'Q2', def: 'bjt_npn', value: 'MMBT2222A', sch: [25, 1], pcb: [37.6, 45.3, 0], nets: { '1': 'B2', '2': 'GND', '3': 'COIL2' } },
          { ref: 'D3', def: 'diode_1n4148', value: '1N4148W', sch: [33, -1, 270], pcb: [42.4, 42.5, 270], nets: { '1': 'COIL2', '2': '+5V' } },
          { ref: 'K2', def: 'relay_srd_5v', value: 'SRD-05VDC-SL-C', sch: [42, -1], pcb: [57, 43, 0], nets: { '1': 'COM2', '2': '+5V', '3': 'NO2', '4': 'NC2', '5': 'COIL2' } },
          { ref: 'J4', def: 'conn_terminal_3p', value: 'NC COM NO', sch: [54, -1], pcb: [77, 43, 90], nets: { '1': 'NC2', '2': 'COM2', '3': 'NO2' } },
          { ref: 'R8', def: 'resistor_0603', value: '1k', sch: [39, 4], pcb: [32.5, 38, 0], nets: { '1': '+5V', '2': 'LED2' } },
          { ref: 'D4', def: 'led_red_0603', value: 'CH2', sch: [45, 4], pcb: [37, 38, 0], nets: { '1': 'LED2', '2': 'COIL2' } },
        ],
      },
    ],
    netClasses: [
      signal(),
      power(['+5V', 'GND', 'COIL1', 'COIL2']),
      power(['COM1', 'NO1', 'NC1', 'COM2', 'NO2', 'NC2'], 2.5, { name: 'Contact', clearanceMm: 0.8 }),
    ],
    board: {
      w: 84,
      h: 56,
      holes: [[3.5, 3.5], [80.5, 28], [3.5, 52.5]],
      zones: [
        { name: 'GND alt', netName: 'GND', layer: 'B.Cu', priority: 0, polygonMm: rect(29.5, 0.5, 66.5, 55.5) },
        { name: 'GND üst', netName: 'GND', layer: 'F.Cu', priority: 0, polygonMm: rect(29.5, 0.5, 66.5, 55.5) },
      ],
    },
  },

  'pwm-dimmer': {
    key: 'pwm',
    uuid: 'hleda-proj-pwm-dimmer-020',
    name: 'NE555_PWM_LED_Dimmer',
    description: '12 V LED / fan PWM kısıcı: NE555 1.3 kHz, %9–99 doluluk, AOD4184A MOSFET, serbest geçiş diyodu.',
    sheetName: '1. NE555 PWM Kısıcı',
    date: DATE,
    sections: [
      {
        title: '12 V GİRİŞ', color: GOLD,
        parts: [
          { ref: 'J1', def: 'terminal_2p', value: '12V IN', sch: [0, 1], pcb: [5.6, 10, 90], nets: { '1': '+12V', '2': 'GND' } },
          { ref: 'C1', def: 'cap_elec_470u', value: '470u', sch: [7, 3, 90], pcb: [16.5, 10, 90], nets: { '1': '+12V', '2': 'GND' } },
          { ref: 'C2', def: 'cap_0603_100n', value: '100n', sch: [12, 3, 90], pcb: [24, 14.5, 0], nets: { '1': '+12V', '2': 'GND' } },
        ],
      },
      {
        title: 'NE555 OSİLATÖR', color: VIOLET,
        notes: ['f = 1 / (0.693 × (1k + 10k) × 100 nF) = 1.31 kHz'],
        parts: [
          { ref: 'U1', def: 'ne555', value: 'NE555', sch: [0, 0], pcb: [24, 19.5, 0], nets: { '1': 'GND', '2': 'TIMING', '3': 'GATE_DRV', '4': '+12V', '5': 'CTRL', '6': 'TIMING', '7': 'DIS', '8': '+12V' } },
          { ref: 'C3', def: 'cap_0603_100n', value: '10n', sch: [8, 5, 90], pcb: [30, 22, 90], nets: { '1': 'CTRL', '2': 'GND' } },
        ],
      },
      {
        title: 'DOLULUK AYARI', color: CYAN,
        notes: ['RV1 ile %9 … %99 doluluk'],
        parts: [
          { ref: 'R1', def: 'resistor_0603', value: '1k', sch: [0, 0, 90], pcb: [15, 18, 0], nets: { '1': '+12V', '2': 'DIS' } },
          { ref: 'D1', def: 'diode_1n4148', value: '1N4148W', sch: [6, 3], pcb: [15, 21, 180], nets: { '1': 'DIS', '2': 'POT_A' } },
          { ref: 'D2', def: 'diode_1n4148', value: '1N4148W', sch: [6, 9, 180], pcb: [15, 24, 0], nets: { '1': 'POT_B', '2': 'DIS' } },
          { ref: 'RV1', def: 'potentiometer', value: '10k', sch: [13, 6, 90], pcb: [7, 24, 0], nets: { '1': 'POT_A', '2': 'TIMING', '3': 'POT_B' } },
          { ref: 'C4', def: 'cap_0603_100n', value: '100n', sch: [19, 9, 90], pcb: [18.6, 27.5, 0], nets: { '1': 'TIMING', '2': 'GND' } },
        ],
      },
      {
        title: 'GÜÇ KATI', color: GREEN,
        parts: [
          { ref: 'R2', def: 'resistor_0603', value: '100', sch: [0, 0], pcb: [32, 26, 0], nets: { '1': 'GATE_DRV', '2': 'GATE' } },
          { ref: 'R3', def: 'resistor_0603', value: '10k', sch: [4, 3, 90], pcb: [32, 28.6, 0], nets: { '1': 'GATE', '2': 'GND' } },
          { ref: 'Q1', def: 'power_nmos', value: 'AOD4184A', sch: [10, 0], pcb: [40.5, 23, 0], nets: { '1': 'GATE', '2': 'LED_N', '3': 'GND' } },
          { ref: 'D3', def: 'diode_ss34', value: 'SS34', sch: [16, 0, 270], pcb: [38, 11, 180], nets: { '1': 'LED_N', '2': '+12V' } },
          { ref: 'J2', def: 'conn_terminal_2p', value: 'LED OUT', sch: [23, 0], pcb: [52.4, 12, 90], nets: { '1': '+12V', '2': 'LED_N' } },
        ],
      },
    ],
    netClasses: [signal(), power(['+12V', 'LED_N', 'GND'])],
    board: {
      w: 58,
      h: 32,
      holes: [[25.5, 29], [54.5, 3.5], [54.5, 28.5]],
      zones: [
        ...GND_BOTH,
        { name: '+12V', netName: '+12V', layer: 'F.Cu', priority: 2, polygonMm: rect(3.6, 5, 54.4, 9.8), config: { connectionType: 'solid' } },
        { name: 'LED_N', netName: 'LED_N', layer: 'F.Cu', priority: 2, polygonMm: rect(38, 12.6, 54.4, 24), config: { connectionType: 'solid' } },
      ],
    },
  },

  'loop-4-20ma': {
    key: 'loop',
    uuid: 'hleda-proj-loop-420-021',
    name: 'Current_Loop_4_20mA_RX',
    description: '2 kanal 4–20 mA alıcı: 150 Ω şönt, RC filtre, zener koruma, LM358 tampon; ADC için 0.6–3.0 V çıkış.',
    sheetName: '1. 2 Kanal 4–20 mA Alıcı',
    date: DATE,
    sections: [
      {
        title: '24 V → 5 V', color: GOLD,
        parts: [
          { ref: 'J1', def: 'terminal_2p', value: '24V IN', sch: [0, 1], pcb: [5.6, 9, 90], nets: { '1': '+24V', '2': 'GND' } },
          { ref: 'D1', def: 'tvs_smaj24a', value: 'SMAJ24A', sch: [6, 3, 90], pcb: [14, 9, 90], nets: { '1': '+24V', '2': 'GND' } },
          { ref: 'C1', def: 'cap_1206_47u', value: '10u', mpn: 'CL31A106KBHNNNE', sch: [11, 3, 90], pcb: [18.5, 9, 90], nets: { '1': '+24V', '2': 'GND' } },
          { ref: 'U1', def: 'lm7805', value: 'L7805', sch: [19, 1], pcb: [28, 7, 0], nets: { '1': '+24V', '2': 'GND', '3': '+5V' } },
          { ref: 'C2', def: 'cap_0603_10u', value: '10u', sch: [26, 3, 90], pcb: [35.5, 7.5, 90], nets: { '1': '+5V', '2': 'GND' } },
          { ref: 'C5', def: 'cap_0603_100n', value: '100n', sch: [30, 3, 90], pcb: [34, 20, 0], nets: { '1': '+5V', '2': 'GND' } },
        ],
      },
      {
        title: 'ÇEVRİM GİRİŞİ', color: CYAN,
        notes: ['2 telli verici: 24V ↔ CHx'],
        parts: [
          { ref: 'J2', def: 'conn_terminal_3p', value: '24V CH1 CH2', sch: [0, 0], pcb: [5.6, 27, 90], nets: { '1': '+24V', '2': 'LOOP1', '3': 'LOOP2' } },
        ],
      },
      {
        title: 'KANAL 1 · ŞÖNT · FİLTRE', color: CYAN,
        notes: ['V = I × 150 Ω → 4 mA = 0.60 V'],
        parts: [
          { ref: 'R1', def: 'resistor', value: '150', mpn: 'RC0805FR-07150RL', sch: [4, 3, 90], pcb: [14, 21, 90], nets: { '1': 'LOOP1', '2': 'GND' } },
          { ref: 'R2', def: 'resistor_0603', value: '10k', sch: [10, 0], pcb: [18.5, 19.5, 0], nets: { '1': 'LOOP1', '2': 'FILT1' } },
          { ref: 'C3', def: 'cap_0603_100n', value: '100n', sch: [15, 3, 90], pcb: [22.5, 20.5, 90], nets: { '1': 'FILT1', '2': 'GND' } },
          { ref: 'D2', def: 'zener_5v1', value: '5V1', sch: [19, 3, 270], pcb: [25.8, 20.5, 270], nets: { '1': 'GND', '2': 'FILT1' } },
        ],
      },
      {
        title: 'KANAL 2 · ŞÖNT · FİLTRE', color: CYAN,
        notes: ['20 mA = 3.00 V · fc = 159 Hz'],
        parts: [
          { ref: 'R4', def: 'resistor', value: '150', mpn: 'RC0805FR-07150RL', sch: [4, 3, 90], pcb: [14, 32, 90], nets: { '1': 'LOOP2', '2': 'GND' } },
          { ref: 'R5', def: 'resistor_0603', value: '10k', sch: [10, 0], pcb: [18.5, 30.5, 0], nets: { '1': 'LOOP2', '2': 'FILT2' } },
          { ref: 'C4', def: 'cap_0603_100n', value: '100n', sch: [15, 3, 90], pcb: [22.5, 31.5, 90], nets: { '1': 'FILT2', '2': 'GND' } },
          { ref: 'D3', def: 'zener_5v1', value: '5V1', sch: [19, 3, 270], pcb: [25.8, 31.5, 270], nets: { '1': 'GND', '2': 'FILT2' } },
        ],
      },
      {
        title: 'TAMPON & ÇIKIŞ', color: VIOLET,
        parts: [
          { ref: 'U2', def: 'opamp_lm358', value: 'LM358', sch: [0, 0], pcb: [34, 25, 0], nets: { '1': 'BUF1', '2': 'BUF1', '3': 'FILT1', '4': 'GND', '5': 'FILT2', '6': 'BUF2', '7': 'BUF2', '8': '+5V' } },
          { ref: 'R3', def: 'resistor_0603', value: '100', sch: [12, -2], pcb: [42, 21, 0], nets: { '1': 'BUF1', '2': 'OUT1' } },
          { ref: 'R6', def: 'resistor_0603', value: '100', sch: [12, 2], pcb: [42, 32, 0], nets: { '1': 'BUF2', '2': 'OUT2' } },
          { ref: 'J3', def: 'header4', value: 'ADC', sch: [21, 0], pcb: [50, 25, 0], nets: { '1': '+5V', '2': 'OUT1', '3': 'OUT2', '4': 'GND' } },
        ],
      },
    ],
    netClasses: [signal(), power(['+24V', '+5V', 'GND'])],
    board: { w: 54, h: 38, holes: [[50.5, 3.5], [50.5, 34.5]], zones: GND_BOTH },
  },

  'dual-motor': {
    key: 'motor2',
    uuid: 'hleda-proj-dual-motor-022',
    name: 'DRV8833_Dual_Motor',
    description: 'Çift DC motor / tek step motor sürücü: DRV8833, 2.7–10.8 V, 1 A akım sınırı, hata LED’i.',
    sheetName: '1. DRV8833 Çift Motor Sürücü',
    date: DATE,
    sections: [
      {
        title: 'MOTOR BESLEMESİ', color: GOLD,
        parts: [
          { ref: 'J1', def: 'terminal_2p', value: 'VM 3-10V', sch: [0, 1], pcb: [5.6, 9, 90], nets: { '1': 'VM', '2': 'GND' } },
          { ref: 'C1', def: 'cap_elec_100u', value: '100u', sch: [7, 3, 90], pcb: [15, 8, 90], nets: { '1': 'VM', '2': 'GND' } },
          { ref: 'C2', def: 'cap_1206_47u', value: '10u', sch: [12, 3, 90], pcb: [30.5, 11.5, 0], nets: { '1': 'VM', '2': 'GND' } },
        ],
      },
      {
        title: 'KONTROL · nSLEEP · HATA', color: CYAN,
        parts: [
          { ref: 'J2', def: 'header6', value: 'CONTROL', sch: [0, 0], pcb: [3.6, 25, 0], nets: { '1': '+3V3', '2': 'AIN1', '3': 'AIN2', '4': 'BIN1', '5': 'BIN2', '6': 'GND' } },
          { ref: 'R3', def: 'resistor_0603', value: '10k', sch: [8, 0, 90], pcb: [24, 26.5, 0], nets: { '1': '+3V3', '2': 'NSLEEP' } },
          { ref: 'R4', def: 'resistor_0603', value: '1k', sch: [16, 0], pcb: [15, 29.5, 0], nets: { '1': '+3V3', '2': 'FAULT_A' } },
          { ref: 'D1', def: 'led_red_0603', value: 'FAULT', sch: [22, 0], pcb: [19.5, 29.5, 0], nets: { '1': 'FAULT_A', '2': 'NFAULT' } },
        ],
      },
      {
        title: 'H-KÖPRÜLERİ', color: VIOLET,
        notes: ['Akım sınırı = 200 mV / 0.2 Ω = 1.0 A'],
        parts: [
          { ref: 'U1', def: 'ic_drv8833', value: 'DRV8833', sch: [0, 0], pcb: [24, 20, 180], nets: { '1': 'NSLEEP', '2': 'AOUT1', '3': 'ISEN_A', '4': 'AOUT2', '5': 'BOUT2', '6': 'ISEN_B', '7': 'BOUT1', '8': 'NFAULT', '9': 'BIN1', '10': 'BIN2', '11': 'VCP', '12': 'VM', '13': 'GND', '14': 'VINT', '15': 'AIN2', '16': 'AIN1', '17': 'GND' } },
          { ref: 'C3', def: 'cap_0603_100n', value: '10n', sch: [9, 5], pcb: [17, 17.6, 90], nets: { '1': 'VCP', '2': 'VM' } },
          { ref: 'C4', def: 'cap_0603_1u', value: '2u2', sch: [17, 3, 90], pcb: [17, 22, 90], nets: { '1': 'VINT', '2': 'GND' } },
          { ref: 'R1', def: 'resistor_1206_shunt', value: '0.2', mpn: 'RL1206FR-070R2L', sch: [22, 2, 90], pcb: [32.5, 24, 0], nets: { '1': 'ISEN_A', '2': 'GND' } },
          { ref: 'R2', def: 'resistor_1206_shunt', value: '0.2', mpn: 'RL1206FR-070R2L', sch: [27, 2, 90], pcb: [32.5, 16.4, 0], nets: { '1': 'ISEN_B', '2': 'GND' } },
          { ref: 'J3', def: 'conn_terminal_2p', value: 'MOTOR A', sch: [32, -1], pcb: [44.4, 24.5, 90], nets: { '1': 'AOUT2', '2': 'AOUT1' } },
          { ref: 'J4', def: 'conn_terminal_2p', value: 'MOTOR B', sch: [32, 5], pcb: [44.4, 11, 90], nets: { '1': 'BOUT1', '2': 'BOUT2' } },
        ],
      },
    ],
    netClasses: [signal(), power(['+3V3'], 0.3, { name: 'Logic' }), power(['VM', 'GND', 'AOUT1', 'AOUT2', 'BOUT1', 'BOUT2', 'ISEN_A', 'ISEN_B'], 0.4)],
    board: {
      w: 50,
      h: 34,
      holes: [[25, 3.5], [38, 30.5]],
      zones: [...GND_BOTH, { name: 'GND ısı', netName: 'GND', layer: 'F.Cu', priority: 3, polygonMm: rect(22.4, 15.5, 25.6, 24.5), config: { connectionType: 'solid' } }],
    },
  },

  'esp32-s3': {
    key: 'esps3',
    uuid: 'hleda-proj-esp32-s3-023',
    name: 'ESP32_S3_USB_Dev_Board',
    description: 'ESP32-S3 Wi-Fi/BLE geliştirme kartı: yerel USB-C, ESD koruma, 600 mA LDO, RESET/BOOT, Qwiic, UART.',
    sheetName: '1. ESP32-S3 USB Geliştirme Kartı',
    date: DATE,
    sections: [
      {
        title: 'USB-C & ESD', color: CYAN,
        parts: [
          { ref: 'J1', def: 'usb_c_16p', value: 'USB-C', sch: [0, 0], pcb: [5.3, 22, 90], nets: { '1': 'GND', '2': 'VBUS', '5': 'CC1', '6': 'USB_DP', '7': 'USB_DN', '8': 'CC2', S1: 'GND' } },
          { ref: 'U1', def: 'usblc6_esd', value: 'USBLC6-2SC6', sch: [14, 1], pcb: [16.2, 22, 0], nets: { '1': 'USB_DP', '2': 'GND', '3': 'USB_DN', '4': 'D_N', '5': 'VBUS', '6': 'D_P' } },
          { ref: 'R1', def: 'resistor_0603', value: '5k1', sch: [3, 8], pcb: [13.5, 15.5, 0], nets: { '1': 'CC1', '2': 'GND' } },
          { ref: 'R2', def: 'resistor_0603', value: '5k1', sch: [13, 8], pcb: [13.5, 28.5, 0], nets: { '1': 'CC2', '2': 'GND' } },
        ],
      },
      {
        title: '3.3 V / 600 mA', color: GOLD,
        parts: [
          { ref: 'C1', def: 'cap_0603_10u', value: '10u', sch: [0, 0, 90], pcb: [16, 8, 90], nets: { '1': 'VBUS', '2': 'GND' } },
          { ref: 'U2', def: 'ldo_ap2112', value: 'AP2112K-3.3', sch: [10, -1], pcb: [20.5, 8, 0], nets: { '1': 'VBUS', '2': 'GND', '3': 'VBUS', '5': '+3V3' } },
          { ref: 'C2', def: 'cap_0805_22u', value: '22u', sch: [16, 1, 90], pcb: [25, 8, 90], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'R3', def: 'resistor_0603', value: '1k', sch: [22, -2], pcb: [8, 6, 0], nets: { '1': '+3V3', '2': 'PWR_A' } },
          { ref: 'D1', def: 'led_green_0603', value: 'PWR', sch: [28, -2], pcb: [8, 9, 180], nets: { '1': 'PWR_A', '2': 'GND' } },
        ],
      },
      {
        title: 'ESP32-S3-WROOM-1', color: VIOLET,
        parts: [
          { ref: 'U3', def: 'mcu_esp32_s3', value: 'ESP32-S3-WROOM-1', sch: [0, 0], pcb: [51.2, 22, 90], nets: { '1': 'GND', '2': '+3V3', '3': 'EN', '4': 'IO4', '5': 'IO5', '6': 'SDA', '7': 'SCL', '8': 'LED_STAT', '13': 'D_N', '14': 'D_P', '27': 'BOOT', '36': 'RXD0', '37': 'TXD0', '40': 'GND', '41': 'GND' } },
          { ref: 'C3', def: 'cap_0603_100n', value: '100n', sch: [10, 1, 90], pcb: [55, 9.8, 180], nets: { '1': '+3V3', '2': 'GND' } },
          { ref: 'C4', def: 'cap_0603_10u', value: '10u', sch: [14, 1, 90], pcb: [55, 7.4, 180], nets: { '1': '+3V3', '2': 'GND' } },
        ],
      },
      {
        title: 'RESET & BOOT', color: CYAN,
        notes: ['EN gecikmesi: 10 kΩ × 1 µF = 10 ms', 'BOOT basılıyken RESET → USB’den yükleme'],
        parts: [
          { ref: 'R4', def: 'resistor_0603', value: '10k', sch: [0, 0, 90], pcb: [49, 7.4, 0], nets: { '1': '+3V3', '2': 'EN' } },
          { ref: 'C5', def: 'cap_0603_1u', value: '1u', sch: [0, 5, 90], pcb: [49, 9.8, 180], nets: { '1': 'EN', '2': 'GND' } },
          { ref: 'SW1', def: 'switch', value: 'RESET', sch: [6, 3], pcb: [23, 38.5, 0], nets: { '1': 'EN', '2': 'GND' } },
          { ref: 'R5', def: 'resistor_0603', value: '10k', sch: [14, 0, 90], pcb: [33.5, 33.5, 0], nets: { '1': '+3V3', '2': 'BOOT' } },
          { ref: 'SW2', def: 'switch', value: 'BOOT', sch: [20, 3], pcb: [34, 38.5, 0], nets: { '1': 'BOOT', '2': 'GND' } },
        ],
      },
      {
        title: 'I²C · DURUM LED · GPIO', color: GREEN,
        parts: [
          { ref: 'R6', def: 'resistor_0603', value: '4k7', sch: [0, 0, 90], pcb: [45, 35, 90], nets: { '1': '+3V3', '2': 'SDA' } },
          { ref: 'R7', def: 'resistor_0603', value: '4k7', sch: [4, 0, 90], pcb: [42, 35, 90], nets: { '1': '+3V3', '2': 'SCL' } },
          { ref: 'J2', def: 'conn_jst_sh_qwiic', value: 'QWIIC', sch: [13, 0], pcb: [51.5, 40, 0], nets: { '1': 'GND', '2': '+3V3', '3': 'SDA', '4': 'SCL' } },
          { ref: 'R8', def: 'resistor_0603', value: '1k', sch: [26, 0], pcb: [28, 14, 90], nets: { '1': 'LED_STAT', '2': 'STAT_A' } },
          { ref: 'D2', def: 'led_blue_0603', value: 'STATUS', sch: [32, 0], pcb: [28, 18.5, 90], nets: { '1': 'STAT_A', '2': 'GND' } },
          { ref: 'J3', def: 'header6', value: 'GPIO/UART', sch: [39, 0], pcb: [37, 5, 90], nets: { '1': '+3V3', '2': 'GND', '3': 'TXD0', '4': 'RXD0', '5': 'IO4', '6': 'IO5' } },
        ],
      },
    ],
    netClasses: [signal(), power(['VBUS', '+3V3', 'GND'], 0.4)],
    board: {
      w: 66,
      h: 44,
      holes: [[3.5, 3.5], [3.5, 40.5]],
      zones: GND_BOTH,
      keepouts: [{ xMm: 57.6, yMm: 0, wMm: 8.4, hMm: 44, layer: 'All', reason: 'Anten boşluğu' }],
    },
  },

  'rf-pad-10db': {
    key: 'rfpad',
    uuid: 'hleda-proj-rf-pad-024',
    name: 'RF_PI_Attenuator_10dB',
    description: '50 Ω 10 dB π zayıflatıcı: SMA giriş/çıkış, E96 dirençler, topraklı eş düzlemsel hat (W = 1.4 mm, G = 0.25 mm).',
    sheetName: '1. 10 dB π Zayıflatıcı',
    date: DATE,
    sections: [
      {
        title: '10 dB π ZAYIFLATICI · 50 Ω', color: CYAN,
        notes: ['R1 = R3 = 50 × (K + 1) / (K − 1) = 96.2 Ω → 95.3 Ω (K = 10^(10/20) = 3.162)', 'R2 = 50 × (K² − 1) / (2K) = 71.2 Ω → 71.5 Ω · P(giriş) ≤ 100 mW (0603)'],
        parts: [
          { ref: 'J1', def: 'sma', value: 'RF IN', sch: [0, 0], pcb: [3.1, 9, 0], nets: { '1': 'RF_IN', '2': 'GND' } },
          { ref: 'R1', def: 'resistor_0603', value: '95.3', sch: [6, 3, 90], pcb: [12, 9.8, 90], nets: { '1': 'RF_IN', '2': 'GND' } },
          { ref: 'R2', def: 'resistor_0603', value: '71.5', sch: [12, 0], pcb: [16, 9, 0], nets: { '1': 'RF_IN', '2': 'RF_OUT' } },
          { ref: 'R3', def: 'resistor_0603', value: '95.3', sch: [18, 3, 90], pcb: [20, 9.8, 90], nets: { '1': 'RF_OUT', '2': 'GND' } },
          { ref: 'J2', def: 'sma', value: 'RF OUT', sch: [24, 0, 180], pcb: [28.9, 9, 180], nets: { '1': 'RF_OUT', '2': 'GND' } },
        ],
      },
    ],
    netClasses: [signal(), power(['GND'], 0.4), { id: 'nc-rf', name: 'RF 50R', minWidthMm: 1.4, clearanceMm: 0.25, viaDiameterMm: 0.6, viaDrillMm: 0.3, targetImpedanceOhm: 50, nets: ['RF_IN', 'RF_OUT'] }],
    board: {
      w: 32,
      h: 18,
      holes: [],
      zones: GND_BOTH.map((z) => ({ ...z, config: { clearanceMm: 0.25 } })),
    },
  },
};

export function createExampleBoard(id: ExampleId, options: { routed?: boolean } = {}): ProjectGraph {
  return buildSectionBoard(EXAMPLE_BOARDS[id], options.routed === false ? null : (EXAMPLE_ROUTES[id] ?? null));
}
