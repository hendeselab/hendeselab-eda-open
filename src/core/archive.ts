import type { FabProfileId } from './dfmEngine';
import { evaluatePcbDfm, exportDfmReportMarkdown } from './dfmEngine';
import {
  collectGeneratedProductionFiles,
  generateReleaseManifest,
} from './edaRules';
import type { ProjectGraph } from './types';

// ── IEEE 802.3 CRC-32 Table ──────────────────────────────────────────────────

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  name: string;
  content: string | Uint8Array;
}

/**
 * Pure TypeScript PKZIP builder (Store method 0, UTF-8 bit 11, standard CRC-32).
 * Zero Node/DOM dependencies so it runs identically in Electron, Browser, and node:test.
 */
export function buildZipArchive(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();

  interface PreparedEntry {
    nameBytes: Uint8Array;
    dataBytes: Uint8Array;
    crc: number;
    offset: number;
  }

  const prepared: PreparedEntry[] = [];
  let localTotalSize = 0;
  let cdTotalSize = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, '');
    const nameBytes = encoder.encode(cleanName);
    const dataBytes =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc = computeCrc32(dataBytes);
    const offset = localTotalSize;
    prepared.push({ nameBytes, dataBytes, crc, offset });
    localTotalSize += 30 + nameBytes.length + dataBytes.length;
    cdTotalSize += 46 + nameBytes.length;
  }

  const eocdSize = 22;
  const archive = new Uint8Array(localTotalSize + cdTotalSize + eocdSize);
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);

  // DOS time/date for 2026-01-01 12:00:00
  const dosTime = (12 << 11) | (0 << 5) | 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  // 1. Write Local File Headers + File Data
  let cursor = 0;
  for (const item of prepared) {
    view.setUint32(cursor, 0x04034b50, true);
    view.setUint16(cursor + 4, 20, true); // version needed
    view.setUint16(cursor + 6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(cursor + 8, 0, true); // STORE (method 0)
    view.setUint16(cursor + 10, dosTime, true);
    view.setUint16(cursor + 12, dosDate, true);
    view.setUint32(cursor + 14, item.crc, true);
    view.setUint32(cursor + 18, item.dataBytes.length, true);
    view.setUint32(cursor + 22, item.dataBytes.length, true);
    view.setUint16(cursor + 26, item.nameBytes.length, true);
    view.setUint16(cursor + 28, 0, true); // extra field length
    archive.set(item.nameBytes, cursor + 30);
    archive.set(item.dataBytes, cursor + 30 + item.nameBytes.length);
    cursor += 30 + item.nameBytes.length + item.dataBytes.length;
  }

  // 2. Write Central Directory Headers
  const cdStartOffset = cursor;
  for (const item of prepared) {
    view.setUint32(cursor, 0x02014b50, true);
    view.setUint16(cursor + 4, 20, true); // version made by
    view.setUint16(cursor + 6, 20, true); // version needed
    view.setUint16(cursor + 8, 0x0800, true); // UTF-8 filename flag
    view.setUint16(cursor + 10, 0, true); // STORE
    view.setUint16(cursor + 12, dosTime, true);
    view.setUint16(cursor + 14, dosDate, true);
    view.setUint32(cursor + 16, item.crc, true);
    view.setUint32(cursor + 20, item.dataBytes.length, true);
    view.setUint32(cursor + 24, item.dataBytes.length, true);
    view.setUint16(cursor + 28, item.nameBytes.length, true);
    view.setUint16(cursor + 30, 0, true); // extra length
    view.setUint16(cursor + 32, 0, true); // comment length
    view.setUint16(cursor + 34, 0, true); // disk number start
    view.setUint16(cursor + 36, 0, true); // internal file attrs
    view.setUint32(cursor + 38, 0, true); // external file attrs
    view.setUint32(cursor + 42, item.offset, true); // relative offset of local header
    archive.set(item.nameBytes, cursor + 46);
    cursor += 46 + item.nameBytes.length;
  }

  // 3. Write End of Central Directory (EOCD)
  view.setUint32(cursor, 0x06054b50, true);
  view.setUint16(cursor + 4, 0, true);
  view.setUint16(cursor + 6, 0, true);
  view.setUint16(cursor + 8, prepared.length, true);
  view.setUint16(cursor + 10, prepared.length, true);
  view.setUint32(cursor + 12, cdTotalSize, true);
  view.setUint32(cursor + 16, cdStartOffset, true);
  view.setUint16(cursor + 20, 0, true);

  return archive;
}

export interface ProductionZipBundle {
  zipBytes: Uint8Array;
  manifestJson: string;
  files: Record<string, string>;
  ercErrorCount: number;
  drcErrorCount: number;
  gatePassed: boolean;
}

/**
 * Generates all Gerber RS-274X layers (copper, mask, paste, silkscreen, outline),
 * Excellon drill file, BOM/CPL CSVs, KiCad PCB, SPICE netlist, DFM report, and
 * manifest.json with matching SHA-256 digests, packed into a binary .zip archive.
 */
export function buildProductionZipArchive(
  project: ProjectGraph,
  variantId?: string,
  fabProfileId: FabProfileId = 'jlcpcb_std'
): ProductionZipBundle {
  const dfmReport = evaluatePcbDfm(project, fabProfileId);
  const dfmMarkdown = exportDfmReportMarkdown(project, dfmReport);

  const { files, erc, drc, cam } = collectGeneratedProductionFiles(
    project,
    variantId,
    dfmMarkdown
  );
  const manifestJson = generateReleaseManifest(project, variantId, {
    dfmReportMarkdown: dfmMarkdown,
  });

  const ercErrorCount = erc.filter((e) => e.severity === 'error' && !e.waived).length;
  const drcErrorCount = drc.filter((d) => d.severity === 'error' && !d.waived).length;

  const allFiles: Record<string, string> = {
    ...files,
    'manifest.json': manifestJson,
  };

  const entries: ZipEntryInput[] = Object.entries(allFiles).map(([name, content]) => ({
    name,
    content,
  }));

  return {
    zipBytes: buildZipArchive(entries),
    manifestJson,
    files: allFiles,
    ercErrorCount,
    drcErrorCount,
    gatePassed: ercErrorCount === 0 && drcErrorCount === 0 && cam.ok,
  };
}
