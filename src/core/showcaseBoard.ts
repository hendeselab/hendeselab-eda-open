/**
 * Reference design at real-product density: USB-C powered RS-485 sensor node
 * with STM32G030, 3.3 V LDO, ESD protection, SWD and I²C. The schematic is
 * drawn from the part table below in the usual "pins with named stubs" style,
 * so every connection can be checked against one list.
 */
import { type ReferencePart, buildReferenceBoard } from './referenceBoard';
import { SHOWCASE_ROUTES } from './showcaseRoutes';
import type { ProjectGraph } from './types';

const C100 = 'cap_0603_100n';
const C10U = 'cap_0603_10u';
const R = 'resistor_0603';

const PARTS: ReferencePart[] = [
  // USB-C input and ESD
  { ref: 'J1', def: 'usb_c_16p', value: 'USB-C', sch: [6, 9], pcb: [5.3, 20, 90], nets: { '1': 'GND', '2': 'VBUS', '5': 'CC1', '8': 'CC2', '6': 'USB_DP', '7': 'USB_DN', S1: 'GND' } },
  { ref: 'R1', def: R, value: '5k1', sch: [19, 5], pcb: [13, 12.5, 0], nets: { '1': 'CC1', '2': 'GND' } },
  { ref: 'R2', def: R, value: '5k1', sch: [19, 9], pcb: [13, 27.5, 0], nets: { '1': 'CC2', '2': 'GND' } },
  { ref: 'U1', def: 'usblc6_esd', value: 'USBLC6-2SC6', sch: [20, 14], pcb: [15, 20, 0], nets: { '1': 'USB_DP', '2': 'GND', '3': 'USB_DN', '4': 'USB_DN', '5': 'VBUS', '6': 'USB_DP' } },
  { ref: 'J4', def: 'header4', value: 'USB_EXP', sch: [31, 10], pcb: [22, 34, 90], nets: { '1': 'VBUS', '2': 'USB_DP', '3': 'USB_DN', '4': 'GND' } },
  // 3.3 V supply
  { ref: 'C1', def: C10U, value: '10u', sch: [41, 8, 90], pcb: [17, 6.5, 90], nets: { '1': 'VBUS', '2': 'GND' } },
  { ref: 'U2', def: 'ldo', value: 'AMS1117-3.3', sch: [49, 7], pcb: [24, 7.5, 0], nets: { '1': 'GND', '2': '+3V3', '3': 'VBUS' } },
  { ref: 'C2', def: C10U, value: '22u', sch: [57, 8, 90], pcb: [31, 6.5, 90], nets: { '1': '+3V3', '2': 'GND' } },
  { ref: 'R3', def: R, value: '1k', sch: [45, 15], pcb: [35, 4.5, 0], nets: { '1': '+3V3', '2': 'LED_PWR' } },
  { ref: 'D1', def: 'led', value: 'GREEN', sch: [58, 15], pcb: [40, 4.5, 0], nets: { '1': 'LED_PWR', '2': 'GND' } },
  // MCU
  { ref: 'U3', def: 'stm32g030', value: 'STM32G030K8T6', sch: [16, 27], pcb: [33, 20, 0], nets: { '4': '+3V3', '5': 'GND', '6': 'NRST', '7': 'LED_STAT', '8': 'RS485_DE', '9': 'UART_TX', '10': 'UART_RX', '24': 'SWDIO', '25': 'SWCLK', '30': 'I2C_SCL', '31': 'I2C_SDA' } },
  { ref: 'C3', def: C100, value: '100n', sch: [28, 26, 90], pcb: [25, 17.5, 90], nets: { '1': '+3V3', '2': 'GND' } },
  { ref: 'C4', def: C100, value: '100n', sch: [33, 26, 90], pcb: [25, 23, 90], nets: { '1': 'NRST', '2': 'GND' } },
  { ref: 'SW1', def: 'switch', value: 'RESET', sch: [43, 23], pcb: [33, 33.5, 0], nets: { '1': 'NRST', '2': 'GND' } },
  { ref: 'R4', def: R, value: '1k', sch: [43, 27], pcb: [41, 31.5, 0], nets: { '1': 'LED_STAT', '2': 'LED_A' } },
  { ref: 'D2', def: 'led', value: 'BLUE', sch: [55, 27], pcb: [41, 35.5, 180], nets: { '1': 'LED_A', '2': 'GND' } },
  // Debug and I²C
  { ref: 'J2', def: 'swd_header_10p', value: 'SWD', sch: [62, 24], pcb: [45, 11, 0], nets: { '1': '+3V3', '2': 'SWDIO', '3': 'GND', '4': 'SWCLK', '5': 'GND', '9': 'GND', '10': 'NRST' } },
  { ref: 'R5', def: R, value: '4k7', sch: [43, 31], pcb: [31.5, 12, 0], nets: { '1': '+3V3', '2': 'I2C_SCL' } },
  { ref: 'R6', def: R, value: '4k7', sch: [55, 31], pcb: [36.5, 12, 180], nets: { '1': '+3V3', '2': 'I2C_SDA' } },
  { ref: 'J3', def: 'header4', value: 'I2C', sch: [62, 31], pcb: [53, 5, 90], nets: { '1': '+3V3', '2': 'I2C_SDA', '3': 'I2C_SCL', '4': 'GND' } },
  // RS-485
  { ref: 'U4', def: 'max485', value: 'MAX485', sch: [24, 40], pcb: [51, 24, 0], nets: { '1': 'RS485_RO', '2': 'RS485_DE', '3': 'RS485_DE', '4': 'UART_TX', '5': 'GND', '6': 'RS485_A', '7': 'RS485_B', '8': 'VBUS' } },
  { ref: 'R7', def: R, value: '1k', sch: [10, 38], pcb: [44, 20, 0], nets: { '1': 'UART_RX', '2': 'RS485_RO' } },
  { ref: 'R8', def: R, value: '10k', sch: [10, 42], pcb: [44, 27.5, 0], nets: { '1': 'RS485_DE', '2': 'GND' } },
  { ref: 'C5', def: C100, value: '100n', sch: [36, 40, 90], pcb: [51, 18.5, 180], nets: { '1': 'VBUS', '2': 'GND' } },
  { ref: 'R9', def: R, value: '120', sch: [44, 40, 90], pcb: [57.5, 24, 90], nets: { '1': 'RS485_A', '2': 'RS485_B' } },
  { ref: 'J5', def: 'conn_terminal_3p', value: 'RS485', sch: [56, 40], pcb: [65, 22, 90], nets: { '1': 'RS485_A', '2': 'RS485_B', '3': 'GND' } },
];

export function createUsbRs485NodeProject(options: { routed?: boolean } = {}): ProjectGraph {
  return buildReferenceBoard(
    {
      key: 'usb485',
      uuid: 'devre-proj-usb-rs485-011',
      name: 'USB_RS485_Sensor_Node',
      description: 'USB-C beslemeli RS-485 sensör düğümü: STM32G030, 3.3 V LDO, ESD koruma, SWD ve I²C (2 katman, iki yüzde GND dolgu).',
      sheetName: '1. USB RS-485 Sensör Düğümü',
      sheetSize: 'A2',
      date: '2026-12-26',
      parts: PARTS,
      groundAt: [65, 11],
      stubsOnly: true,
      boxes: [
        ['usb', 'USB-C GİRİŞ & ESD', 2, 2, 37, 18, '#20B1C8'],
        ['pwr', '3.3 V BESLEME', 38, 2, 68, 18, '#E6A444'],
        ['mcu', 'MCU · RESET · SWD · I²C', 2, 19, 68, 35, '#8B5CF6'],
        ['485', 'RS-485', 2, 36, 68, 44, '#10B981'],
      ],
      netClasses: [
        { id: 'nc-default', name: 'Default', minWidthMm: 0.2, clearanceMm: 0.2, viaDiameterMm: 0.6, viaDrillMm: 0.3, nets: [] },
        { id: 'nc-power', name: 'Power', minWidthMm: 0.4, clearanceMm: 0.2, viaDiameterMm: 0.8, viaDrillMm: 0.4, nets: ['VBUS', '+3V3', 'GND'] },
      ],
      board: {
        w: 70,
        h: 40,
        holes: [[3.5, 3.5], [66.5, 3.5], [3.5, 36.5], [66.5, 36.5]],
        zones: [
          { name: 'GND alt', netName: 'GND', layer: 'B.Cu', priority: 0 },
          { name: 'GND üst', netName: 'GND', layer: 'F.Cu', priority: 0 },
        ],
      },
    },
    options.routed === false ? null : SHOWCASE_ROUTES
  );
}
