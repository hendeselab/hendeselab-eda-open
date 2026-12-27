import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Send,
  Sparkles,
  Terminal,
  Undo2,
  CheckCircle2,
  AlertTriangle,
  CircuitBoard,
  Cpu,
  Factory,
  RefreshCw,
  Layers,
  ShieldCheck,
  Wand2,
  Settings,
  Zap,
  Lock,
  Check,
  X,
} from 'lucide-react';
import type { ProjectGraph, WorkspaceTab } from '../core/types';
import {
  buildAiProjectContext,
  parseLocalSlashCommand,
  validateAiResponsePayload,
  validateSlashCommandInput,
  type AiControlSettings,
  type AiProviderId,
  type AiProviderStatusResponse,
  type EdaAiAction,
} from '../core/aiCommandEngine';
import { pickLocale, t, type Language } from '../core/i18n';

interface AiCommandStudioProps {
  lang: Language;
  project: ProjectGraph;
  canUndo: boolean;
  aiControl: AiControlSettings;
  onUndo: () => void;
  onUpdateAiControl: (patch: Partial<AiControlSettings>) => void;
  onRunAutoDesign: () => string[];
  onOpenSettings: () => void;
  onExecuteAiActions: (
    actions: EdaAiAction[]
  ) => { logs: string[]; requestedTab?: WorkspaceTab };
  onLaunchModule: (tab: WorkspaceTab) => void;
}

interface CommandEntry {
  id: string;
  timestamp: string;
  sourceLabel: string;
  prompt: string;
  reply: string;
  logs: string[];
  error?: string;
}

interface PendingAiPlan {
  id: string;
  timestamp: string;
  sourceLabel: string;
  prompt: string;
  reply: string;
  actions: EdaAiAction[];
}

const QUICK_PROMPTS: Array<{
  id: string;
  label: Record<Language, string>;
  prompt: Record<Language, string>;
}> = [
  {
    id: 'auto-design-flow',
    label: {
      tr: 'Tam Otomatik Tasarım (ECO + PCB + DFM)',
      en: 'Full Auto-Design (ECO + PCB + DFM)',
      de: 'Voll-Auto-Design (ECO + PCB + DFM)',
      fr: 'Auto-Design Complet (ECO + PCB + DFM)',
      es: 'Auto-Diseño Completo (ECO + PCB + DFM)',
      it: 'Auto-Progetto Completo (ECO + PCB + DFM)',
    },
    prompt: {
      tr: '/autodesign',
      en: '/autodesign',
      de: '/autodesign',
      fr: '/autodesign',
      es: '/autodesign',
      it: '/autodesign',
    },
  },
  {
    id: 'add-decouple',
    label: {
      tr: '100nF Dekuplaj Kondansatörü Ekle',
      en: 'Add 100nF Decoupling Cap',
      de: '100nF-Abblockkondensator hinzufügen',
      fr: 'Ajouter condensateur 100nF',
      es: 'Añadir condensador 100nF',
      it: 'Aggiungi condensatore 100nF',
    },
    prompt: {
      tr: 'Projeye 1 adet 100nF dekuplaj kondansatörü ekle ve ECO senkronunu uygula.',
      en: 'Add one 100nF decoupling capacitor to the project and apply ECO sync.',
      de: 'Fügen Sie einen 100nF-Abblockkondensator hinzu und führen Sie ECO-Sync aus.',
      fr: 'Ajoutez un condensateur de découplage 100nF et appliquez la synchro ECO.',
      es: 'Añada un condensador de desacoplo de 100nF y aplique la sincronización ECO.',
      it: 'Aggiungi un condensatore di disaccoppiamento da 100nF e applica la sincronizzazione ECO.',
    },
  },
  {
    id: 'load-buck',
    label: {
      tr: '5V/3A Buck Prototipi Yükle',
      en: 'Load 5V/3A Buck Prototype',
      de: '5V/3A-Buck-Prototyp laden',
      fr: 'Charger prototype Buck 5V/3A',
      es: 'Cargar prototipo Buck 5V/3A',
      it: 'Carica prototipo Buck 5V/3A',
    },
    prompt: {
      tr: '5V/3A Buck DC-DC güç dönüştürücü prototipini (buck5v) yükle ve PCB sayfasını aç.',
      en: 'Load the 5V/3A Buck DC-DC prototype (buck5v) and open PCB editor.',
      de: 'Laden Sie den 5V/3A-Buck-Prototyp (buck5v) und öffnen Sie den PCB-Editor.',
      fr: 'Chargez le prototype Buck 5V/3A (buck5v) et ouvrez l’éditeur PCB.',
      es: 'Cargue el prototipo Buck 5V/3A (buck5v) y abra el editor PCB.',
      it: 'Carica il prototipo Buck 5V/3A (buck5v) e apri l’editor PCB.',
    },
  },
  {
    id: 'stackup-4l',
    label: {
      tr: '4 Katman + GND Dökümü',
      en: 'Upgrade to 4L + GND Pour',
      de: 'Auf 4 Lagen + GND-Fläche wechseln',
      fr: 'Passer en 4 couches + Plan GND',
      es: 'Cambiar a 4 capas + Plano GND',
      it: 'Passa a 4 strati + Piano GND',
    },
    prompt: {
      tr: 'Kartı 4 katmanlı FR-4 stackup yapısına geçir ve B.Cu üzerinde GND bakır dökümünü aç.',
      en: 'Upgrade stackup to 4-layer FR-4 and enable GND copper pour on B.Cu.',
      de: 'Wechseln Sie auf 4-Lagen-FR-4 und aktivieren Sie die GND-Kupferfläche auf B.Cu.',
      fr: 'Passez à un empilement FR-4 4 couches et activez le plan GND sur B.Cu.',
      es: 'Cambie el apilado a FR-4 de 4 capas y active el plano GND en B.Cu.',
      it: 'Passa a uno stackup FR-4 a 4 strati e attiva il piano GND su B.Cu.',
    },
  },
];

const SLASH_CHEATSHEET: Array<{ cmd: string; desc: Record<Language, string> }> = [
  {
    cmd: '/autodesign',
    desc: {
      tr: 'ECO + Yerleşim + A* Route + GND + DFM otomatik tasarla',
      en: 'Run full ECO + Placement + A* Route + GND Pour + DFM',
      de: 'Vollständiges ECO + Platzierung + A*-Routing + GND + DFM',
      fr: 'Exécuter ECO + Placement + Routage A* + Plan GND + DFM',
      es: 'Ejecutar ECO + Colocación + Ruteo A* + Plano GND + DFM',
      it: 'Esegui ECO + Posizionamento + Routing A* + Piano GND + DFM',
    },
  },
  {
    cmd: '/eco',
    desc: {
      tr: 'Şematik → PCB ECO senkronu uygula',
      en: 'Apply Schematic → PCB ECO sync',
      de: 'Schaltplan → PCB ECO-Sync ausführen',
      fr: 'Appliquer la synchro ECO Schéma → PCB',
      es: 'Aplicar sincronización ECO Esquema → PCB',
      it: 'Applica sincronizzazione ECO Schema → PCB',
    },
  },
  {
    cmd: '/autoroute',
    desc: {
      tr: 'A* otomatik yol yönlendiriciyi çalıştır',
      en: 'Run multi-layer A* auto-router',
      de: 'Multi-Layer-A*-Autorouter starten',
      fr: 'Lancer l’autorouteur A* multicouche',
      es: 'Ejecutar autoruteador A* multicapa',
      it: 'Avvia autorouter A* multistrato',
    },
  },
  {
    cmd: '/stackup 4',
    desc: {
      tr: 'Stackup katman sayısını (2/4/6/8) ayarla',
      en: 'Set stackup layers (2/4/6/8)',
      de: 'Lagenanzahl festlegen (2/4/6/8)',
      fr: 'Définir les couches (2/4/6/8)',
      es: 'Configurar capas del apilado (2/4/6/8)',
      it: 'Imposta gli strati stackup (2/4/6/8)',
    },
  },
  {
    cmd: '/board 70 45',
    desc: {
      tr: 'Kart dış ölçüsünü (mm) değiştir',
      en: 'Resize board outline (mm)',
      de: 'Platinenmaße (mm) anpassen',
      fr: 'Redimensionner la carte (mm)',
      es: 'Cambiar tamaño de placa (mm)',
      it: 'Ridimensiona scheda (mm)',
    },
  },
  {
    cmd: '/pour on',
    desc: {
      tr: 'GND bakır dökümünü aç / kapat (off)',
      en: 'Enable / disable (off) GND pour',
      de: 'GND-Kupferfläche aktivieren / aus (off)',
      fr: 'Activer / désactiver (off) le plan GND',
      es: 'Activar / desactivar (off) plano GND',
      it: 'Attiva / disattiva (off) piano GND',
    },
  },
  {
    cmd: '/add resistor 10k',
    desc: {
      tr: 'Yeni bileşen ekle',
      en: 'Add a component (resistor/capacitor/led...)',
      de: 'Bauteil hinzufügen (resistor/capacitor/led...)',
      fr: 'Ajouter un composant (resistor/capacitor/led...)',
      es: 'Añadir componente (resistor/capacitor/led...)',
      it: 'Aggiungi componente (resistor/capacitor/led...)',
    },
  },
  {
    cmd: '/set R1 4.7k',
    desc: {
      tr: 'Mevcut bileşen değerini güncelle',
      en: 'Update existing component value',
      de: 'Bauteilwert aktualisieren',
      fr: 'Mettre à jour la valeur d’un composant',
      es: 'Actualizar el valor de un componente',
      it: 'Aggiorna il valore di un componente',
    },
  },
  {
    cmd: '/load buck5v',
    desc: {
      tr: 'Hazır devre prototipini yükle',
      en: 'Load ready prototype (rc/rlc/rf50/mcu/buck5v...)',
      de: 'Fertigen Prototyp laden (rc/rlc/rf50/mcu/buck5v...)',
      fr: 'Charger un prototype prêt (rc/rlc/rf50/mcu/buck5v...)',
      es: 'Cargar prototipo listo (rc/rlc/rf50/mcu/buck5v...)',
      it: 'Carica prototipo pronto (rc/rlc/rf50/mcu/buck5v...)',
    },
  },
];

function formatActionChip(action: EdaAiAction): string {
  switch (action.type) {
    case 'add_component':
      return `+ ${action.definitionId}${action.value ? ` (${action.value})` : ''}${
        action.count && action.count > 1 ? ` ×${action.count}` : ''
      }`;
    case 'update_component_value':
      return `${action.refdes} = ${action.value}`;
    case 'delete_component':
      return `- ${action.refdes}`;
    case 'load_prototype':
      return `load:${action.prototypeId}`;
    case 'set_stackup':
      return `${action.layers}L ${action.material ?? 'FR-4'}`;
    case 'set_board_size':
      return `${action.widthMm}×${action.heightMm}mm`;
    case 'update_design_rule':
      return `DRC rules`;
    case 'toggle_gnd_pour':
      return `GND Pour ${action.enabled ? 'ON' : 'OFF'}`;
    case 'apply_eco':
      return 'ECO Sync';
    case 'run_autoroute':
      return 'A* Auto-Route';
    case 'auto_design':
      return 'Auto-Design Pipeline';
    case 'open_module':
      return `→ ${action.tab}`;
  }
}

export const AiCommandStudio: React.FC<AiCommandStudioProps> = ({
  lang,
  project,
  canUndo,
  aiControl,
  onUndo,
  onUpdateAiControl,
  onRunAutoDesign,
  onOpenSettings,
  onExecuteAiActions,
  onLaunchModule,
}) => {
  const isDesktopFileMode =
    typeof window !== 'undefined' && window.location.protocol === 'file:';
  const [provider, setProvider] = useState<AiProviderId>('gemini');
  const [providerStatus, setProviderStatus] = useState<AiProviderStatusResponse['providers'] | null>(
    null
  );
  const [backendReachable, setBackendReachable] = useState<boolean>(!isDesktopFileMode);
  const [statusLoading, setStatusLoading] = useState<boolean>(!isDesktopFileMode);
  const [promptInput, setPromptInput] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [history, setHistory] = useState<CommandEntry[]>([]);
  const [pendingPlan, setPendingPlan] = useState<PendingAiPlan | null>(null);

  const contextSummary = useMemo(() => buildAiProjectContext(project), [project]);

  const fetchProviderStatus = async () => {
    if (isDesktopFileMode) {
      setProviderStatus(null);
      setBackendReachable(false);
      setStatusLoading(false);
      return;
    }
    setStatusLoading(true);
    try {
      const res = await fetch('/api/ai/providers');
      if (res.ok) {
        const data = (await res.json()) as AiProviderStatusResponse;
        if (data.ok && data.providers) {
          setProviderStatus(data.providers);
          setBackendReachable(true);
          return;
        }
      }
      setBackendReachable(false);
    } catch {
      setBackendReachable(false);
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    void fetchProviderStatus();
  }, []);

  const selectedMeta = providerStatus?.[provider];
  const isPromptSlash = promptInput.trim().startsWith('/');

  const dispatchOrStageActions = (
    entryId: string,
    timestamp: string,
    sourceLabel: string,
    prompt: string,
    reply: string,
    actions: EdaAiAction[]
  ) => {
    const hasMutation = actions.some((a) => a.type !== 'open_module');

    if (hasMutation && !aiControl.allowAutonomousControl) {
      setPendingPlan({
        id: entryId,
        timestamp,
        sourceLabel,
        prompt,
        reply,
        actions,
      });
      setPromptInput('');
      return;
    }

    const execRes = actions.length > 0 ? onExecuteAiActions(actions) : { logs: [] };
    setPromptInput('');
    setHistory((prev) => [
      {
        id: entryId,
        timestamp,
        sourceLabel,
        prompt,
        reply,
        logs: execRes.logs,
      },
      ...prev,
    ]);
  };

  const handleApprovePendingPlan = () => {
    if (!pendingPlan) return;
    const execRes = onExecuteAiActions(pendingPlan.actions);
    setHistory((prev) => [
      {
        id: pendingPlan.id,
        timestamp: pendingPlan.timestamp,
        sourceLabel: `${pendingPlan.sourceLabel} · ${pickLocale(lang, {
          tr: 'Onaylandı',
          en: 'Approved',
          de: 'Freigegeben',
          fr: 'Approuvé',
          es: 'Aprobado',
          it: 'Approvato',
        })}`,
        prompt: pendingPlan.prompt,
        reply: pendingPlan.reply,
        logs: execRes.logs,
      },
      ...prev,
    ]);
    setPendingPlan(null);
  };

  const handleDiscardPendingPlan = () => {
    if (!pendingPlan) return;
    setHistory((prev) => [
      {
        id: pendingPlan.id,
        timestamp: pendingPlan.timestamp,
        sourceLabel: `${pendingPlan.sourceLabel} · ${pickLocale(lang, {
          tr: 'İptal',
          en: 'Discarded',
          de: 'Verworfen',
          fr: 'Annulé',
          es: 'Descartado',
          it: 'Annullato',
        })}`,
        prompt: pendingPlan.prompt,
        reply: pickLocale(lang, {
          tr: 'Değişiklik planı kullanıcı tarafından uygulanmadan iptal edildi.',
          en: 'Proposed plan was discarded before mutating the project.',
          de: 'Der vorgeschlagene Plan wurde vor der Anwendung verworfen.',
          fr: 'Le plan proposé a été annulé avant toute modification.',
          es: 'El plan propuesto fue descartado antes de modificar el proyecto.',
          it: 'Il piano proposto è stato annullato prima di modificare il progetto.',
        }),
        logs: [],
      },
      ...prev,
    ]);
    setPendingPlan(null);
  };

  const submitCommand = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || submitting) return;

    const entryId = `ai-entry-${Date.now()}`;
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // 1. Explicit deterministic /slash CLI commands run locally without hitting remote LLM APIs
    if (trimmed.startsWith('/')) {
      const validationError = validateSlashCommandInput(trimmed);
      const cliActions = validationError ? null : parseLocalSlashCommand(trimmed);
      if (validationError || !cliActions) {
        setHistory((prev) => [
          {
            id: entryId,
            timestamp,
            sourceLabel: 'HendeseLab CLI',
            prompt: trimmed,
            reply: '',
            logs: [],
            error:
              validationError ||
              pickLocale(lang, {
                tr: 'Tanınmayan slash komutu. Sağdaki CLI komut listesini inceleyin (ör. /autodesign, /eco, /stackup 4, /load buck5v).',
                en: 'Unrecognized slash command. Check the CLI cheatsheet (e.g. /autodesign, /eco, /stackup 4, /load buck5v).',
                de: 'Unbekannter Slash-Befehl. Prüfen Sie die CLI-Referenz (z. B. /autodesign, /eco, /stackup 4).',
                fr: 'Commande slash inconnue. Consultez l’aide CLI (ex. /autodesign, /eco, /stackup 4).',
                es: 'Comando slash no reconocido. Revise la lista CLI (ej. /autodesign, /eco, /stackup 4).',
                it: 'Comando slash non riconosciuto. Controlla i comandi CLI (es. /autodesign, /eco, /stackup 4).',
              }),
          },
          ...prev,
        ]);
        return;
      }

      dispatchOrStageActions(
        entryId,
        timestamp,
        'HendeseLab CLI',
        trimmed,
        pickLocale(lang, {
          tr: 'Yerel EDA CLI komutu deterministik olarak işlendi.',
          en: 'Local EDA CLI command processed deterministically.',
          de: 'Lokaler EDA-CLI-Befehl deterministisch verarbeitet.',
          fr: 'Commande CLI EDA locale exécutée de manière déterministe.',
          es: 'Comando CLI EDA local procesado de forma determinista.',
          it: 'Comando CLI EDA locale elaborato in modo deterministico.',
        }),
        cliActions
      );
      return;
    }

    // 2. Natural-language AI provider call (server-side Gemini / Claude / ChatGPT)
    if (isDesktopFileMode || !backendReachable) {
      setHistory((prev) => [
        {
          id: entryId,
          timestamp,
          sourceLabel: 'HendeseLab Offline',
          prompt: trimmed,
          reply: '',
          logs: [],
          error: pickLocale(lang, {
            tr: 'Doğal dil AI servisi (/api/ai/command) masaüstü / çevrimdışı oturumda çalışmıyor. /autodesign, /eco, /stackup 4, /board 70 45, /load buck5v gibi yerel CLI komutlarını hemen kullanabilirsiniz.',
            en: 'Natural-language AI backend (/api/ai/command) is unavailable in offline/desktop mode. Use deterministic local /slash commands (/autodesign, /eco, /stackup 4, /board 70 45, /load buck5v) immediately.',
            de: 'Der KI-Backenddienst ist im Offline-/Desktop-Modus nicht verfügbar. Nutzen Sie lokale /slash-Befehle (/autodesign, /eco, /stackup 4, /board 70 45).',
            fr: 'Le serveur IA est indisponible en mode hors ligne/bureau. Utilisez les commandes locales /slash (/autodesign, /eco, /stackup 4).',
            es: 'El servidor de IA no está disponible sin conexión. Use los comandos locales /slash (/autodesign, /eco, /stackup 4, /board 70 45).',
            it: 'Il backend IA non è disponibile offline/desktop. Usa i comandi locali /slash (/autodesign, /eco, /stackup 4).',
          }),
        },
        ...prev,
      ]);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/ai/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          prompt: trimmed,
          lang,
          projectContext: contextSummary,
        }),
      });
      const payload = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            error?: string;
            envVar?: string;
            model?: string;
            reply?: string;
            actions?: unknown[];
          }
        | null;

      if (!res.ok || !payload?.ok) {
        const errMsg =
          payload?.error ||
          pickLocale(lang, {
            tr: `AI servisi yanıt vermedi (HTTP ${res.status}).`,
            en: `AI provider request failed (HTTP ${res.status}).`,
            de: `KI-Anfrage fehlgeschlagen (HTTP ${res.status}).`,
            fr: `La requête IA a échoué (HTTP ${res.status}).`,
            es: `Error de solicitud de IA (HTTP ${res.status}).`,
            it: `Richiesta IA non riuscita (HTTP ${res.status}).`,
          });
        setHistory((prev) => [
          {
            id: entryId,
            timestamp,
            sourceLabel: `${provider.toUpperCase()}`,
            prompt: trimmed,
            reply: '',
            logs: [],
            error: errMsg,
          },
          ...prev,
        ]);
        return;
      }

      const validated = validateAiResponsePayload({
        reply: payload.reply,
        actions: payload.actions,
      });

      dispatchOrStageActions(
        entryId,
        timestamp,
        `${provider.toUpperCase()} (${payload.model || ''})`,
        trimmed,
        validated.reply ||
          pickLocale(lang, {
            tr: 'Komut işlendi.',
            en: 'Command processed.',
            de: 'Befehl verarbeitet.',
            fr: 'Commande traitée.',
            es: 'Comando procesado.',
            it: 'Comando elaborato.',
          }),
        validated.actions
      );
    } catch (err) {
      setHistory((prev) => [
        {
          id: entryId,
          timestamp,
          sourceLabel: provider.toUpperCase(),
          prompt: trimmed,
          reply: '',
          logs: [],
          error:
            err instanceof Error
              ? err.message
              : pickLocale(lang, {
                  tr: 'Ağ hatası oluştu.',
                  en: 'Network error.',
                  de: 'Netzwerkfehler.',
                  fr: 'Erreur réseau.',
                  es: 'Error de red.',
                  it: 'Errore di rete.',
                }),
        },
        ...prev,
      ]);
    } finally {
      setSubmitting(false);
    }
  };

  const providerCards: Array<{
    id: AiProviderId;
    title: string;
    subtitle: string;
    badgeColor: string;
  }> = [
    {
      id: 'gemini',
      title: 'Google Gemini',
      subtitle: 'Gemini 4 Hydrogen',
      badgeColor: '#20B1C8',
    },
    {
      id: 'claude',
      title: 'Anthropic Claude',
      subtitle: 'Claude Sonnet 4',
      badgeColor: '#E6A444',
    },
    {
      id: 'chatgpt',
      title: 'OpenAI ChatGPT',
      subtitle: 'GPT-4o mini',
      badgeColor: '#10B981',
    },
  ];

  const readyLabel = pickLocale(lang, {
    tr: 'Hazır',
    en: 'Ready',
    de: 'Bereit',
    fr: 'Prêt',
    es: 'Listo',
    it: 'Pronto',
  });
  const missingKeyLabel = pickLocale(lang, {
    tr: 'Anahtar Yok',
    en: 'No Secret',
    de: 'Kein Schlüssel',
    fr: 'Clé Manquante',
    es: 'Sin Clave',
    it: 'Nessuna Chiave',
  });

  return (
    <div
      data-testid="ai-command-studio"
      className="h-full w-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)] p-5"
    >
      <div className="max-w-[1340px] mx-auto space-y-4">
        {/* Top Hero + Module Links */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className="w-11 h-11 rounded-xl border flex items-center justify-center shrink-0"
              style={{
                borderColor: 'rgba(var(--accent-primary-rgb), 0.45)',
                backgroundColor: 'rgba(var(--accent-primary-rgb), 0.14)',
                color: 'var(--accent-cyan)',
              }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-[var(--text-primary)]">
                {t(lang, 'nav.aiStudio')}
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 max-w-2xl">
                {pickLocale(lang, {
                  tr: 'Gemini, Claude veya ChatGPT ile doğal dil komutlarıyla devreyi geliştirin ya da doğrudan yerel /slash CLI komutlarını çalıştırın. Kontrol izni verildiğinde otomatik PCB tasarımına geçilebilir.',
                  en: 'Develop schematics and PCBs via Gemini, Claude, or ChatGPT, or run local /slash CLI commands. Grant AI Control Permission to run full automated PCB layout & routing.',
                  de: 'Entwickeln Sie Schaltpläne und PCBs per Gemini, Claude oder ChatGPT oder über lokale /slash-Befehle. Mit KI-Freigabe läuft das automatische PCB-Design durch.',
                  fr: 'Pilotez vos schémas et PCB via Gemini, Claude ou ChatGPT, ou via commandes /slash locales. Activez l’autorisation IA pour lancer le routage PCB automatique.',
                  es: 'Desarrolle esquemáticos y PCBs con Gemini, Claude o ChatGPT, o comandos /slash locales. Active el Permiso de Control IA para pasar a diseño PCB automático.',
                  it: 'Sviluppa schemi e PCB con Gemini, Claude o ChatGPT o comandi locali /slash. Con il permesso IA puoi avviare la progettazione PCB automatica.',
                })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {canUndo && (
              <button
                type="button"
                data-testid="ai-undo-btn"
                onClick={onUndo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/50 bg-amber-500/10 text-amber-300 text-xs font-semibold hover:bg-amber-500/20 whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5" />
                {t(lang, 'nav.undo')}
              </button>
            )}
            <button
              type="button"
              onClick={() => onLaunchModule('schematic')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-xs font-medium hover:border-[var(--accent-cyan)] whitespace-nowrap"
            >
              <Cpu className="w-3.5 h-3.5 text-[#20B1C8]" />
              {t(lang, 'home.mod.hardware.openSch')}
            </button>
            <button
              type="button"
              onClick={() => onLaunchModule('pcb')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-xs font-medium hover:border-[var(--accent-gold)] whitespace-nowrap"
            >
              <CircuitBoard className="w-3.5 h-3.5 text-[#E6A444]" />
              {t(lang, 'home.mod.hardware.openPcb')}
            </button>
            <button
              type="button"
              onClick={() => onLaunchModule('manufacturing')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-xs font-medium hover:border-emerald-400 whitespace-nowrap"
            >
              <Factory className="w-3.5 h-3.5 text-emerald-400" />
              DFM / Gerber
            </button>
          </div>
        </section>

        {/* AI Control Permission & Automatic Design Control Bar */}
        <section
          data-testid="ai-control-bar"
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              data-testid="ai-control-permission-toggle"
              onClick={() =>
                onUpdateAiControl({
                  allowAutonomousControl: !aiControl.allowAutonomousControl,
                })
              }
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all shrink-0 whitespace-nowrap ${
                aiControl.allowAutonomousControl
                  ? 'border-emerald-500/55 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/45 bg-amber-500/10 text-amber-300'
              }`}
            >
              {aiControl.allowAutonomousControl ? (
                <Zap className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-amber-400" />
              )}
              {aiControl.allowAutonomousControl
                ? pickLocale(lang, {
                    tr: 'Otonom Tasarım İzni: AÇIK',
                    en: 'Autonomous Control: ON',
                    de: 'Autonome Steuerung: EIN',
                    fr: 'Contrôle Autonome : ACTIF',
                    es: 'Control Autónomo: ACTIVO',
                    it: 'Controllo Autonomo: ATTIVO',
                  })
                : pickLocale(lang, {
                    tr: 'Salt Okunur Öneri Modu',
                    en: 'Read-Only Advisory Mode',
                    de: 'Schreibgeschützt (Vorschau)',
                    fr: 'Mode Lecture Seule (Aperçu)',
                    es: 'Modo Solo Lectura (Vista Previa)',
                    it: 'Modalità Sola Lettura (Anteprima)',
                  })}
            </button>

            <p className="text-[11.5px] text-[var(--text-muted)] leading-snug">
              {aiControl.allowAutonomousControl
                ? pickLocale(lang, {
                    tr: 'Komutlar onay beklemeden Şematik → ECO → Yerleşim → A* Route → GND Dolgu → DFM akışını yürütür.',
                    en: 'Commands run Schematic → ECO → Placement → A* Route → GND Pour → DFM automatically.',
                    de: 'Befehle führen Schaltplan → ECO → Platzierung → A*-Routing → GND → DFM direkt aus.',
                    fr: 'Les commandes exécutent Schéma → ECO → Placement → Routage A* → Plan GND → DFM.',
                    es: 'Los comandos ejecutan Esquema → ECO → Colocación → Ruteo A* → Plano GND → DFM.',
                    it: 'I comandi eseguono Schema → ECO → Posizionamento → Routing A* → Piano GND → DFM.',
                  })
                : pickLocale(lang, {
                    tr: 'Güvenlik gereği proje değişiklikleri önce onay kartı (Diff) olarak sunulur.',
                    en: 'Project changes are staged as a reviewable diff card before applying.',
                    de: 'Änderungen werden zunächst als prüfbarer Diff-Plan zur Freigabe angezeigt.',
                    fr: 'Les modifications sont présentées comme plan de diff à approuver.',
                    es: 'Los cambios se muestran primero como plan de diff pendiente de aprobación.',
                    it: 'Le modifiche vengono proposte come diff da approvare prima dell’applicazione.',
                  })}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => void fetchProviderStatus()}
              title={pickLocale(lang, {
                tr: 'Sunucu AI Anahtar Durumunu Yenile',
                en: 'Refresh Server Secret Status',
                de: 'Schlüsselstatus aktualisieren',
                fr: 'Actualiser l’état des clés',
                es: 'Actualizar estado de claves',
                it: 'Aggiorna stato chiavi',
              })}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-cyan)] whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
              {pickLocale(lang, {
                tr: 'Durumu Yenile',
                en: 'Refresh',
                de: 'Aktualisieren',
                fr: 'Actualiser',
                es: 'Actualizar',
                it: 'Aggiorna',
              })}
            </button>

            <button
              type="button"
              data-testid="ai-open-settings-btn"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-cyan)] whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5 text-[#20B1C8]" />
              {pickLocale(lang, {
                tr: 'Ayarlar & İzinler',
                en: 'Settings',
                de: 'Einstellungen',
                fr: 'Paramètres',
                es: 'Ajustes',
                it: 'Impostazioni',
              })}
            </button>

            <button
              type="button"
              data-testid="ai-auto-design-btn"
              onClick={() => {
                if (!aiControl.allowAutonomousControl) {
                  onUpdateAiControl({ allowAutonomousControl: true });
                }
                const logs = onRunAutoDesign();
                if (logs.length > 0) {
                  setHistory((prev) => [
                    {
                      id: `ai-auto-${Date.now()}`,
                      timestamp: new Date().toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      }),
                      sourceLabel: 'HendeseLab Auto-Design',
                      prompt: '/autodesign',
                      reply: pickLocale(lang, {
                        tr: 'Otomatik PCB tasarım hattı tamamlandı.',
                        en: 'Autonomous PCB design pipeline finished.',
                        de: 'Autonome PCB-Design-Pipeline abgeschlossen.',
                        fr: 'Pipeline de conception PCB autonome terminé.',
                        es: 'Pipeline de diseño PCB autónomo completado.',
                        it: 'Pipeline di progettazione PCB autonomo completato.',
                      }),
                      logs,
                    },
                    ...prev,
                  ]);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[#07101C] text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap"
              style={{ backgroundColor: 'var(--accent-cyan)' }}
            >
              <Zap className="w-3.5 h-3.5" />
              {pickLocale(lang, {
                tr: 'Otomatik Tasarıma Geç',
                en: 'Auto-Design Board',
                de: 'Auto-Design starten',
                fr: 'Lancer Auto-Design',
                es: 'Iniciar Auto-Diseño',
                it: 'Avvia Auto-Progetto',
              })}
            </button>
          </div>
        </section>

        {/* Provider Selector Row */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {providerCards.map((card) => {
            const st = providerStatus?.[card.id];
            const configured = Boolean(st?.configured);
            const active = provider === card.id;
            return (
              <button
                key={card.id}
                type="button"
                data-testid={`ai-provider-${card.id}`}
                onClick={() => setProvider(card.id)}
                className={`rounded-xl border p-3.5 text-left transition-all flex items-center justify-between gap-3 ${
                  active
                    ? 'bg-[var(--bg-panel-elevated)] border-[var(--accent-cyan)] shadow-md'
                    : 'bg-[var(--bg-panel)] border-[var(--border-hairline)] hover:border-[var(--text-muted)]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0"
                    style={{
                      borderColor: `${card.badgeColor}66`,
                      backgroundColor: `${card.badgeColor}1f`,
                      color: card.badgeColor,
                    }}
                  >
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {card.title}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                      {card.subtitle}
                    </div>
                  </div>
                </div>
                <span
                  data-testid={`ai-provider-status-${card.id}`}
                  className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-semibold border shrink-0 ${
                    statusLoading
                      ? 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                      : configured
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {statusLoading ? '...' : configured ? readyLabel : missingKeyLabel}
                </span>
              </button>
            );
          })}
        </section>

        {/* Main 12-Col Studio Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left 8 cols: Prompt Box, Status Notice, Pending Diff & Transcript */}
          <div className="lg:col-span-8 space-y-4">
            {/* Offline / Desktop Notice when /api backend is unreachable */}
            {!statusLoading && !backendReachable && !isPromptSlash && (
              <div
                data-testid="ai-desktop-offline-banner"
                className="rounded-xl border border-[#20B1C8]/40 bg-[#20B1C8]/10 px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--text-primary)]"
              >
                <Terminal className="w-4 h-4 text-[#20B1C8] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">
                    {pickLocale(lang, {
                      tr: 'Çevrimdışı / Masaüstü Modu — Yerel Deterministik /Slash CLI Aktif',
                      en: 'Offline / Desktop Mode — Local Deterministic /Slash CLI Active',
                      de: 'Offline- / Desktop-Modus — Lokale /Slash-CLI aktiv',
                      fr: 'Mode hors ligne / Bureau — CLI /Slash locale active',
                      es: 'Modo sin conexión / Escritorio — CLI /Slash local activa',
                      it: 'Modalità offline / Desktop — CLI /Slash locale attiva',
                    })}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {pickLocale(lang, {
                      tr: 'Masaüstü paketinde harici AI sunucusu çalışmadığı için doğal dil sorguları devre dışıdır. /autodesign, /eco, /autoroute, /stackup 4, /board 70 45 ve /load buck5v komutları tamamen çevrimdışı çalışır.',
                      en: 'Cloud AI endpoints are offline in desktop/static sessions. All deterministic /slash commands (/autodesign, /eco, /autoroute, /stackup 4, /board 70 45, /load buck5v) run 100% locally.',
                      de: 'Cloud-KI-Endpunkte sind offline nicht aktiv. Alle /slash-Befehle laufen 100 % lokal.',
                      fr: 'Les points d’accès IA cloud sont hors ligne. Toutes les commandes /slash fonctionnent 100 % localement.',
                      es: 'Los endpoints de IA en la nube no están activos sin servidor. Los comandos /slash funcionan 100 % en local.',
                      it: 'Gli endpoint IA cloud non sono attivi offline. I comandi /slash funzionano al 100% in locale.',
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Environment Secret Status Notice when selected provider has no key */}
            {!statusLoading && backendReachable && selectedMeta && !selectedMeta.configured && !isPromptSlash && (
              <div
                data-testid="ai-missing-secret-banner"
                className="rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-200"
              >
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">
                    {pickLocale(lang, {
                      tr: `${selectedMeta.label} sunucu anahtarı (${selectedMeta.envVar}) tanımlı değil.`,
                      en: `${selectedMeta.label} server secret (${selectedMeta.envVar}) is not configured.`,
                      de: `${selectedMeta.label} Server-Schlüssel (${selectedMeta.envVar}) ist nicht gesetzt.`,
                      fr: `La clé serveur ${selectedMeta.label} (${selectedMeta.envVar}) n’est pas configurée.`,
                      es: `El secreto del servidor ${selectedMeta.label} (${selectedMeta.envVar}) no está configurado.`,
                      it: `Il segreto server ${selectedMeta.label} (${selectedMeta.envVar}) non è configurato.`,
                    })}
                  </div>
                  <div className="text-[11px] opacity-90">
                    {pickLocale(lang, {
                      tr: `Güvenlik gereği API anahtarları tarayıcıda girilmez; sunucunun .env dosyasına ${selectedMeta.envVar} ekleyebilir veya hemen "/autodesign", "/stackup 4", "/eco" gibi yerel CLI komutlarını çalıştırabilirsiniz.`,
                      en: `For security, API keys are managed server-side in .env (${selectedMeta.envVar}). You can also run local /slash CLI commands immediately.`,
                      de: `Aus Sicherheitsgründen werden API-Schlüssel serverseitig unter .env (${selectedMeta.envVar}) verwaltet. Lokale /slash-CLI-Befehle laufen sofort.`,
                      fr: `Pour votre sécurité, les clés API sont gérées côté serveur dans .env (${selectedMeta.envVar}). Les commandes locales /slash fonctionnent sans clé.`,
                      es: `Por seguridad, las claves API se gestionan en el servidor en .env (${selectedMeta.envVar}). También puede usar los comandos locales /slash al instante.`,
                      it: `Per sicurezza, le chiavi API sono gestite lato server in .env (${selectedMeta.envVar}). Puoi eseguire subito i comandi locali /slash.`,
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Staged Advisory Diff Card (shown when Autonomous Control is OFF) */}
            {pendingPlan && (
              <div
                data-testid="ai-pending-plan"
                className="rounded-2xl border border-[#E6A444]/60 bg-[#E6A444]/10 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#E6A444] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      {pickLocale(lang, {
                        tr: 'Onay Bekleyen Tasarım Planı (Salt Okunur Önizleme)',
                        en: 'Pending Design Plan (Review Diff Before Applying)',
                        de: 'Ausstehender Design-Plan (Vor Anwendung prüfen)',
                        fr: 'Plan de conception en attente (Vérifier avant d’appliquer)',
                        es: 'Plan de diseño pendiente (Revisar antes de aplicar)',
                        it: 'Piano di progettazione in sospeso (Verifica prima di applicare)',
                      })}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] mt-1">
                      {pendingPlan.reply}
                    </p>
                  </div>
                  <span className="font-mono text-[10.5px] text-[var(--text-muted)] shrink-0">
                    {pendingPlan.actions.length}{' '}
                    {pickLocale(lang, {
                      tr: 'işlem',
                      en: 'actions',
                      de: 'Aktionen',
                      fr: 'actions',
                      es: 'acciones',
                      it: 'azioni',
                    })}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {pendingPlan.actions.map((act, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-md border border-[#E6A444]/40 bg-[var(--bg-shell)] font-mono text-[11px] text-[var(--text-primary)]"
                    >
                      {formatActionChip(act)}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="ai-discard-plan-btn"
                    onClick={handleDiscardPendingPlan}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-xs font-medium text-[var(--text-secondary)] hover:text-rose-300"
                  >
                    <X className="w-3.5 h-3.5" />
                    {pickLocale(lang, {
                      tr: 'İptal Et',
                      en: 'Discard',
                      de: 'Verwerfen',
                      fr: 'Annuler',
                      es: 'Descartar',
                      it: 'Scarta',
                    })}
                  </button>
                  <button
                    type="button"
                    data-testid="ai-approve-plan-btn"
                    onClick={handleApprovePendingPlan}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 text-[#07101C] text-xs font-bold hover:brightness-110"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {pickLocale(lang, {
                      tr: 'İzin Ver & Uygula',
                      en: 'Approve & Apply',
                      de: 'Freigeben & Anwenden',
                      fr: 'Approuver & Appliquer',
                      es: 'Aprobar y Aplicar',
                      it: 'Approva e Applica',
                    })}
                  </button>
                </div>
              </div>
            )}

            {/* Command Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCommand(promptInput);
              }}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label
                  htmlFor="ai-command-input"
                  className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
                >
                  <Wand2 className="w-3.5 h-3.5 text-[#20B1C8]" />
                  {pickLocale(lang, {
                    tr: 'Mühendislik Komutu veya /Slash CLI',
                    en: 'Engineering Prompt or /Slash CLI',
                    de: 'Entwicklungs-Prompt oder /Slash-CLI',
                    fr: 'Instruction d’ingénierie ou /Slash CLI',
                    es: 'Instrucción de ingeniería o /Slash CLI',
                    it: 'Comando di progettazione o /Slash CLI',
                  })}
                </label>
                <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-[var(--text-muted)]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  {pickLocale(lang, {
                    tr: 'Doğrulanmış Şema · Sunucu Tarafı API',
                    en: 'Schema-Validated · Server-Side API',
                    de: 'Schema-validiert · Server-API',
                    fr: 'Schéma validé · API serveur',
                    es: 'Esquema validado · API del servidor',
                    it: 'Schema validato · API lato server',
                  })}
                </span>
              </div>

              <textarea
                id="ai-command-input"
                data-testid="ai-command-input"
                rows={3}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void submitCommand(promptInput);
                  }
                }}
                placeholder={pickLocale(lang, {
                  tr: 'Örnek: "Projeye 4.7k direnç ekle ve 4 katmanlı FR-4 stackup yap" veya yerel komut "/autodesign"',
                  en: 'Example: "Add a 4.7k resistor and switch to 4-layer FR-4 stackup" or local command "/autodesign"',
                  de: 'Beispiel: "4,7k-Widerstand hinzufügen und auf 4-Lagen-FR-4 wechseln" oder "/autodesign"',
                  fr: 'Exemple : "Ajouter une résistance 4,7k et passer en FR-4 4 couches" ou "/autodesign"',
                  es: 'Ejemplo: "Añadir resistencia de 4.7k y usar FR-4 de 4 capas" o comando "/autodesign"',
                  it: 'Esempio: "Aggiungi resistore 4.7k e passa a FR-4 4 strati" oppure "/autodesign"',
                })}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-shell)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-cyan)]"
              />

              {/* Quick Chips + Submit */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {QUICK_PROMPTS.map((qp) => (
                    <button
                      key={qp.id}
                      type="button"
                      onClick={() => setPromptInput(qp.prompt[lang])}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-cyan)] transition-colors"
                    >
                      {qp.label[lang]}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  data-testid="ai-submit-btn"
                  disabled={!promptInput.trim() || submitting}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-[#07101C] text-xs font-bold hover:brightness-110 disabled:opacity-45 transition-all shrink-0 whitespace-nowrap"
                  style={{ backgroundColor: 'var(--accent-cyan)' }}
                >
                  {submitting ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  {isPromptSlash
                    ? pickLocale(lang, {
                        tr: 'CLI Komutunu Uygula',
                        en: 'Run CLI Command',
                        de: 'CLI-Befehl ausführen',
                        fr: 'Exécuter commande CLI',
                        es: 'Ejecutar comando CLI',
                        it: 'Esegui comando CLI',
                      })
                    : pickLocale(lang, {
                        tr: 'Komutu Çalıştır',
                        en: 'Run AI Command',
                        de: 'KI-Befehl ausführen',
                        fr: 'Exécuter commande IA',
                        es: 'Ejecutar comando IA',
                        it: 'Esegui comando IA',
                      })}
                </button>
              </div>
            </form>

            {/* Execution Transcript */}
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-[var(--text-primary)]">
                  {pickLocale(lang, {
                    tr: 'Komut Geçmişi ve Uygulanan İşlemler',
                    en: 'Command Log & Applied EDA Mutations',
                    de: 'Befehlsverlauf & angewendete EDA-Änderungen',
                    fr: 'Historique et modifications EDA appliquées',
                    es: 'Historial de comandos y cambios EDA aplicados',
                    it: 'Cronologia comandi e modifiche EDA applicate',
                  })}
                </h2>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  {history.length}{' '}
                  {pickLocale(lang, {
                    tr: 'kayıt',
                    en: 'entries',
                    de: 'Einträge',
                    fr: 'entrées',
                    es: 'registros',
                    it: 'voci',
                  })}
                </span>
              </div>

              {history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-shell)]/60 p-6 text-center text-xs text-[var(--text-muted)]">
                  {pickLocale(lang, {
                    tr: 'Henüz komut çalıştırılmadı. Yukarıdan bir yapay zekâ isteği gönderin veya /autodesign, /stackup 4, /eco gibi bir CLI komutu deneyin.',
                    en: 'No commands run yet. Send an AI prompt above or test a local CLI command like /autodesign, /stackup 4, or /eco.',
                    de: 'Noch keine Befehle ausgeführt. Senden Sie einen KI-Prompt oder testen Sie /autodesign, /stackup 4 oder /eco.',
                    fr: 'Aucune commande exécutée. Envoyez une instruction IA ou testez /autodesign, /stackup 4 ou /eco.',
                    es: 'Aún no hay comandos ejecutados. Envíe una instrucción de IA o pruebe /autodesign, /stackup 4 o /eco.',
                    it: 'Nessun comando eseguito. Invia un prompt IA o prova /autodesign, /stackup 4 o /eco.',
                  })}
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {history.map((entry) => (
                    <div
                      key={entry.id}
                      data-testid="ai-history-entry"
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono text-[var(--text-muted)]">
                        <span className="text-[var(--accent-cyan)] font-semibold">
                          {entry.sourceLabel}
                        </span>
                        <span>{entry.timestamp}</span>
                      </div>
                      <div className="text-xs font-medium text-[var(--text-primary)]">
                        &gt; {entry.prompt}
                      </div>
                      {entry.error ? (
                        <div
                          data-testid="ai-entry-error"
                          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 flex items-start gap-2"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400" />
                          <span>{entry.error}</span>
                        </div>
                      ) : (
                        <>
                          <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                            {entry.reply}
                          </div>
                          {entry.logs.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {entry.logs.map((log, i) => (
                                <span
                                  key={i}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-[11px] font-mono text-emerald-300"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  {log}
                                </span>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right 4 cols: Live Project Context + Slash CLI Reference */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#E6A444]" />
                <h2 className="text-xs font-bold text-[var(--text-primary)]">
                  {pickLocale(lang, {
                    tr: 'AI Bağlam Özeti (Canlı Proje)',
                    en: 'Live Project Context Sent to AI',
                    de: 'Live-Projektkontext für KI',
                    fr: 'Contexte projet transmis à l’IA',
                    es: 'Contexto en vivo enviado a la IA',
                    it: 'Contesto progetto inviato all’IA',
                  })}
                </h2>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {pickLocale(lang, {
                      tr: 'Proje',
                      en: 'Project',
                      de: 'Projekt',
                      fr: 'Projet',
                      es: 'Proyecto',
                      it: 'Progetto',
                    })}
                  </div>
                  <div className="font-bold text-[var(--accent-cyan)] truncate">
                    {contextSummary.name}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {pickLocale(lang, {
                      tr: 'Boyut / Katman',
                      en: 'Board',
                      de: 'Platine',
                      fr: 'Carte',
                      es: 'Placa',
                      it: 'Scheda',
                    })}
                  </div>
                  <div className="font-bold text-[var(--text-primary)]">
                    {contextSummary.boardWidthMm}×{contextSummary.boardHeightMm} · {contextSummary.layers}L
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">ERC / DRC / ECO</div>
                  <div className="font-bold text-[var(--text-primary)]">
                    {contextSummary.ercErrorCount} / {contextSummary.drcErrorCount} / {contextSummary.ecoDiffCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">JLCPCB DFM</div>
                  <div
                    className={`font-bold ${
                      contextSummary.dfmManufacturable ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {contextSummary.dfmScore}/100
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#20B1C8]" />
                <h2 className="text-xs font-bold text-[var(--text-primary)]">
                  {pickLocale(lang, {
                    tr: 'Hızlı Yerel /Slash CLI Komutları',
                    en: 'Local /Slash CLI Commands',
                    de: 'Lokale /Slash-CLI-Befehle',
                    fr: 'Commandes locales /Slash CLI',
                    es: 'Comandos locales /Slash CLI',
                    it: 'Comandi locali /Slash CLI',
                  })}
                </h2>
              </div>
              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-shell)] overflow-hidden">
                {SLASH_CHEATSHEET.map((item) => (
                  <button
                    key={item.cmd}
                    type="button"
                    onClick={() => setPromptInput(item.cmd)}
                    className="w-full px-3 py-2 text-left hover:bg-[var(--bg-hover)]/60 transition-colors flex flex-col gap-0.5"
                  >
                    <span className="font-mono text-[11px] font-semibold text-[#20B1C8]">
                      {item.cmd}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {item.desc[lang]}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

