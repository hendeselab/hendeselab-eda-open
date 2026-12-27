import 'dotenv/config';
import express from 'express';
import { createServer as createHttpServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import { COMPONENT_LIBRARY } from './src/core/library';
import {
  inferCategoryAndSymbol,
  inferFootprintIdFromPackage,
  parseEasyEdaFootprintJson,
  type SupplierPartHit,
  type SupplierSource,
} from './src/core/supplierImporter';
import {
  validateAiResponsePayload,
  type AiProviderId,
} from './src/core/aiCommandEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_SOURCES = new Set<SupplierSource>(['all', 'jlcpcb', 'digikey', 'mouser', 'ozdisan']);
const ALLOWED_AI_PROVIDERS = new Set<AiProviderId>(['gemini', 'claude', 'chatgpt']);
const LCSC_CODE_RE = /^C\d{3,9}$/;
const FETCH_TIMEOUT_MS = 6500;
const AI_TIMEOUT_MS = 30000;
const MAX_UPSTREAM_BYTES = 2 * 1024 * 1024;

const AI_MODELS: Record<AiProviderId, { label: string; model: string; envVar: string }> = {
  gemini: {
    label: 'Google Gemini',
    model: 'gemini-4-hydrogen',
    envVar: 'GEMINI_API_KEY',
  },
  claude: {
    label: 'Anthropic Claude',
    model: 'claude-sonnet-4-20250514',
    envVar: 'ANTHROPIC_API_KEY',
  },
  chatgpt: {
    label: 'OpenAI ChatGPT',
    model: 'gpt-4o-mini',
    envVar: 'OPENAI_API_KEY',
  },
};

function getProviderApiKey(provider: AiProviderId): string | null {
  const raw =
    provider === 'gemini'
      ? process.env.GEMINI_API_KEY
      : provider === 'claude'
      ? process.env.ANTHROPIC_API_KEY
      : process.env.OPENAI_API_KEY;
  const trimmed = raw?.trim() ?? '';
  if (!trimmed || trimmed === 'MY_GEMINI_API_KEY' || trimmed === 'YOUR_API_KEY') return null;
  return trimmed;
}

function buildEdaSystemInstruction(lang: string): string {
  return [
    'You are the integrated EDA Command Engine inside HendeseLab EDA (Schematic, Multi-Layer PCB, SPICE, RF & DFM).',
    `Always respond in the user's interface language (${lang.toUpperCase()}).`,
    'You MUST return strictly valid JSON matching this schema:',
    '{"reply":"concise engineering explanation","actions":[...]}',
    'Supported action objects (use ONLY when the user requests modifying or navigating the project; return [] for pure Q&A/analysis):',
    '- {"type":"add_component","definitionId":"resistor|capacitor|inductor|diode|led|nmos|ldo|opamp|ic8|crystal|switch|header2|sma","value":"10k","count":1}',
    '- {"type":"update_component_value","refdes":"R1","value":"4.7k"}',
    '- {"type":"delete_component","refdes":"R2"}',
    '- {"type":"load_prototype","prototypeId":"rc|rlc|rf50|mcu|buck5v|opamp-amp|esp32-iot|mosfet-driver|ldo-psu|bridge-rect"}',
    '- {"type":"set_stackup","layers":2|4|6|8,"material":"fr4|rogers"}',
    '- {"type":"set_board_size","widthMm":60,"heightMm":40}',
    '- {"type":"update_design_rule","minTrackWidthMm":0.15,"minClearanceMm":0.15}',
    '- {"type":"toggle_gnd_pour","enabled":true,"layer":"B.Cu|In1.Cu"}',
    '- {"type":"apply_eco"}',
    '- {"type":"run_autoroute"}',
    '- {"type":"auto_design","enforceDfm":true,"gndPour":true} (runs full autonomous ECO + placement + A* routing + GND pour + DFM verification)',
    '- {"type":"open_module","tab":"schematic|pcb|manufacturing|simulation|rf|library|guide|design-hub|analysis-hub"}',
    'Be accurate, practical, and DFM-aware (JLCPCB/PCBWay/Eurocircuits limits). Never output markdown code fences around the JSON.',
  ].join('\n');
}

function extractJsonObject(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Model returned non-JSON output.');
  }
}

async function fetchJsonWithLimits(
  url: string,
  init?: RequestInit
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'HendeseLab-EDA/1.0',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    const text = await res.text();
    if (text.length > MAX_UPSTREAM_BYTES) {
      return { ok: false, error: 'Response exceeded size limit' };
    }
    return { ok: true, data: JSON.parse(text) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

async function queryJlcpcbLive(query: string): Promise<SupplierPartHit[]> {
  const res = await fetchJsonWithLimits(
    'https://jlcpcb.com/api/overseas-pcb-order/v1/shoppingCart/smtGood/selectSmtComponentList',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPage: 1,
        pageSize: 15,
        keyword: query,
        searchSource: 'search',
      }),
    }
  );
  if (!res.ok) return [];
  const payload = res.data as {
    data?: {
      componentPageInfo?: {
        list?: Array<{
          componentCode?: string;
          componentModelEn?: string;
          componentBrandEn?: string;
          describe?: string;
          componentSpecificationEn?: string;
          stockCount?: number;
          componentLibraryType?: string;
          dataManualUrl?: string;
          componentPrices?: Array<{ productPrice?: number }>;
        }>;
      };
    };
  };
  const list = payload?.data?.componentPageInfo?.list;
  if (!Array.isArray(list)) return [];

  return list
    .filter((item) => Boolean(item.componentCode && item.componentModelEn))
    .slice(0, 15)
    .map((item) => {
      const mpn = String(item.componentModelEn).trim();
      const desc = String(item.describe || mpn).trim();
      const pkg = String(item.componentSpecificationEn || '').trim();
      const inferred = inferCategoryAndSymbol(`${mpn} ${desc} ${pkg}`);
      const fpId = inferFootprintIdFromPackage(pkg, desc, inferred.refPrefix);
      const price = item.componentPrices?.[0]?.productPrice;
      const safeDatasheet =
        typeof item.dataManualUrl === 'string' && /^https?:\/\//i.test(item.dataManualUrl)
          ? item.dataManualUrl
          : undefined;
      return {
        id: `jlc_${item.componentCode}`,
        mpn,
        manufacturer: String(item.componentBrandEn || 'JLCPCB / LCSC').trim(),
        description: desc,
        packageName: pkg || fpId,
        matchedFootprintId: fpId,
        category: inferred.category,
        source: 'JLCPCB Live',
        stock: typeof item.stockCount === 'number' ? item.stockCount : undefined,
        unitPriceUsd: typeof price === 'number' ? price : undefined,
        jlcpcbClass: item.componentLibraryType === 'base' ? 'Basic' : 'Extended',
        supplierCodes: { lcsc: String(item.componentCode) },
        datasheetUrl: safeDatasheet,
      };
    });
}

async function queryMouserLive(query: string): Promise<SupplierPartHit[]> {
  const apiKey = process.env.MOUSER_API_KEY?.trim();
  if (!apiKey) return [];
  const res = await fetchJsonWithLimits(
    `https://api.mouser.com/api/v1/search/keyword?apiKey=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        SearchByKeywordRequest: {
          keyword: query,
          records: 10,
          startingRecord: 0,
        },
      }),
    }
  );
  if (!res.ok) return [];
  const payload = res.data as {
    SearchResults?: {
      Parts?: Array<{
        ManufacturerPartNumber?: string;
        MouserPartNumber?: string;
        Manufacturer?: string;
        Description?: string;
        DataSheetUrl?: string;
        AvailabilityInStock?: string;
      }>;
    };
  };
  const parts = payload?.SearchResults?.Parts;
  if (!Array.isArray(parts)) return [];
  return parts
    .filter((p) => Boolean(p.ManufacturerPartNumber))
    .slice(0, 10)
    .map((p, idx) => {
      const mpn = String(p.ManufacturerPartNumber).trim();
      const desc = String(p.Description || mpn).trim();
      const inferred = inferCategoryAndSymbol(`${mpn} ${desc}`);
      const fpId = inferFootprintIdFromPackage('', desc, inferred.refPrefix);
      const stockNum = Number(String(p.AvailabilityInStock || '').replace(/[^0-9]/g, ''));
      const safeDatasheet =
        typeof p.DataSheetUrl === 'string' && /^https?:\/\//i.test(p.DataSheetUrl)
          ? p.DataSheetUrl
          : undefined;
      return {
        id: `mouser_${p.MouserPartNumber || idx}`,
        mpn,
        manufacturer: String(p.Manufacturer || 'Mouser').trim(),
        description: desc,
        packageName: fpId,
        matchedFootprintId: fpId,
        category: inferred.category,
        source: 'Mouser Live',
        stock: Number.isFinite(stockNum) && stockNum > 0 ? stockNum : undefined,
        supplierCodes: p.MouserPartNumber ? { mouser: String(p.MouserPartNumber) } : {},
        datasheetUrl: safeDatasheet,
      };
    });
}

function searchIndexedCrossCatalog(query: string, source: SupplierSource): SupplierPartHit[] {
  const q = query.toLowerCase();
  return COMPONENT_LIBRARY.filter((comp) => {
    if (comp.defaultRole !== 'physical') return false;
    if (source === 'jlcpcb' && !comp.supplierCodes?.lcsc) return false;
    if (source === 'digikey' && !comp.supplierCodes?.digikey) return false;
    if (source === 'mouser' && !comp.supplierCodes?.mouser) return false;
    if (source === 'ozdisan' && !comp.supplierCodes?.ozdisan) return false;
    if (!q) return true;
    const hay = [
      comp.mpn,
      comp.name,
      comp.nameTr,
      comp.manufacturer,
      comp.footprintId ?? '',
      comp.specs ?? '',
      comp.descriptionTr,
      comp.supplierCodes?.lcsc ?? '',
      comp.supplierCodes?.digikey ?? '',
      comp.supplierCodes?.mouser ?? '',
      comp.supplierCodes?.ozdisan ?? '',
      ...(comp.tags ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  })
    .slice(0, 40)
    .map((comp) => ({
      id: `cat_${comp.id}`,
      mpn: comp.mpn,
      manufacturer: comp.manufacturer,
      description: comp.specs || comp.descriptionTr,
      packageName: comp.footprintId ?? 'SMD',
      matchedFootprintId: comp.footprintId ?? 'SOIC_8',
      category: comp.category,
      source: 'Cross-Supplier Catalog',
      jlcpcbClass: comp.jlcpcbClass,
      supplierCodes: comp.supplierCodes ?? {},
      datasheetUrl: /^https?:\/\//i.test(comp.datasheet) ? comp.datasheet : undefined,
      existingComponentId: comp.id,
    }));
}

async function startServer() {
  const app = express();
  const httpServer = createHttpServer(app);
  app.use(express.json({ limit: '512kb' }));

  // Secure supplier search proxy (strictly hardcoded upstream hosts, no arbitrary URLs)
  app.get('/api/suppliers/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const q = rawQ.slice(0, 100);
    const rawSource = typeof req.query.source === 'string' ? req.query.source.toLowerCase() : 'all';
    const source: SupplierSource = ALLOWED_SOURCES.has(rawSource as SupplierSource)
      ? (rawSource as SupplierSource)
      : 'all';

    const localHits = searchIndexedCrossCatalog(q, source);
    const liveSources: string[] = [];
    const liveHits: SupplierPartHit[] = [];

    if (q.length >= 2) {
      const tasks: Array<Promise<void>> = [];
      if (source === 'all' || source === 'jlcpcb') {
        tasks.push(
          queryJlcpcbLive(q).then((hits) => {
            if (hits.length > 0) {
              liveSources.push('JLCPCB / LCSC Live');
              liveHits.push(...hits);
            }
          })
        );
      }
      if ((source === 'all' || source === 'mouser') && process.env.MOUSER_API_KEY) {
        tasks.push(
          queryMouserLive(q).then((hits) => {
            if (hits.length > 0) {
              liveSources.push('Mouser Live');
              liveHits.push(...hits);
            }
          })
        );
      }
      await Promise.all(tasks);
    }

    // Deduplicate by MPN+LCSC while prioritizing live hits
    const seen = new Set<string>();
    const combined: SupplierPartHit[] = [];
    for (const hit of [...liveHits, ...localHits]) {
      const key = `${hit.mpn.toUpperCase()}::${hit.supplierCodes.lcsc ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(hit);
    }

    res.json({
      ok: true,
      query: q,
      source,
      liveSources,
      total: combined.length,
      results: combined.slice(0, 50),
    });
  });

  // Live LCSC / EasyEDA footprint geometry fetcher (strict LCSC C-code validation)
  app.get('/api/suppliers/lcsc-footprint', async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : '';
    if (!LCSC_CODE_RE.test(code)) {
      res.status(400).json({
        ok: false,
        error: 'Geçerli bir LCSC/JLCPCB parça kodu girin (ör. C25804, C14663, C8734).',
      });
      return;
    }

    const upstream = await fetchJsonWithLimits(
      `https://easyeda.com/api/products/${encodeURIComponent(code)}/components?version=6.4.19.5`
    );
    if (!upstream.ok) {
      res.status(502).json({
        ok: false,
        error: `EasyEDA / LCSC servisine erişilemedi (${upstream.error}). Dosya yükleme ile .kicad_mod / .lbr / EasyEDA JSON içe aktarabilirsiniz.`,
      });
      return;
    }

    const parsed = parseEasyEdaFootprintJson(upstream.data as Record<string, unknown>, `LCSC_${code}`);
    if (!parsed.ok) {
      res.status(422).json({ ok: false, error: parsed.error });
      return;
    }

    res.json({
      ok: true,
      code,
      footprint: parsed.footprint,
    });
  });

  // Multi-LLM AI Command Studio provider availability (booleans only — never expose secrets)
  app.get('/api/ai/providers', (_req, res) => {
    res.json({
      ok: true,
      providers: {
        gemini: {
          configured: Boolean(getProviderApiKey('gemini')),
          ...AI_MODELS.gemini,
        },
        claude: {
          configured: Boolean(getProviderApiKey('claude')),
          ...AI_MODELS.claude,
        },
        chatgpt: {
          configured: Boolean(getProviderApiKey('chatgpt')),
          ...AI_MODELS.chatgpt,
        },
      },
    });
  });

  // Multi-LLM AI Command Studio execution route (Gemini 4 Hydrogen, Claude, ChatGPT)
  app.post('/api/ai/command', async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const providerRaw = typeof body?.provider === 'string' ? body.provider.toLowerCase() : 'gemini';
    if (!ALLOWED_AI_PROVIDERS.has(providerRaw as AiProviderId)) {
      res.status(400).json({ ok: false, code: 'INVALID_PROVIDER', error: 'Invalid AI provider.' });
      return;
    }
    const provider = providerRaw as AiProviderId;
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > 4000) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_PROMPT',
        error: 'Prompt must be between 1 and 4000 characters.',
      });
      return;
    }
    const lang = typeof body?.lang === 'string' ? body.lang.slice(0, 5) : 'en';
    const projectContext =
      body?.projectContext && typeof body.projectContext === 'object'
        ? JSON.stringify(body.projectContext).slice(0, 8000)
        : '{}';

    const apiKey = getProviderApiKey(provider);
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'PROVIDER_NOT_CONFIGURED',
        provider,
        envVar: AI_MODELS[provider].envVar,
        error: `${AI_MODELS[provider].label} API key (${AI_MODELS[provider].envVar}) is not configured in server environment secrets.`,
      });
      return;
    }

    const systemInstruction = buildEdaSystemInstruction(lang);
    const userMessage = `Active HendeseLab EDA Project Context:\n${projectContext}\n\nEngineer Command:\n${prompt}`;

    try {
      let rawText = '';

      if (provider === 'gemini') {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: { 'User-Agent': 'HendeseLab-EDA/1.0' },
          },
        });
        const response = await ai.models.generateContent({
          model: AI_MODELS.gemini.model,
          contents: userMessage,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: { type: Type.STRING },
                actions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      type: { type: Type.STRING },
                      definitionId: { type: Type.STRING },
                      value: { type: Type.STRING },
                      refdes: { type: Type.STRING },
                      count: { type: Type.NUMBER },
                      prototypeId: { type: Type.STRING },
                      layers: { type: Type.NUMBER },
                      material: { type: Type.STRING },
                      widthMm: { type: Type.NUMBER },
                      heightMm: { type: Type.NUMBER },
                      minTrackWidthMm: { type: Type.NUMBER },
                      minClearanceMm: { type: Type.NUMBER },
                      enabled: { type: Type.BOOLEAN },
                      layer: { type: Type.STRING },
                      tab: { type: Type.STRING },
                    },
                    required: ['type'],
                  },
                },
              },
              required: ['reply', 'actions'],
            },
          },
        });
        rawText = response.text ?? '';
      } else if (provider === 'claude') {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
        try {
          const upstream = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model: AI_MODELS.claude.model,
              max_tokens: 1024,
              system: systemInstruction,
              messages: [{ role: 'user', content: userMessage }],
            }),
          });
          if (!upstream.ok) {
            const errTxt = (await upstream.text()).slice(0, 300);
            res.status(502).json({
              ok: false,
              code: 'UPSTREAM_ERROR',
              provider,
              error: `Claude API returned HTTP ${upstream.status}: ${errTxt}`,
            });
            return;
          }
          const data = (await upstream.json()) as {
            content?: Array<{ type?: string; text?: string }>;
          };
          rawText = data.content?.find((b) => b.type === 'text')?.text ?? '';
        } finally {
          clearTimeout(timer);
        }
      } else {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
        try {
          const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model: AI_MODELS.chatgpt.model,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: systemInstruction },
                { role: 'user', content: userMessage },
              ],
            }),
          });
          if (!upstream.ok) {
            const errTxt = (await upstream.text()).slice(0, 300);
            res.status(502).json({
              ok: false,
              code: 'UPSTREAM_ERROR',
              provider,
              error: `OpenAI API returned HTTP ${upstream.status}: ${errTxt}`,
            });
            return;
          }
          const data = (await upstream.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          rawText = data.choices?.[0]?.message?.content ?? '';
        } finally {
          clearTimeout(timer);
        }
      }

      const parsedJson = extractJsonObject(rawText);
      const validated = validateAiResponsePayload(parsedJson);
      res.json({
        ok: true,
        provider,
        model: AI_MODELS[provider].model,
        reply: validated.reply || 'Command processed.',
        actions: validated.actions,
        rejectedCount: validated.rejectedCount,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI provider request failed.';
      res.status(502).json({
        ok: false,
        code: 'UPSTREAM_ERROR',
        provider,
        error: msg,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      // Live reload shares the port of the app instead of opening a second one to the whole network
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  // Nobody has to sign in and the AI routes spend the owner's API keys, so only this computer may
  // connect. HOST=0.0.0.0 opens it to the network on purpose.
  const HOST = process.env.HOST?.trim() || '127.0.0.1';
  httpServer.listen(PORT, HOST, () => {
    console.log(`HendeseLab EDA server running on http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}`);
  });
}

startServer();
