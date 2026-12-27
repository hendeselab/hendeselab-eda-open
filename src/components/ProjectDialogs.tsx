import React, { useEffect, useRef, useState } from 'react';
import { FilePlus2, FolderOpen, HardDrive, Save, X } from 'lucide-react';
import { type Language, localizeText } from '../core/i18n';
import { BOARD_LIMITS_MM, type NewProjectOptions } from '../core/newProject';
import { cleanProjectName, freeName } from '../core/projectFiles';
import type { SaveState } from '../core/projectFiles';
import type { ProjectGraph, SheetSize } from '../core/types';
import { type FolderInfo, type ListedFile, projectStore } from '../platform/projectStore';

const field = 'w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-shell)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-cyan)]';
const plain = 'px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-shell)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap';
const strong = 'px-3.5 py-1.5 rounded-lg text-xs font-bold text-[#07101C] hover:brightness-110 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed';

const Shell: React.FC<{ testId: string; title: string; icon: React.ReactNode; closeLabel: string; wide?: boolean; onClose: () => void; children: React.ReactNode }> = ({
  testId, title, icon, closeLabel, wide, onClose, children,
}) => (
  <div data-testid={testId} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" onMouseDown={onClose}>
    <div
      className={`${wide ? 'max-w-2xl' : 'max-w-lg'} w-full max-h-[88vh] flex flex-col rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-panel)] shadow-2xl`}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center gap-2.5">
        {icon}
        <h2 className="text-sm font-bold text-[var(--text-primary)] flex-1 truncate">{title}</h2>
        <button type="button" aria-label={closeLabel} onClick={onClose} className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]">
          <X className="w-4 h-4" />
        </button>
      </div>
      {children}
    </div>
  </div>
);

/** Where projects are saved unless the user picks another place */
const FolderRow: React.FC<{ lang: Language; folder: FolderInfo | null; onChange: () => void }> = ({ lang, folder, onChange }) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const store = projectStore();
  return (
    <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-shell)]/60 px-3 py-2">
      <HardDrive className="w-4 h-4 shrink-0 text-[var(--accent-gold)]" />
      <div className="min-w-0 flex-1 text-xs">
        <div className="text-[11px] text-[var(--text-muted)]">{L('Varsayılan kayıt klasörü', 'Default save folder')}</div>
        <div data-testid="save-folder" className="font-mono text-[11px] text-[var(--text-primary)] truncate" title={folder?.label}>
          {store.kind === 'download'
            ? L('Bu tarayıcı klasöre yazamıyor; dosyalar İndirilenler klasörüne iner', 'This browser cannot write to a folder; files go to Downloads')
            : folder?.label ?? L('Henüz seçilmedi, ilk kayıtta sorulur', 'Not chosen yet, asked at the first save')}
        </div>
      </div>
      {store.showFolder && (
        <button type="button" onClick={() => void store.showFolder?.()} className={plain}>
          {L('Klasörü Aç', 'Show')}
        </button>
      )}
      {store.kind !== 'download' && (
        <button type="button" data-testid="save-folder-change" onClick={onChange} className={plain}>
          {folder ? L('Değiştir', 'Change') : L('Seç', 'Choose')}
        </button>
      )}
    </div>
  );
};

const SHEETS: SheetSize[] = ['A4', 'A3', 'A2', 'A1'];

export const NewProjectDialog: React.FC<{
  lang: Language;
  takenNames: string[];
  folder: FolderInfo | null;
  onChooseFolder: () => void;
  onCreate: (options: NewProjectOptions & { multiSheet: boolean }) => void;
  onOpenGallery: () => void;
  onClose: () => void;
}> = ({ lang, takenNames, folder, onChooseFolder, onCreate, onOpenGallery, onClose }) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const [name, setName] = useState(() => freeName(L('Yeni Proje', 'New Project'), takenNames));
  const [company, setCompany] = useState('');
  const [sheet, setSheet] = useState<SheetSize>('A4');
  const [w, setW] = useState('80');
  const [h, setH] = useState('50');
  const [layers, setLayers] = useState<2 | 4 | 6 | 8>(2);
  const [multi, setMulti] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const clean = cleanProjectName(name);
  const taken = takenNames.some((n) => n.toLocaleLowerCase('en') === clean.toLocaleLowerCase('en'));
  const size = [w, h].map((v) => Number(v.replace(',', '.')));
  const badSize = size.some((v) => !(v >= BOARD_LIMITS_MM.min && v <= BOARD_LIMITS_MM.max));
  const error = !clean
    ? L('Projeye bir ad verin.', 'Give the project a name.')
    : taken
      ? L('Bu adda açık bir proje var.', 'A project with this name is open.')
      : badSize
        ? L(`Kart ölçüsü ${BOARD_LIMITS_MM.min}–${BOARD_LIMITS_MM.max} mm olmalı.`, `Board size must be ${BOARD_LIMITS_MM.min}–${BOARD_LIMITS_MM.max} mm.`)
        : null;

  return (
    <Shell testId="new-project-dialog" title={L('Yeni Proje', 'New Project')} closeLabel={L('Kapat', 'Close')} icon={<FilePlus2 className="w-4 h-4 text-[var(--accent-cyan)]" />} onClose={onClose}>
      <form
        className="p-5 space-y-3.5 overflow-y-auto text-xs text-[var(--text-secondary)]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!error) onCreate({ name: clean, company: company.trim(), sheetSize: sheet, boardWidthMm: size[0], boardHeightMm: size[1], layers, multiSheet: multi });
        }}
      >
        <label className="block space-y-1">
          <span>{L('Proje adı', 'Project name')}</span>
          <input ref={input} data-testid="new-project-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={field} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span>{L('Şematik', 'Schematic')}</span>
            <select data-testid="new-project-kind" value={multi ? 'multi' : 'one'} onChange={(e) => setMulti(e.target.value === 'multi')} className={field}>
              <option value="one">{L('Boş, tek sayfa', 'Empty, one sheet')}</option>
              <option value="multi">{L('Blok diyagram + alt sayfalar', 'Block diagram + child sheets')}</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span>{L('Sayfa boyutu', 'Sheet size')}</span>
            <select value={sheet} disabled={multi} onChange={(e) => setSheet(e.target.value as SheetSize)} className={`${field} disabled:opacity-50`}>
              {SHEETS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <div className="space-y-1">
            <span>{L('Kart ölçüsü (mm)', 'Board size (mm)')}</span>
            <div className="flex items-center gap-1.5">
              <input aria-label={L('Kart genişliği', 'Board width')} data-testid="new-project-width" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} className={field} />
              <span>×</span>
              <input aria-label={L('Kart yüksekliği', 'Board height')} data-testid="new-project-height" inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} className={field} />
            </div>
          </div>
          <label className="block space-y-1">
            <span>{L('Bakır katman', 'Copper layers')}</span>
            <select data-testid="new-project-layers" value={layers} onChange={(e) => setLayers(Number(e.target.value) as 2 | 4 | 6 | 8)} className={field}>
              {[2, 4, 6, 8].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="block space-y-1">
          <span>{L('Antette görünecek kurum veya kişi (isteğe bağlı)', 'Company or person for the title block (optional)')}</span>
          <input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={60} className={field} />
        </label>
        <FolderRow lang={lang} folder={folder} onChange={onChooseFolder} />
        {error && <p role="alert" data-testid="new-project-error" className="text-rose-400">{error}</p>}
        <div className="flex items-center gap-2 pt-1">
          <button type="button" onClick={onOpenGallery} className={plain}>
            {L('Hazır devrelerden seç…', 'Start from a ready circuit…')}
          </button>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className={plain}>
            {L('Vazgeç', 'Cancel')}
          </button>
          <button type="submit" data-testid="new-project-create" disabled={Boolean(error)} className={strong} style={{ backgroundColor: 'var(--accent-cyan)' }}>
            {L('Oluştur', 'Create')}
          </button>
        </div>
      </form>
    </Shell>
  );
};

export const OpenProjectDialog: React.FC<{
  lang: Language;
  folder: FolderInfo | null;
  onChooseFolder: () => Promise<unknown>;
  /** Without `ref` a file picker opens */
  onOpen: (ref?: string) => void;
  onClose: () => void;
}> = ({ lang, folder, onChooseFolder, onOpen, onClose }) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  const [files, setFiles] = useState<ListedFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    // A folder whose permission has run out is only read after a click
    if (!folder?.ready) {
      setFiles([]);
      return;
    }
    projectStore()
      .list()
      .then(
        (l) => live && setFiles([...l].sort((a, b) => b.modified - a.modified)),
        (e: unknown) => {
          if (!live) return;
          setFiles([]);
          setError(e instanceof Error ? e.message : String(e));
        }
      );
    return () => {
      live = false;
    };
  }, [folder]);
  const name = (f: ListedFile) => f.label.split(/[/\\]/).pop()?.replace(/\.hleda\.json$/i, '') ?? f.label;
  return (
    <Shell testId="open-project-dialog" wide title={L('Proje Aç', 'Open Project')} closeLabel={L('Kapat', 'Close')} icon={<FolderOpen className="w-4 h-4 text-[var(--accent-cyan)]" />} onClose={onClose}>
      <div className="p-5 space-y-3.5 overflow-y-auto text-xs text-[var(--text-secondary)]">
        <FolderRow lang={lang} folder={folder} onChange={() => void onChooseFolder()} />
        {error && <p role="alert" className="text-rose-400">{error}</p>}
        <div data-testid="open-project-list" className="rounded-lg border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] max-h-[46vh] overflow-y-auto">
          {folder && !folder.ready && (
            <button type="button" className="w-full px-3 py-4 text-left hover:bg-[var(--bg-hover)]" onClick={() => projectStore().list().then((l) => setFiles(l))}>
              {L('Klasördeki projeleri göstermek için tıklayın (tarayıcı izin isteyecek)', 'Click to show the projects in the folder (the browser asks for permission)')}
            </button>
          )}
          {files?.length === 0 && folder?.ready !== false && (
            <p className="px-3 py-4 text-[var(--text-muted)]">{L('Klasörde henüz proje yok.', 'No projects in the folder yet.')}</p>
          )}
          {files?.map((f) => (
            <button key={f.ref} type="button" data-testid={`open-file-${name(f)}`} title={f.label} onClick={() => onOpen(f.ref)} className="w-full px-3 py-2 flex items-center gap-3 text-left hover:bg-[var(--bg-hover)]">
              <span className="flex-1 truncate font-medium text-[var(--text-primary)]">{name(f)}</span>
              <span className="text-[var(--text-muted)] tabular-nums">{new Date(f.modified).toLocaleString(lang)}</span>
              <span className="w-16 text-right text-[var(--text-muted)] tabular-nums">{Math.max(1, Math.round(f.size / 1024))} KB</span>
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={plain}>
            {L('Vazgeç', 'Cancel')}
          </button>
          <button type="button" autoFocus data-testid="open-project-browse" onClick={() => onOpen()} className={strong} style={{ backgroundColor: 'var(--accent-cyan)' }}>
            {L('Başka yerden aç…', 'Browse…')}
          </button>
        </div>
      </div>
    </Shell>
  );
};

export const CloseProjectDialog: React.FC<{
  lang: Language;
  project: ProjectGraph;
  state: SaveState;
  target: string | null;
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onClose: () => void;
}> = ({ lang, project, state, target, busy, onSave, onDiscard, onClose }) => {
  const L = (tr: string, en: string) => localizeText(lang, tr, en);
  return (
    <Shell testId="confirm-close-project-modal" title={L('Kapatmadan önce kaydedilsin mi?', 'Save before closing?')} closeLabel={L('Vazgeç', 'Cancel')} icon={<Save className="w-4 h-4 text-amber-400" />} onClose={onClose}>
      <div className="p-5 space-y-4 text-xs text-[var(--text-secondary)]">
        <p className="leading-relaxed">
          <strong className="text-[var(--text-primary)]">{project.name}</strong>{' '}
          {state === 'new'
            ? L('projesi henüz bir dosyaya kaydedilmedi. Kaydetmeden kapatırsanız silinir.', 'has not been saved to a file yet. It is lost if you close it without saving.')
            : L('projesinde kaydedilmemiş değişiklikler var. Kaydetmeden kapatırsanız kaybolur.', 'has unsaved changes. They are lost if you close it without saving.')}
        </p>
        {target && <p className="font-mono text-[11px] text-[var(--text-muted)] break-all">{target}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" data-testid="confirm-close-project-cancel" onClick={onClose} className={plain}>
            {L('Vazgeç', 'Cancel')}
          </button>
          <button type="button" data-testid="confirm-close-project-ok" disabled={busy} onClick={onDiscard} className={`${plain} !text-rose-400 hover:!border-rose-500/60`}>
            {L('Kaydetmeden kapat', 'Close without saving')}
          </button>
          <button type="button" autoFocus data-testid="confirm-close-project-save" disabled={busy} onClick={onSave} className={strong} style={{ backgroundColor: 'var(--accent-cyan)' }}>
            {L('Kaydet ve kapat', 'Save and close')}
          </button>
        </div>
      </div>
    </Shell>
  );
};
