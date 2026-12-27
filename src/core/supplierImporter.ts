import type {
  ComponentCategory,
  ComponentDefinition,
  CustomLibraryPack,
  FootprintDefinition,
  PadDefinition,
  PinDefinition,
  SupplierCrossRef,
  SymbolType,
} from './types';
import { parseExternalLibraryFile, sanitizeLibraryId } from './libraryRegistry';

export type SupplierSource = 'all' | 'jlcpcb' | 'digikey' | 'mouser' | 'ozdisan';

export interface SupplierPartHit {
  id: string;
  mpn: string;
  manufacturer: string;
  description: string;
  packageName: string;
  matchedFootprintId: string;
  category: ComponentCategory;
  source: 'JLCPCB Live' | 'Mouser Live' | 'Cross-Supplier Catalog';
  stock?: number;
  unitPriceUsd?: number;
  jlcpcbClass?: 'Basic' | 'Extended';
  supplierCodes: SupplierCrossRef;
  datasheetUrl?: string;
  existingComponentId?: string;
}

export interface SupplierExternalLinks {
  digikey: string;
  mouser: string;
  ozdisan: string;
  jlcpcb: string;
  ultralibrarian: string;
}

export function buildSupplierExternalLinks(
  mpnOrQuery: string,
  codes?: SupplierCrossRef
): SupplierExternalLinks {
  const q = mpnOrQuery.trim() || 'ESP32';
  const dkQ = codes?.digikey || q;
  const msQ = codes?.mouser || q;
  const ozQ = codes?.ozdisan || q;
  const jlcQ = codes?.lcsc || q;
  return {
    digikey: `https://www.digikey.com/en/products/result?keywords=${encodeURIComponent(dkQ)}`,
    mouser: `https://www.mouser.com/c/?q=${encodeURIComponent(msQ)}`,
    ozdisan: `https://www.ozdisan.com/arama?q=${encodeURIComponent(ozQ)}`,
    jlcpcb: `https://jlcpcb.com/parts/componentSearch?searchTxt=${encodeURIComponent(jlcQ)}`,
    ultralibrarian: `https://app.ultralibrarian.com/search?queryText=${encodeURIComponent(q)}`,
  };
}

export function inferFootprintIdFromPackage(
  packageRaw: string,
  descriptionRaw = '',
  refPrefix = 'U'
): string {
  const txt = `${packageRaw} ${descriptionRaw}`.toUpperCase();
  const isCap = refPrefix === 'C' || /CAP|MLCC|X7R|X5R|C0G|UF|NF|PF/.test(txt);
  const isLed = /LED/.test(txt);
  const isInd = refPrefix === 'L' || /INDUCTOR|FERRITE|BEAD|CHOKE/.test(txt);

  if (/0402/.test(txt)) return isCap ? 'C_0402' : 'R_0402';
  if (/0603/.test(txt)) return isLed ? 'LED_0603' : isInd ? 'L_0603' : isCap ? 'C_0603' : 'R_0603';
  if (/0805/.test(txt)) return isLed ? 'LED_0805' : isCap ? 'C_0805' : 'R_0805';
  if (/1206/.test(txt)) return isCap ? 'C_1206' : 'R_1206';
  if (/2512/.test(txt)) return 'R_2512';
  if (/1210/.test(txt)) return 'L_1210';
  if (/3528|CASE.?B|TANT/.test(txt)) return 'C_Tant_B_3528';
  if (/SOD.?323/.test(txt)) return 'SOD_323';
  if (/SOD.?123/.test(txt)) return 'SOD_123';
  if (/DO.?214AC|\bSMA\b/.test(txt) && !/COAX|RF/.test(txt)) return 'SMA_DO214AC';
  if (/DO.?214AA|\bSMB\b/.test(txt)) return 'DO_214AA_SMB';
  if (/DO.?214AB|\bSMC\b/.test(txt)) return 'DO_214AB_SMC';
  if (/SOT.?23.?6|SC70.?6/.test(txt)) return 'SOT_23_6';
  if (/SOT.?23.?5|SC70.?5/.test(txt)) return 'SOT_23_5';
  if (/SOT.?23/.test(txt)) return 'SOT_23_3';
  if (/SOT.?223/.test(txt)) return 'SOT_223';
  if (/TO.?263|D2PAK/.test(txt)) return 'TO_263_D2PAK';
  if (/TO.?252|DPAK/.test(txt)) return 'TO_252_DPAK';
  if (/TO.?220/.test(txt)) return 'TO_220_3';
  if (/MSOP.?10|VSSOP.?10/.test(txt)) return 'MSOP_10';
  if (/TSSOP.?20/.test(txt)) return 'TSSOP_20';
  if (/TSSOP.?16/.test(txt)) return 'TSSOP_16';
  if (/SOIC.?20|SOP.?20/.test(txt)) return 'SOIC_20W';
  if (/SOIC.?16|SOP.?16/.test(txt)) return 'SOIC_16';
  if (/SOIC.?14|SOP.?14/.test(txt)) return 'SOIC_14';
  if (/SOIC.?8|SOP.?8|ESOP.?8/.test(txt)) return 'SOIC_8';
  if (/WSON.?8|DFN.?8/.test(txt)) return 'WSON_8_EP';
  if (/QFN.?48|QFN.?56/.test(txt)) return 'QFN_48_EP';
  if (/QFN.?24/.test(txt)) return 'QFN_24_4x4';
  if (/LQFP.?64|TQFP.?64/.test(txt)) return 'LQFP_64_10x10';
  if (/LQFP.?48|TQFP.?48/.test(txt)) return 'LQFP_48_7x7';
  if (/LQFP.?32|TQFP.?32/.test(txt)) return 'LQFP_32_7x7';
  if (/ESP32.?S3/.test(txt)) return 'ESP32_S3_WROOM';
  if (/ESP32.?C6|WROOM/.test(txt)) return 'ESP32_C6_WROOM';
  if (/USB.?C|TYPE.?C/.test(txt)) return 'USB_C_Receptacle_16P';
  if (/3225|XTAL|CRYSTAL/.test(txt)) return 'XTAL_3225';
  if (/DIP.?8/.test(txt)) return 'DIP_8_300';
  if (/DIP.?4/.test(txt)) return 'DIP_4_OPTO';
  if (/RJ45/.test(txt)) return 'RJ45_MAGJACK';
  if (/SD.?CARD|MICROSD|TF.?01/.test(txt)) return 'MICRO_SD_SLOT';
  if (/5050|WS2812/.test(txt)) return 'LED_5050_WS2812B';
  if (/JST.?SH|QWIIC/.test(txt)) return 'JST_SH_4P_QWIIC';
  if (/JST.?XH/.test(txt)) return 'JST_XH_4P';
  return isCap ? 'C_0603' : refPrefix === 'R' ? 'R_0603' : 'SOIC_8';
}

export function inferCategoryAndSymbol(
  text: string
): { category: ComponentCategory; symbol: SymbolType; refPrefix: string; spicePrefix: string } {
  const t = text.toUpperCase();
  if (/RESISTOR|OHM|SHUNT|\bRES\b/.test(t)) {
    return { category: 'passive', symbol: 'resistor', refPrefix: 'R', spicePrefix: 'R' };
  }
  if (/CAPACITOR|MLCC|TANTALUM|ELECTROLYTIC|\bCAP\b/.test(t)) {
    return {
      category: 'passive',
      symbol: /TANT|ELEC|POL/.test(t) ? 'cap_pol' : 'capacitor',
      refPrefix: 'C',
      spicePrefix: 'C',
    };
  }
  if (/INDUCTOR|FERRITE|CHOKE|BOBIN/.test(t)) {
    return { category: 'passive', symbol: 'inductor', refPrefix: 'L', spicePrefix: 'L' };
  }
  if (/CRYSTAL|XTAL|OSCILLATOR|MHZ|KHZ/.test(t)) {
    return { category: 'passive', symbol: 'crystal', refPrefix: 'Y', spicePrefix: 'X' };
  }
  if (/TVS|ESD/.test(t)) {
    return { category: 'semiconductor', symbol: 'tvs', refPrefix: 'D', spicePrefix: 'D' };
  }
  if (/LED|WS2812/.test(t)) {
    return { category: 'semiconductor', symbol: 'led', refPrefix: 'D', spicePrefix: 'D' };
  }
  if (/DIODE|SCHOTTKY|ZENER|RECTIFIER/.test(t)) {
    return { category: 'semiconductor', symbol: 'diode', refPrefix: 'D', spicePrefix: 'D' };
  }
  if (/MOSFET|TRANSISTOR|NMOS|PMOS|BJT/.test(t)) {
    return {
      category: 'semiconductor',
      symbol: /P-CH|PMOS/.test(t) ? 'pmos' : 'nmos',
      refPrefix: 'Q',
      spicePrefix: 'M',
    };
  }
  if (/BUCK|BOOST|LDO|REGULATOR|CHARGER|EFUSE|POWER MUX|DC-DC/.test(t)) {
    return {
      category: 'power_mgmt',
      symbol: /LDO/.test(t) ? 'ldo' : 'buck',
      refPrefix: 'U',
      spicePrefix: 'X',
    };
  }
  if (/SENSOR|BME|SHT|MPU|IMU|TEMP|HUMID/.test(t)) {
    return { category: 'sensor', symbol: 'ic_generic', refPrefix: 'U', spicePrefix: 'X' };
  }
  if (/USB|HEADER|CONNECTOR|JST|RJ45|TERMINAL|JACK|SD/.test(t)) {
    return { category: 'connector', symbol: 'connector_multi', refPrefix: 'J', spicePrefix: 'X' };
  }
  if (/ESP32|RF|ANTENNA|WIFI|BLE|BALUN/.test(t)) {
    return { category: 'rf', symbol: 'ic_generic', refPrefix: 'U', spicePrefix: 'X' };
  }
  return { category: 'ic', symbol: 'ic_generic', refPrefix: 'U', spicePrefix: 'X' };
}

// ── 1. Ultra Librarian / Autodesk Eagle (.lbr XML) Footprint Parser ─────────

function getXmlAttr(tag: string, attr: string): string | null {
  const re = new RegExp(`\\b${attr}\\s*=\\s*"([^"]*)"`, 'i');
  const m = tag.match(re);
  return m ? m[1] : null;
}

export function parseUltraLibrarianEagleLbr(
  xmlRaw: string,
  fallbackName = 'UL_Footprint'
): { ok: true; footprints: FootprintDefinition[] } | { ok: false; error: string } {
  const pkgRegex = /<package\b([^>]*)>([\s\S]*?)<\/package>/gi;
  const footprints: FootprintDefinition[] = [];
  let match: RegExpExecArray | null;

  while ((match = pkgRegex.exec(xmlRaw)) !== null) {
    const attrs = match[1];
    const body = match[2];
    const rawPkgName = getXmlAttr(attrs, 'name') || `${fallbackName}_${footprints.length + 1}`;
    const cleanId = sanitizeLibraryId(rawPkgName, fallbackName);
    const pads: PadDefinition[] = [];
    let hasTht = false;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    // SMD pads: <smd name="1" x="-2.4" y="1.905" dx="1.5" dy="0.6" layer="1" rot="R90"/>
    const smdRegex = /<smd\b([^>]*)\/?>/gi;
    let smdMatch: RegExpExecArray | null;
    while ((smdMatch = smdRegex.exec(body)) !== null) {
      const a = smdMatch[1];
      const name = getXmlAttr(a, 'name') || String(pads.length + 1);
      const x = Number(getXmlAttr(a, 'x') ?? 0);
      const y = -Number(getXmlAttr(a, 'y') ?? 0); // Eagle Y-up -> PCB SVG Y-down
      let dx = Math.abs(Number(getXmlAttr(a, 'dx') ?? 1.0));
      let dy = Math.abs(Number(getXmlAttr(a, 'dy') ?? 0.6));
      const rot = getXmlAttr(a, 'rot') || '';
      if (/R90|R270/i.test(rot)) {
        const tmp = dx;
        dx = dy;
        dy = tmp;
      }
      const roundness = Number(getXmlAttr(a, 'roundness') ?? 0);
      pads.push({
        pinNumber: name,
        xMm: Number(x.toFixed(3)),
        yMm: Number(y.toFixed(3)),
        widthMm: Number(Math.max(0.2, dx).toFixed(3)),
        heightMm: Number(Math.max(0.2, dy).toFixed(3)),
        shape: roundness >= 80 ? 'round' : 'rect',
        drillMm: 0,
        layer: 'F.Cu',
      });
      minX = Math.min(minX, x - dx / 2);
      maxX = Math.max(maxX, x + dx / 2);
      minY = Math.min(minY, y - dy / 2);
      maxY = Math.max(maxY, y + dy / 2);
    }

    // THT pads: <pad name="1" x="0" y="0" drill="1.0" diameter="1.7" shape="square"/>
    const padRegex = /<pad\b([^>]*)\/?>/gi;
    let padMatch: RegExpExecArray | null;
    while ((padMatch = padRegex.exec(body)) !== null) {
      hasTht = true;
      const a = padMatch[1];
      const name = getXmlAttr(a, 'name') || String(pads.length + 1);
      const x = Number(getXmlAttr(a, 'x') ?? 0);
      const y = -Number(getXmlAttr(a, 'y') ?? 0);
      const drill = Math.abs(Number(getXmlAttr(a, 'drill') ?? 0.9));
      const diaAttr = getXmlAttr(a, 'diameter');
      const dia = diaAttr && Number(diaAttr) > 0 ? Math.abs(Number(diaAttr)) : Math.max(drill + 0.7, 1.5);
      const shapeRaw = (getXmlAttr(a, 'shape') || 'round').toLowerCase();
      const shape: PadDefinition['shape'] =
        shapeRaw === 'square' ? 'rect' : shapeRaw === 'long' ? 'oval' : 'round';
      const w = shape === 'oval' ? dia * 1.45 : dia;
      pads.push({
        pinNumber: name,
        xMm: Number(x.toFixed(3)),
        yMm: Number(y.toFixed(3)),
        widthMm: Number(w.toFixed(3)),
        heightMm: Number(dia.toFixed(3)),
        shape,
        drillMm: Number(drill.toFixed(3)),
        layer: 'All',
      });
      minX = Math.min(minX, x - w / 2);
      maxX = Math.max(maxX, x + w / 2);
      minY = Math.min(minY, y - dia / 2);
      maxY = Math.max(maxY, y + dia / 2);
    }

    if (pads.length === 0) continue;

    // Re-center pads neatly if offset from origin
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const centeredPads =
      Math.hypot(cx, cy) > 0.5
        ? pads.map((p) => ({
            ...p,
            xMm: Number((p.xMm - cx).toFixed(3)),
            yMm: Number((p.yMm - cy).toFixed(3)),
          }))
        : pads;

    const courtyardW = Number(Math.max(2.0, maxX - minX + 1.0).toFixed(2));
    const courtyardH = Number(Math.max(2.0, maxY - minY + 1.0).toFixed(2));
    const descMatch = body.match(/<description>([\s\S]*?)<\/description>/i);
    const descText = descMatch ? descMatch[1].replace(/<[^>]+>/g, '').trim().slice(0, 140) : '';

    footprints.push({
      id: cleanId,
      name: `UltraLibrarian:${rawPkgName}`,
      packageType: hasTht ? 'THT' : 'SMD',
      courtyardW,
      courtyardH,
      pads: centeredPads,
      sourceVendor: 'UltraLibrarian',
      description: descText || `Ultra Librarian (.lbr) — ${centeredPads.length} pad`,
    });
  }

  if (footprints.length === 0) {
    return {
      ok: false,
      error: 'Geçerli Ultra Librarian / Eagle .lbr <package> bloğu ve pad verisi bulunamadı.',
    };
  }
  return { ok: true, footprints };
}

// ── 2. EasyEDA / LCSC JSON Footprint Parser ─────────────────────────────────

export function parseEasyEdaFootprintJson(
  rawInput: string | Record<string, unknown>,
  fallbackName = 'LCSC_Footprint'
): { ok: true; footprint: FootprintDefinition } | { ok: false; error: string } {
  try {
    const data = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput;
    const resultObj =
      (data as { result?: Record<string, unknown> })?.result ??
      (data as Record<string, unknown>);
    const pkgDetail =
      (resultObj?.packageDetail as Record<string, unknown> | undefined) ?? resultObj;
    const dataStr =
      (pkgDetail?.dataStr as { head?: { x?: number; y?: number; c_para?: Record<string, string> }; shape?: string[] } | undefined) ??
      (pkgDetail as { head?: { x?: number; y?: number; c_para?: Record<string, string> }; shape?: string[] });

    const shapes = Array.isArray(dataStr?.shape) ? dataStr.shape : [];
    const title =
      (typeof pkgDetail?.title === 'string' && pkgDetail.title) ||
      dataStr?.head?.c_para?.package ||
      fallbackName;
    const originX = Number(dataStr?.head?.x ?? 0);
    const originY = Number(dataStr?.head?.y ?? 0);

    // EasyEDA coordinate unit = 10 mil = 0.254 mm
    const UNIT_TO_MM = 0.254;
    const pads: PadDefinition[] = [];
    let hasTht = false;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const s of shapes) {
      if (typeof s !== 'string' || !s.startsWith('PAD~')) continue;
      // Format: PAD~shape~x~y~w~h~layerId~net~number~holeRadius~points~rotation~...
      const parts = s.split('~');
      const shapeRaw = (parts[1] || 'RECT').toUpperCase();
      const xRaw = Number(parts[2]);
      const yRaw = Number(parts[3]);
      const wRaw = Number(parts[4]);
      const hRaw = Number(parts[5]);
      const layerId = parts[6] || '1';
      const pinNum = (parts[8] || String(pads.length + 1)).trim() || String(pads.length + 1);
      const holeRadiusRaw = Number(parts[9] || 0);
      const rot = Number(parts[11] || 0);

      if (!Number.isFinite(xRaw) || !Number.isFinite(yRaw)) continue;
      const xMm = (xRaw - originX) * UNIT_TO_MM;
      const yMm = (yRaw - originY) * UNIT_TO_MM;
      let widthMm = Math.abs(wRaw) * UNIT_TO_MM;
      let heightMm = Math.abs(hRaw) * UNIT_TO_MM;
      if (Math.abs(rot % 180) === 90) {
        const tmp = widthMm;
        widthMm = heightMm;
        heightMm = tmp;
      }
      const drillMm = holeRadiusRaw > 0 ? holeRadiusRaw * 2 * UNIT_TO_MM : 0;
      const isTht = layerId === '11' || drillMm > 0;
      if (isTht) hasTht = true;

      const shape: PadDefinition['shape'] =
        shapeRaw === 'ELLIPSE' ? 'round' : shapeRaw === 'OVAL' ? 'oval' : 'rect';

      pads.push({
        pinNumber: pinNum,
        xMm: Number(xMm.toFixed(3)),
        yMm: Number(yMm.toFixed(3)),
        widthMm: Number(Math.max(0.25, widthMm).toFixed(3)),
        heightMm: Number(Math.max(0.25, heightMm).toFixed(3)),
        shape,
        drillMm: Number(drillMm.toFixed(3)),
        layer: isTht ? 'All' : 'F.Cu',
      });
      minX = Math.min(minX, xMm - widthMm / 2);
      maxX = Math.max(maxX, xMm + widthMm / 2);
      minY = Math.min(minY, yMm - heightMm / 2);
      maxY = Math.max(maxY, yMm + heightMm / 2);
    }

    if (pads.length === 0) {
      return {
        ok: false,
        error: 'EasyEDA/LCSC JSON içinde geçerli PAD geometrisi bulunamadı.',
      };
    }

    // Center pads around (0,0) if head origin wasn't exact center
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const normalizedPads = pads.map((p) => ({
      ...p,
      xMm: Number((p.xMm - cx).toFixed(3)),
      yMm: Number((p.yMm - cy).toFixed(3)),
    }));

    return {
      ok: true,
      footprint: {
        id: sanitizeLibraryId(title, fallbackName),
        name: `EasyEDA:${title}`,
        packageType: hasTht ? 'THT' : 'SMD',
        courtyardW: Number(Math.max(2.0, maxX - minX + 1.0).toFixed(2)),
        courtyardH: Number(Math.max(2.0, maxY - minY + 1.0).toFixed(2)),
        pads: normalizedPads,
        sourceVendor: 'EasyEDA/LCSC',
        description: `EasyEDA / LCSC Footprint (${normalizedPads.length} pad)`,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: `EasyEDA JSON ayrıştırma hatası: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

// ── 3. Supplier CSV/TSV Importer (DigiKey / Mouser / Özdisan / JLCPCB) ──────

function parseCsvLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function buildComponentFromSupplierRow(row: {
  mpn: string;
  manufacturer?: string;
  description?: string;
  packageName?: string;
  value?: string;
  lcsc?: string;
  digikey?: string;
  mouser?: string;
  ozdisan?: string;
  jlcpcbClass?: 'Basic' | 'Extended';
  datasheet?: string;
  footprintIdOverride?: string;
  padCount?: number;
}): ComponentDefinition {
  const mpn = row.mpn.trim() || 'CUSTOM_PART';
  const desc = row.description?.trim() || mpn;
  const pkg = row.packageName?.trim() || '';
  const { category, symbol, refPrefix, spicePrefix } = inferCategoryAndSymbol(`${mpn} ${desc} ${pkg}`);
  const footprintId =
    row.footprintIdOverride || inferFootprintIdFromPackage(pkg, desc, refPrefix);

  const isTwoPin =
    symbol === 'resistor' ||
    symbol === 'capacitor' ||
    symbol === 'cap_pol' ||
    symbol === 'inductor' ||
    symbol === 'diode' ||
    symbol === 'tvs' ||
    symbol === 'led';

  let pins: PinDefinition[];
  if (isTwoPin) {
    pins = [
      { number: '1', name: '1', type: 'passive', dx: -2, dy: 0 },
      { number: '2', name: '2', type: 'passive', dx: 2, dy: 0 },
    ];
  } else if (symbol === 'nmos' || symbol === 'pmos' || symbol === 'ldo') {
    pins = [
      { number: '1', name: symbol === 'ldo' ? 'GND' : 'G', type: symbol === 'ldo' ? 'power' : 'input', dx: -2, dy: 0 },
      { number: '2', name: symbol === 'ldo' ? 'OUT' : 'S', type: symbol === 'ldo' ? 'power' : 'passive', dx: 2, dy: -1 },
      { number: '3', name: symbol === 'ldo' ? 'IN' : 'D', type: symbol === 'ldo' ? 'power' : 'passive', dx: 2, dy: 1 },
    ];
  } else {
    const count = Math.max(4, Math.min(16, row.padCount ?? 8));
    const half = Math.ceil(count / 2);
    pins = [];
    for (let i = 0; i < half; i++) {
      pins.push({
        number: String(i + 1),
        name: i === 0 ? 'VCC' : `P${i + 1}`,
        type: i === 0 ? 'power' : 'passive',
        dx: -3,
        dy: i - Math.floor((half - 1) / 2),
      });
    }
    for (let i = half; i < count; i++) {
      const idx = i - half;
      pins.push({
        number: String(i + 1),
        name: i === count - 1 ? 'GND' : `P${i + 1}`,
        type: i === count - 1 ? 'power' : 'passive',
        dx: 3,
        dy: idx - Math.floor((count - half - 1) / 2),
      });
    }
  }

  return {
    id: `sup_${sanitizeLibraryId(mpn, 'part').toLowerCase()}`,
    name: `${mpn}${pkg ? ` (${pkg})` : ''}`,
    nameTr: `${mpn}${pkg ? ` (${pkg})` : ''}`,
    refPrefix,
    category,
    defaultRole: 'physical',
    symbol,
    defaultValue: row.value?.trim() || mpn,
    unit: '',
    mpn,
    manufacturer: row.manufacturer?.trim() || 'Supplier Catalog',
    footprintId,
    spicePrefix,
    spicePinOrder: pins.map((p) => p.number),
    license: 'Supplier Imported',
    datasheet:
      row.datasheet ||
      `https://www.alldatasheet.com/view.jsp?Searchword=${encodeURIComponent(mpn)}`,
    descriptionTr: desc,
    specs: pkg ? `${pkg} · ${desc.slice(0, 70)}` : desc.slice(0, 80),
    jlcpcbClass: row.jlcpcbClass,
    supplierCodes: {
      ...(row.lcsc ? { lcsc: row.lcsc } : {}),
      ...(row.digikey ? { digikey: row.digikey } : {}),
      ...(row.mouser ? { mouser: row.mouser } : {}),
      ...(row.ozdisan ? { ozdisan: row.ozdisan } : {}),
    },
    tags: [
      mpn.toLowerCase(),
      pkg.toLowerCase(),
      row.lcsc?.toLowerCase() ?? '',
      'supplier-import',
    ].filter(Boolean),
    pins,
  };
}

export function parseSupplierCatalogCsv(
  csvText: string,
  filename = 'supplier_parts.csv'
): { ok: true; pack: CustomLibraryPack } | { ok: false; error: string } {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      ok: false,
      error: 'CSV dosyasında en az 1 başlık satırı ve 1 bileşen satırı bulunmalıdır.',
    };
  }

  const headerLine = lines[0];
  const delim =
    (headerLine.match(/\t/g)?.length ?? 0) >= 2
      ? '\t'
      : (headerLine.match(/;/g)?.length ?? 0) >= 2
      ? ';'
      : ',';

  const headers = parseCsvLine(headerLine, delim).map((h) => h.toLowerCase().trim());

  const findCol = (patterns: RegExp[]): number =>
    headers.findIndex((h) => patterns.some((re) => re.test(h)));

  const colMpn = findCol([/^mpn$/, /manufacturer.*part/, /mfr.*part/, /uretici.*kod/, /part.?number/, /parca/]);
  const colMfr = findCol([/^manufacturer$/, /^mfr$/, /brand/, /uretici/, /marka/]);
  const colDesc = findCol([/description/, /aciklama/, /comment/, /title/]);
  const colPkg = findCol([/package/, /footprint/, /case/, /kilif/, /paket/]);
  const colVal = findCol([/^value$/, /deger/, /resistance/, /capacitance/]);
  const colLcsc = findCol([/lcsc/, /jlcpcb/, /c.?code/]);
  const colDk = findCol([/digi.?key/, /dk.?part/]);
  const colMouser = findCol([/mouser/]);
  const colOzdisan = findCol([/ozdisan/, /özdisan/]);
  const colClass = findCol([/library.?type/, /jlc.*class/, /basic/]);

  if (colMpn < 0 && colLcsc < 0 && colDesc < 0) {
    return {
      ok: false,
      error:
        'Tanınabilir tedarikçi sütunu (MPN, LCSC Part, DigiKey, Mouser veya Özdisan) bulunamadı.',
    };
  }

  const components: ComponentDefinition[] = [];
  const seenIds = new Set<string>();

  for (let i = 1; i < Math.min(lines.length, 501); i++) {
    const cols = parseCsvLine(lines[i], delim);
    const mpn = (colMpn >= 0 ? cols[colMpn] : '') || (colLcsc >= 0 ? cols[colLcsc] : '');
    if (!mpn) continue;
    const rawClass = colClass >= 0 ? cols[colClass] : '';
    const jlcpcbClass = /basic/i.test(rawClass)
      ? 'Basic'
      : /extended/i.test(rawClass)
      ? 'Extended'
      : undefined;

    const comp = buildComponentFromSupplierRow({
      mpn,
      manufacturer: colMfr >= 0 ? cols[colMfr] : undefined,
      description: colDesc >= 0 ? cols[colDesc] : undefined,
      packageName: colPkg >= 0 ? cols[colPkg] : undefined,
      value: colVal >= 0 ? cols[colVal] : undefined,
      lcsc: colLcsc >= 0 ? cols[colLcsc] : undefined,
      digikey: colDk >= 0 ? cols[colDk] : undefined,
      mouser: colMouser >= 0 ? cols[colMouser] : undefined,
      ozdisan: colOzdisan >= 0 ? cols[colOzdisan] : undefined,
      jlcpcbClass,
    });

    if (seenIds.has(comp.id)) {
      comp.id = `${comp.id}_${i}`;
    }
    seenIds.add(comp.id);
    components.push(comp);
  }

  if (components.length === 0) {
    return {
      ok: false,
      error: 'CSV satırlarından geçerli bileşen çıkarılamadı.',
    };
  }

  const baseName = filename.replace(/\.[^.]+$/, '');
  return {
    ok: true,
    pack: {
      id: `pack_csv_${sanitizeLibraryId(baseName, 'supplier')}_${Date.now().toString(36)}`,
      name: `${baseName} (Tedarikçi CSV)`,
      description: `DigiKey / Mouser / Özdisan / JLCPCB CSV listesinden içe aktarılan ${components.length} bileşen.`,
      author: 'Supplier CSV Import',
      version: '1.0.0',
      sourceFormat: 'supplier_csv',
      createdAt: new Date().toISOString(),
      enabled: true,
      components,
      footprints: [],
    },
  };
}

// ── Built-in Ready-to-Test Ultra Librarian & Multi-Supplier Samples ─────────

export const SAMPLE_ULTRALIBRARIAN_LBR = `<?xml version="1.0" encoding="utf-8"?>
<eagle version="9.6.2">
  <drawing>
    <library>
      <packages>
        <package name="UL_QFN32_5x5_EP">
          <description>Ultra Librarian Verified QFN-32 5x5mm 0.5mm Pitch + Exposed Thermal Pad</description>
          <smd name="1" x="-2.4" y="1.75" dx="0.85" dy="0.28" layer="1"/>
          <smd name="2" x="-2.4" y="1.25" dx="0.85" dy="0.28" layer="1"/>
          <smd name="3" x="-2.4" y="0.75" dx="0.85" dy="0.28" layer="1"/>
          <smd name="4" x="-2.4" y="0.25" dx="0.85" dy="0.28" layer="1"/>
          <smd name="5" x="-2.4" y="-0.25" dx="0.85" dy="0.28" layer="1"/>
          <smd name="6" x="-2.4" y="-0.75" dx="0.85" dy="0.28" layer="1"/>
          <smd name="7" x="-2.4" y="-1.25" dx="0.85" dy="0.28" layer="1"/>
          <smd name="8" x="-2.4" y="-1.75" dx="0.85" dy="0.28" layer="1"/>
          <smd name="9" x="-1.75" y="-2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="10" x="-1.25" y="-2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="11" x="-0.75" y="-2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="12" x="-0.25" y="-2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="13" x="0.25" y="-2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="14" x="0.75" y="-2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="15" x="1.25" y="-2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="16" x="1.75" y="-2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="17" x="2.4" y="-1.75" dx="0.85" dy="0.28" layer="1"/>
          <smd name="18" x="2.4" y="-1.25" dx="0.85" dy="0.28" layer="1"/>
          <smd name="19" x="2.4" y="-0.75" dx="0.85" dy="0.28" layer="1"/>
          <smd name="20" x="2.4" y="-0.25" dx="0.85" dy="0.28" layer="1"/>
          <smd name="21" x="2.4" y="0.25" dx="0.85" dy="0.28" layer="1"/>
          <smd name="22" x="2.4" y="0.75" dx="0.85" dy="0.28" layer="1"/>
          <smd name="23" x="2.4" y="1.25" dx="0.85" dy="0.28" layer="1"/>
          <smd name="24" x="2.4" y="1.75" dx="0.85" dy="0.28" layer="1"/>
          <smd name="25" x="1.75" y="2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="26" x="1.25" y="2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="27" x="0.75" y="2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="28" x="0.25" y="2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="29" x="-0.25" y="2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="30" x="-0.75" y="2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="31" x="-1.25" y="2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="32" x="-1.75" y="2.4" dx="0.28" dy="0.85" layer="1"/>
          <smd name="33" x="0" y="0" dx="3.4" dy="3.4" layer="1"/>
        </package>
      </packages>
    </library>
  </drawing>
</eagle>`;

export const SAMPLE_SUPPLIER_CSV = `MPN,Manufacturer,Description,Package,Value,LCSC Part,DigiKey Part Number,Mouser Part Number,Ozdisan Kod,Library Type
STM32H743VIT6,STMicroelectronics,ARM Cortex-M7 480MHz 2MB Flash MCU,LQFP-64,STM32H743,C140872,497-17782-ND,511-STM32H743VIT6,ST-STM32H743VIT6,Extended
TPS63020DSJR,Texas Instruments,High-Efficiency Single Inductor Buck-Boost 4A,QFN-24,TPS63020,C15483,296-26728-1-ND,595-TPS63020DSJR,TI-TPS63020DSJR,Extended
LAN8720A-CP-TR,Microchip,10/100 RMII Ethernet PHY Transceiver,QFN-24,LAN8720A,C28799,LAN8720A-CP-TRCT-ND,579-LAN8720A-CP-TR,MICROCHIP-LAN8720A,Basic
RC0603FR-072K2L,YAGEO,Resistor 2.2k Ohm 1% 1/10W Thick Film,0603,2.2k,C4190,311-2.20KHRCT-ND,603-RC0603FR-072K2L,YAGEO-RC0603-2K2,Basic`;

/**
 * Unified universal importer supporting:
 * - Ultra Librarian / Autodesk Eagle XML (.lbr)
 * - EasyEDA / LCSC JSON footprint payloads (.json)
 * - DigiKey / Mouser / Özdisan / JLCPCB CSV/TSV component lists (.csv / .tsv)
 * - KiCad (.kicad_mod / .kicad_sym) & Devre EDA (.devrelib.json)
 */
export function parseAnyLibraryFile(
  filename: string,
  raw: string
): { ok: true; pack: CustomLibraryPack; summary: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Boş kütüphane dosyası içe aktarılamaz.' };
  }
  if (trimmed.length > 4 * 1024 * 1024) {
    return { ok: false, error: 'Kütüphane dosyası 4 MB güvenlik sınırını aşıyor.' };
  }
  const lower = filename.toLowerCase();
  const baseName = filename.replace(/\.[^.]+$/, '') || 'Imported_Lib';
  const now = new Date().toISOString();

  // 1. Ultra Librarian / Eagle .lbr XML
  if (lower.endsWith('.lbr') || lower.endsWith('.xml') || /<eagle\b|<package\b/i.test(trimmed.slice(0, 600))) {
    const res = parseUltraLibrarianEagleLbr(trimmed, baseName);
    if (!res.ok) return res;
    const packId = sanitizeLibraryId(`ul_${baseName}_${Date.now().toString(36)}`, 'ul_pack');
    const pack: CustomLibraryPack = {
      id: packId,
      name: `${baseName} (Ultra Librarian)`,
      description: `Ultra Librarian / Eagle .lbr dosyasından içe aktarılan ${res.footprints.length} PCB ayak kalıbı.`,
      author: 'Ultra Librarian (.lbr)',
      version: '1.0.0',
      sourceFormat: 'ultralibrarian',
      createdAt: now,
      enabled: true,
      components: [],
      footprints: res.footprints.map((fp) => ({ ...fp, libraryId: packId })),
    };
    return {
      ok: true,
      pack,
      summary: `Ultra Librarian paketinden ${pack.footprints.length} PCB footprint içe aktarıldı.`,
    };
  }

  // 2. Supplier CSV / TSV (DigiKey / Mouser / Özdisan / JLCPCB)
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    const res = parseSupplierCatalogCsv(trimmed, filename);
    if (!res.ok) return res;
    return {
      ok: true,
      pack: res.pack,
      summary: `Tedarikçi CSV listesinden ${res.pack.components.length} bileşen içe aktarıldı.`,
    };
  }

  // 3. EasyEDA / LCSC JSON footprint check before falling back to .devrelib.json
  if ((lower.endsWith('.json') || trimmed.startsWith('{')) && trimmed.includes('"PAD~')) {
    const res = parseEasyEdaFootprintJson(trimmed, baseName);
    if (res.ok) {
      const packId = sanitizeLibraryId(`easyeda_${res.footprint.id}_${Date.now().toString(36)}`, 'easyeda_pack');
      const pack: CustomLibraryPack = {
        id: packId,
        name: `${res.footprint.id} (EasyEDA/LCSC)`,
        description: `EasyEDA / LCSC JSON dosyasından içe aktarılan PCB ayak kalıbı.`,
        author: 'EasyEDA / LCSC',
        version: '1.0.0',
        sourceFormat: 'easyeda',
        createdAt: now,
        enabled: true,
        components: [],
        footprints: [{ ...res.footprint, libraryId: packId }],
      };
      return {
        ok: true,
        pack,
        summary: `EasyEDA/LCSC footprint "${res.footprint.id}" (${res.footprint.pads.length} pad) içe aktarıldı.`,
      };
    }
  }

  // 4. Fallback to KiCad (.kicad_mod / .kicad_sym) & Native .devrelib.json
  return parseExternalLibraryFile(filename, raw);
}

