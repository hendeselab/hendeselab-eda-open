import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  Globe,
  Download,
  Upload,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Plus,
  CircuitBoard,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';
import { COMPONENT_LIBRARY } from '../core/library';
import type {
  ComponentDefinition,
  CustomLibraryPack,
  FootprintDefinition,
} from '../core/types';
import {
  buildComponentFromSupplierRow,
  buildSupplierExternalLinks,
  parseAnyLibraryFile,
  SAMPLE_SUPPLIER_CSV,
  SAMPLE_ULTRALIBRARIAN_LBR,
  type SupplierPartHit,
  type SupplierSource,
} from '../core/supplierImporter';
import { localizeText, type Language } from '../core/i18n';
import { FootprintPreviewSvg } from './LibrarySvgPreview';

interface SupplierHubTabProps {
  lang: Language;
  onAddLibraryPack: (pack: CustomLibraryPack) => void;
  onAddCustomComponent: (packId: string, newPackName: string, comp: ComponentDefinition) => void;
  onAddCustomFootprint: (packId: string, newPackName: string, fp: FootprintDefinition) => void;
  onAddComponentToSchematic: (definitionId: string) => void;
  customLibraries: CustomLibraryPack[];
}

function buildOfflineFallbackHits(query: string, source: SupplierSource): SupplierPartHit[] {
  const q = query.trim().toLowerCase();
  return COMPONENT_LIBRARY.filter((c) => {
    if (c.defaultRole !== 'physical') return false;
    if (source === 'jlcpcb' && !c.supplierCodes?.lcsc) return false;
    if (source === 'digikey' && !c.supplierCodes?.digikey) return false;
    if (source === 'mouser' && !c.supplierCodes?.mouser) return false;
    if (source === 'ozdisan' && !c.supplierCodes?.ozdisan) return false;
    if (!q) return true;
    const hay = [
      c.mpn,
      c.name,
      c.nameTr,
      c.manufacturer,
      c.footprintId ?? '',
      c.specs ?? '',
      c.descriptionTr,
      c.supplierCodes?.lcsc ?? '',
      c.supplierCodes?.digikey ?? '',
      c.supplierCodes?.mouser ?? '',
      c.supplierCodes?.ozdisan ?? '',
      ...(c.tags ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  })
    .slice(0, 40)
    .map((c) => ({
      id: `cat_${c.id}`,
      mpn: c.mpn,
      manufacturer: c.manufacturer,
      description: c.specs || c.descriptionTr,
      packageName: c.footprintId ?? 'SMD',
      matchedFootprintId: c.footprintId ?? 'SOIC_8',
      category: c.category,
      source: 'Cross-Supplier Catalog',
      jlcpcbClass: c.jlcpcbClass,
      supplierCodes: c.supplierCodes ?? {},
      datasheetUrl: /^https?:\/\//i.test(c.datasheet) ? c.datasheet : undefined,
      existingComponentId: c.id,
    }));
}

export const SupplierHubTab: React.FC<SupplierHubTabProps> = ({
  lang,
  onAddLibraryPack,
  onAddCustomComponent,
  onAddCustomFootprint,
  onAddComponentToSchematic,
  customLibraries,
}) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);

  const isDesktopFileMode =
    typeof window !== 'undefined' && window.location.protocol === 'file:';
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<SupplierSource>('all');
  const [results, setResults] = useState<SupplierPartHit[]>(() =>
    buildOfflineFallbackHits('', 'all')
  );
  const [liveSources, setLiveSources] = useState<string[]>([]);
  const [offlineMode, setOfflineMode] = useState<boolean>(isDesktopFileMode);
  const [searching, setSearching] = useState(false);

  // LCSC / EasyEDA live footprint fetcher state
  const [lcscCode, setLcscCode] = useState('C8734');
  const [fetchingFp, setFetchingFp] = useState(false);
  const [fetchedFp, setFetchedFp] = useState<FootprintDefinition | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const runSearch = useCallback(
    async (searchText: string, src: SupplierSource) => {
      if (isDesktopFileMode) {
        setResults(buildOfflineFallbackHits(searchText, src));
        setLiveSources([]);
        setOfflineMode(true);
        setSearching(false);
        return;
      }
      setSearching(true);
      try {
        const res = await fetch(
          `/api/suppliers/search?q=${encodeURIComponent(searchText.trim())}&source=${encodeURIComponent(src)}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            results?: SupplierPartHit[];
            liveSources?: string[];
          };
          if (data.ok && Array.isArray(data.results)) {
            setResults(data.results);
            setLiveSources(data.liveSources ?? []);
            setOfflineMode(false);
            setSearching(false);
            return;
          }
        }
      } catch {
        // Offline / Electron desktop fallback
      }
      setResults(buildOfflineFallbackHits(searchText, src));
      setLiveSources([]);
      setOfflineMode(true);
      setSearching(false);
    },
    [isDesktopFileMode]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runSearch(query, source);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [query, source, runSearch]);

  const handleFetchLcscFootprint = async (codeOverride?: string) => {
    const code = (codeOverride ?? lcscCode).trim().toUpperCase();
    if (!/^C\d{3,9}$/.test(code)) {
      setFeedback({
        ok: false,
        message: L(
          'Geçerli bir LCSC / JLCPCB kodu girin (ör. C25804, C8734, C14663).',
          'Enter a valid LCSC / JLCPCB part code (e.g. C25804, C8734, C14663).'
        ),
      });
      return;
    }
    setLcscCode(code);
    if (isDesktopFileMode || offlineMode) {
      setFeedback({
        ok: false,
        message: L(
          'Masaüstü / çevrimdışı modda canlı LCSC sorgusu için yerel sunucu gerekir. Sağdaki .lbr / .kicad_mod / .csv yükleyici ile doğrudan footprint ekleyebilirsiniz.',
          'Live LCSC fetch requires the web backend server. In desktop/offline mode, use the local .lbr / .kicad_mod / .csv importer on the right.'
        ),
      });
      return;
    }
    setFetchingFp(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/suppliers/lcsc-footprint?code=${encodeURIComponent(code)}`);
      const data = (await res.json()) as {
        ok?: boolean;
        footprint?: FootprintDefinition;
        error?: string;
      };
      if (res.ok && data.ok && data.footprint) {
        setFetchedFp(data.footprint);
        setFeedback({
          ok: true,
          message: L(
            `${code} için EasyEDA/LCSC ayak kalıbı (${data.footprint.id} · ${data.footprint.pads.length} pad) çekildi.`,
            `Fetched EasyEDA/LCSC footprint (${data.footprint.id} · ${data.footprint.pads.length} pads) for ${code}.`
          ),
        });
      } else {
        setFeedback({
          ok: false,
          message:
            data.error ||
            L(
              'LCSC footprint servisine ulaşılamadı. Ultra Librarian (.lbr / .kicad_mod) yükleyebilirsiniz.',
              'LCSC footprint service unreachable. You can upload Ultra Librarian (.lbr / .kicad_mod).'
            ),
        });
      }
    } catch {
      setOfflineMode(true);
      setFeedback({
        ok: false,
        message: L(
          'Çevrimdışı modda canlı LCSC sorgusu yapılamaz; yerel .lbr / .kicad_mod / .json dosyası yükleyin.',
          'Live LCSC fetch unavailable offline; upload a local .lbr / .kicad_mod / .json file.'
        ),
      });
    } finally {
      setFetchingFp(false);
    }
  };

  const handleSaveFetchedFootprint = () => {
    if (!fetchedFp) return;
    const existingSupplierPack = customLibraries.find((p) => p.id === 'pack_supplier_hub');
    onAddCustomFootprint(
      existingSupplierPack ? existingSupplierPack.id : '__new__',
      'Tedarikci_ve_UltraLibrarian',
      fetchedFp
    );
    setFeedback({
      ok: true,
      message: L(
        `Footprint "${fetchedFp.id}" PCB kütüphanesine kaydedildi.`,
        `Saved footprint "${fetchedFp.id}" to PCB library.`
      ),
    });
  };

  const handleImportHit = (hit: SupplierPartHit, placeImmediately: boolean) => {
    if (hit.existingComponentId) {
      if (placeImmediately) {
        onAddComponentToSchematic(hit.existingComponentId);
      }
      setFeedback({
        ok: true,
        message: L(
          `${hit.mpn} yerleşik kütüphaneden şematiğe yerleştirildi.`,
          `${hit.mpn} placed into schematic from built-in library.`
        ),
      });
      return;
    }

    const comp = buildComponentFromSupplierRow({
      mpn: hit.mpn,
      manufacturer: hit.manufacturer,
      description: hit.description,
      packageName: hit.packageName,
      lcsc: hit.supplierCodes.lcsc,
      digikey: hit.supplierCodes.digikey,
      mouser: hit.supplierCodes.mouser,
      ozdisan: hit.supplierCodes.ozdisan,
      jlcpcbClass: hit.jlcpcbClass,
      datasheet: hit.datasheetUrl,
      footprintIdOverride: hit.matchedFootprintId,
    });

    const existingPack = customLibraries.find((p) => p.name === 'Tedarikci_ve_UltraLibrarian');
    onAddCustomComponent(
      existingPack ? existingPack.id : '__new__',
      'Tedarikci_ve_UltraLibrarian',
      comp
    );
    if (placeImmediately) {
      window.setTimeout(() => onAddComponentToSchematic(comp.id), 50);
    }
    setFeedback({
      ok: true,
      message: L(
        `${hit.mpn} (${hit.source}) kütüphaneye aktarıldı (${comp.footprintId}).`,
        `Imported ${hit.mpn} (${hit.source}) into library (${comp.footprintId}).`
      ),
    });
  };

  const handleUniversalFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const parsed = parseAnyLibraryFile(file.name, reader.result);
      if (!parsed.ok) {
        setFeedback({ ok: false, message: parsed.error });
      } else {
        onAddLibraryPack(parsed.pack);
        setFeedback({ ok: true, message: parsed.summary });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImportSampleUl = () => {
    const res = parseAnyLibraryFile('UL_QFN32_5x5_EP.lbr', SAMPLE_ULTRALIBRARIAN_LBR);
    if (res.ok) {
      onAddLibraryPack(res.pack);
      if (res.pack.footprints[0]) setFetchedFp(res.pack.footprints[0]);
      setFeedback({ ok: true, message: res.summary });
    }
  };

  const handleImportSampleCsv = () => {
    const res = parseAnyLibraryFile('DigiKey_Mouser_Ozdisan_JLCPCB_Parts.csv', SAMPLE_SUPPLIER_CSV);
    if (res.ok) {
      onAddLibraryPack(res.pack);
      setFeedback({ ok: true, message: res.summary });
    }
  };

  const quickQueries = ['ESP32', 'STM32', 'Buck', 'USB-C', '100nF', 'CAN', 'MOSFET', 'Qwiic'];
  const activeQueryLinks = buildSupplierExternalLinks(query || 'STM32F103C8T6');

  return (
    <div data-testid="supplier-hub-tab" className="p-3.5 space-y-3">
      {/* Top Supplier Search & Source Filter */}
      <div className="p-3 rounded border border-[var(--border-hairline)] bg-[var(--bg-shell)] space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#20B1C8]" />
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                {L(
                  'Tedarikçi Kataloğu & Ultra Librarian Entegrasyonu',
                  'Supplier Part Catalog & Ultra Librarian Hub'
                )}
              </h3>
              {liveSources.length > 0 ? (
                <span className="font-mono text-[10.5px] text-emerald-400">
                  · {liveSources.join(' + ')}
                </span>
              ) : offlineMode ? (
                <span
                  data-testid="supplier-offline-badge"
                  className="font-mono text-[10.5px] text-amber-400"
                >
                  · {L('Yerel Katalog Modu (135+ Parça + .csv/.lbr)', 'Local Catalog Mode (135+ Parts + .csv/.lbr)')}
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              {L(
                'JLCPCB/LCSC canlı arama, DigiKey / Mouser / Özdisan çapraz kodları, LCSC footprint çekme ve Ultra Librarian (.lbr / .kicad_mod) içe aktarma.',
                'Live JLCPCB/LCSC search, DigiKey / Mouser / Ozdisan cross-references, LCSC footprint fetch, and Ultra Librarian (.lbr / .kicad_mod) import.'
              )}
            </p>
          </div>

          {/* Direct Portal Links for Current Query */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {(
              [
                { label: 'DigiKey', url: activeQueryLinks.digikey },
                { label: 'Mouser', url: activeQueryLinks.mouser },
                { label: 'Özdisan', url: activeQueryLinks.ozdisan },
                { label: 'JLCPCB Parts', url: activeQueryLinks.jlcpcb },
                { label: 'Ultra Librarian', url: activeQueryLinks.ultralibrarian },
              ] as const
            ).map((portal) => (
              <a
                key={portal.label}
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[#20B1C8] hover:text-[#20B1C8] transition-colors"
              >
                {portal.label}
                <ExternalLink className="w-2.5 h-2.5 opacity-75" />
              </a>
            ))}
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              data-testid="supplier-search-input"
              aria-label={L('Tedarikçilerde Bileşen Ara', 'Search Supplier Parts')}
              placeholder={L(
                'MPN, LCSC kodu (C8734), DigiKey/Mouser/Özdisan kodu veya anahtar kelime ara...',
                'Search MPN, LCSC code (C8734), DigiKey/Mouser/Ozdisan code or keyword...'
              )}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runSearch(query, source);
              }}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-[#20B1C8]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            {(
              [
                { id: 'all', label: L('Tümü', 'All') },
                { id: 'jlcpcb', label: 'JLCPCB / LCSC' },
                { id: 'digikey', label: 'DigiKey' },
                { id: 'mouser', label: 'Mouser' },
                { id: 'ozdisan', label: 'Özdisan' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                data-testid={`supplier-filter-${s.id}`}
                onClick={() => setSource(s.id)}
                className={`px-2.5 py-1.5 rounded border transition-colors ${
                  source === s.id
                    ? 'border-[#20B1C8] bg-[#20B1C8]/15 text-[#20B1C8] font-medium'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {s.label}
              </button>
            ))}

            <button
              type="button"
              data-testid="supplier-search-btn"
              onClick={() => void runSearch(query, source)}
              disabled={searching}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#20B1C8] text-[#0B121F] font-semibold hover:bg-[#32c4db] disabled:opacity-60"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              {L('Ara', 'Search')}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[var(--text-muted)]">{L('Hızlı arama:', 'Quick search:')}</span>
          {quickQueries.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => setQuery(term)}
              className="px-2 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] font-mono text-[10.5px] text-[var(--text-secondary)] hover:border-[#E6A444] hover:text-[#E6A444] transition-colors"
            >
              {term}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          data-testid="supplier-hub-feedback"
          className={`flex items-center gap-2 px-3 py-2 rounded border text-xs ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Main 2-Column Split: Results Table + Ultra Librarian & LCSC Footprint Importer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Supplier Search Results Table */}
        <div className="xl:col-span-8 border border-[var(--border-subtle)] rounded overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)] flex items-center justify-between text-[11px]">
            <span className="font-medium text-[var(--text-primary)]">
              {L('Eşleşen Tedarikçi Bileşenleri', 'Matching Supplier Components')} ({results.length})
            </span>
            <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
              DigiKey · Mouser · Özdisan · JLCPCB/LCSC
            </span>
          </div>
          <div className="max-h-[520px] overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-[var(--bg-shell)]">
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="py-2 px-3 font-medium">MPN & {L('Açıklama', 'Description')}</th>
                  <th className="py-2 px-2.5 font-medium">{L('Paket / FP', 'Package / FP')}</th>
                  <th className="py-2 px-2.5 font-medium">{L('Tedarikçi Kodları', 'Supplier Codes')}</th>
                  <th className="py-2 px-2.5 font-medium text-right">{L('İşlem', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {results.map((hit) => {
                  const links = buildSupplierExternalLinks(hit.mpn, hit.supplierCodes);
                  return (
                    <tr
                      key={hit.id}
                      data-testid={`supplier-row-${hit.id}`}
                      className="hover:bg-[var(--bg-hover)]/45 transition-colors align-top"
                    >
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            {hit.mpn}
                          </span>
                          <span className="text-[10.5px] text-[var(--text-muted)]">
                            {hit.manufacturer}
                          </span>
                          {hit.jlcpcbClass && (
                            <span
                              className={`font-mono text-[10px] ${
                                hit.jlcpcbClass === 'Basic' ? 'text-emerald-400' : 'text-[#E6A444]'
                              }`}
                            >
                              · JLC {hit.jlcpcbClass}
                            </span>
                          )}
                          {hit.source !== 'Cross-Supplier Catalog' && (
                            <span className="font-mono text-[10px] text-[#20B1C8]">
                              · {hit.source}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5 line-clamp-2">
                          {hit.description}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] font-mono">
                          <a
                            href={links.digikey}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--text-muted)] hover:text-[#20B1C8]"
                          >
                            DigiKey↗
                          </a>
                          <a
                            href={links.mouser}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--text-muted)] hover:text-[#20B1C8]"
                          >
                            Mouser↗
                          </a>
                          <a
                            href={links.ozdisan}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--text-muted)] hover:text-[#20B1C8]"
                          >
                            Özdisan↗
                          </a>
                          <a
                            href={links.jlcpcb}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--text-muted)] hover:text-[#20B1C8]"
                          >
                            JLCPCB↗
                          </a>
                          <a
                            href={links.ultralibrarian}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#E6A444] hover:underline"
                          >
                            UltraLibrarian FP↗
                          </a>
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 font-mono text-[11px] whitespace-nowrap">
                        <div className="text-[var(--text-primary)]">{hit.matchedFootprintId}</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate max-w-[115px]">
                          {hit.packageName}
                        </div>
                        {typeof hit.stock === 'number' && (
                          <div className="text-[10px] text-emerald-400 mt-0.5">
                            Stok: {hit.stock.toLocaleString()}
                            {typeof hit.unitPriceUsd === 'number' ? ` · $${hit.unitPriceUsd.toFixed(4)}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 font-mono text-[10.5px] space-y-0.5 whitespace-nowrap">
                        {hit.supplierCodes.lcsc && (
                          <div className="text-[#20B1C8]">LCSC: {hit.supplierCodes.lcsc}</div>
                        )}
                        {hit.supplierCodes.digikey && (
                          <div className="text-[var(--text-secondary)]">DK: {hit.supplierCodes.digikey}</div>
                        )}
                        {hit.supplierCodes.mouser && (
                          <div className="text-[var(--text-secondary)]">MS: {hit.supplierCodes.mouser}</div>
                        )}
                        {hit.supplierCodes.ozdisan && (
                          <div className="text-[#E6A444]">ÖZ: {hit.supplierCodes.ozdisan}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap space-y-1">
                        <div>
                          <button
                            type="button"
                            data-testid={`supplier-import-${hit.id}`}
                            onClick={() => handleImportHit(hit, true)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#20B1C8]/50 bg-[#20B1C8]/12 text-[#20B1C8] font-medium hover:bg-[#20B1C8]/22 transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            {hit.existingComponentId ? L('Şematiğe Ekle', 'Place') : L('İçe Aktar', 'Import')}
                          </button>
                        </div>
                        {hit.supplierCodes.lcsc && (
                          <div>
                            <button
                              type="button"
                              onClick={() => void handleFetchLcscFootprint(hit.supplierCodes.lcsc)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[var(--border-subtle)] text-[10.5px] text-[var(--text-secondary)] hover:border-[#E6A444] hover:text-[#E6A444] transition-colors"
                            >
                              <CircuitBoard className="w-3 h-3" />
                              {L('LCSC FP Çek', 'Fetch LCSC FP')}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {results.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-xs text-[var(--text-muted)]">
                      {L(
                        'Sonuç bulunamadı. Üstteki DigiKey, Mouser, Özdisan veya JLCPCB bağlantılarıyla dış katalogda arayabilir veya CSV/LBR içe aktarabilirsiniz.',
                        'No matching parts found. Use the DigiKey, Mouser, Ozdisan, or JLCPCB links above or import CSV/LBR.'
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Live LCSC Footprint Fetcher + Ultra Librarian & Supplier CSV Importer */}
        <div className="xl:col-span-4 space-y-3">
          {/* Card 1: LCSC / EasyEDA Live Footprint Fetcher */}
          <div className="p-3.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-shell)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <CircuitBoard className="w-4 h-4 text-[#E6A444]" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {L('LCSC / EasyEDA Canlı Footprint Çek', 'Live LCSC / EasyEDA Footprint Fetch')}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              {L(
                'JLCPCB/LCSC parça kodunu (ör. C8734, C25804, C14663) girerek gerçek pad geometrisini doğrudan PCB kütüphanesine çekin.',
                'Enter an LCSC/JLCPCB code (e.g. C8734, C25804, C14663) to fetch real pad geometry directly into the PCB library.'
              )}
            </p>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                data-testid="lcsc-code-input"
                value={lcscCode}
                onChange={(e) => setLcscCode(e.target.value.toUpperCase())}
                placeholder="C8734"
                className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-panel)] border border-[var(--border-hairline)] font-mono text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#E6A444]"
              />
              <button
                type="button"
                data-testid="lcsc-fetch-fp-btn"
                disabled={fetchingFp}
                onClick={() => void handleFetchLcscFootprint()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#E6A444] text-[#0B121F] text-xs font-semibold hover:bg-[#f0b458] disabled:opacity-60"
              >
                {fetchingFp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                {L('FP Çek', 'Fetch FP')}
              </button>
            </div>

            {fetchedFp && (
              <div
                data-testid="fetched-footprint-preview"
                className="border border-[var(--border-subtle)] rounded bg-[var(--bg-canvas)] overflow-hidden space-y-2 p-2.5"
              >
                <div className="flex items-center justify-between text-[10.5px] font-mono text-[var(--text-muted)]">
                  <span className="text-[var(--text-primary)] font-semibold truncate">
                    {fetchedFp.id}
                  </span>
                  <span>
                    {fetchedFp.pads.length}P · {fetchedFp.courtyardW}×{fetchedFp.courtyardH}mm
                  </span>
                </div>
                <FootprintPreviewSvg fp={fetchedFp} className="w-full h-32" />
                <button
                  type="button"
                  data-testid="save-fetched-fp-btn"
                  onClick={handleSaveFetchedFootprint}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-emerald-500 text-[#0B121F] text-xs font-semibold hover:bg-emerald-400"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {L('PCB Ayak Kalıbını Kaydet', 'Save PCB Footprint')}
                </button>
              </div>
            )}
          </div>

          {/* Card 2: Ultra Librarian (.lbr / .kicad_mod) & Supplier CSV Importer */}
          <div className="p-3.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-shell)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {L('Ultra Librarian & Tedarikçi Listesi İçe Aktar', 'Ultra Librarian & Supplier CSV Import')}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              {L(
                'Ultra Librarian’dan indirdiğiniz Eagle (.lbr) veya KiCad (.kicad_mod / .kicad_sym) footprint paketlerini ya da DigiKey, Mouser, Özdisan ve JLCPCB CSV parça listelerini doğrudan yükleyin.',
                'Upload Ultra Librarian Eagle (.lbr) or KiCad (.kicad_mod / .kicad_sym) footprint packages, or DigiKey, Mouser, Ozdisan, and JLCPCB CSV part lists directly.'
              )}
            </p>

            <label className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded border border-dashed border-[#20B1C8]/60 bg-[#20B1C8]/10 text-[#20B1C8] text-xs font-semibold hover:bg-[#20B1C8]/20 cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              {L('Dosya Yükle (.lbr / .kicad_mod / .csv / .json)', 'Upload File (.lbr / .kicad_mod / .csv / .json)')}
              <input
                type="file"
                accept=".lbr,.xml,.kicad_mod,.kicad_sym,.csv,.tsv,.json,.devrelib"
                onChange={handleUniversalFileUpload}
                className="hidden"
              />
            </label>

            <div className="pt-1 space-y-1.5">
              <div className="text-[10.5px] font-medium text-[var(--text-muted)]">
                {L('Tek Tıkla Test / Örnek İçe Aktarma:', '1-Click Sample Import:')}
              </div>
              <button
                type="button"
                data-testid="import-ul-sample-btn"
                onClick={handleImportSampleUl}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[11px] text-[var(--text-primary)] hover:border-[#E6A444] hover:text-[#E6A444] transition-colors"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <CircuitBoard className="w-3.5 h-3.5 text-[#E6A444] shrink-0" />
                  Ultra Librarian QFN-32-EP (.lbr)
                </span>
                <span className="font-mono text-[10px] text-[#E6A444] shrink-0">33 Pad</span>
              </button>
              <button
                type="button"
                data-testid="import-supplier-csv-sample-btn"
                onClick={handleImportSampleCsv}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[11px] text-[var(--text-primary)] hover:border-emerald-400 hover:text-emerald-300 transition-colors"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  {L('DigiKey/Mouser/Özdisan/JLC (.csv)', 'DigiKey/Mouser/Ozdisan/JLC (.csv)')}
                </span>
                <span className="font-mono text-[10px] text-emerald-400 shrink-0">4 Parça</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
