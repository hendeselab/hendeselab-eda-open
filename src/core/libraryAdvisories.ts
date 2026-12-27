/**
 * Built-in parts whose symbol or footprint is known not to match the real
 * device. They stay available for drawing and simulation, but the ERC stops a
 * board that would be manufactured with them (ERC-018). Remove an entry only
 * after its pin map has been checked against the data sheet.
 */
export interface LibraryAdvisory {
  severity: 'error' | 'warning';
  tr: string;
  en: string;
}

export const LIBRARY_ADVISORIES: Record<string, LibraryAdvisory> = {
  mcu_rp2040: {
    severity: 'error',
    tr: 'RP2040 56 bacaklı QFN kılıftadır; atanan ayak izi 48 bacaklı.',
    en: 'RP2040 ships in a 56-pin QFN; the assigned footprint has 48 pins.',
  },
  ic_ft232rl: {
    severity: 'error',
    tr: 'FT232RL 28 bacaklı SSOP kılıftadır; atanan ayak izi 20 bacaklı ve VCC/USBDM pinleri hatalı.',
    en: 'FT232RL ships in a 28-pin SSOP; the assigned footprint has 20 pins and VCC/USBDM are misnumbered.',
  },
  ic_pca9548a: {
    severity: 'error',
    tr: 'PCA/TCA9548A 24 bacaklı TSSOP kılıftadır; atanan ayak izi ve pin numaraları 20 bacaklı.',
    en: 'PCA/TCA9548A ships in a 24-pin TSSOP; the assigned footprint and numbering have 20 pins.',
  },
  sensor_sht40: {
    severity: 'error',
    tr: 'SHT40 4 bacaklı DFN kılıftadır; atanan ayak izi SOT-23-5.',
    en: 'SHT40 ships in a 4-pin DFN; the assigned footprint is SOT-23-5.',
  },
  ic_tps25947: {
    severity: 'error',
    tr: 'TPS25947 QFN kılıftadır; atanan TSSOP-16 ayak izi ve pin numaraları gerçek parçaya uymuyor.',
    en: 'TPS25947 ships in a QFN; the assigned TSSOP-16 footprint and numbering do not match the device.',
  },
  ic_tps2121: {
    severity: 'error',
    tr: 'TPS2121 QFN kılıftadır; atanan TSSOP-16 ayak izi ve pin numaraları gerçek parçaya uymuyor.',
    en: 'TPS2121 ships in a QFN; the assigned TSSOP-16 footprint and numbering do not match the device.',
  },
  relay_spdt: {
    severity: 'error',
    tr: 'Omron G5V-1 bacakları 1-2-5-6-9-10 olarak numaralıdır; kütüphanedeki 1-5 numaralandırması uymuyor.',
    en: 'Omron G5V-1 terminals are numbered 1-2-5-6-9-10; the library uses 1-5.',
  },
  esp32_c6: {
    severity: 'warning',
    tr: 'ESP32-C6 modülünün pin numaraları üretici belgesiyle doğrulanmadı.',
    en: 'ESP32-C6 module pin numbers have not been checked against the data sheet.',
  },
};
