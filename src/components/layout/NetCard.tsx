import React from 'react';
import { nmToMm } from '../../core/library';
import type { ExtractedNet, ProjectGraph } from '../../core/types';
import { type ApplyNetRename, NetNameEditor } from '../NetNameEditor';

/** Properties of the selected or highlighted net: its name to edit, its pins and its copper */
export const NetCard: React.FC<{
  tr: boolean;
  project: ProjectGraph;
  nets: ExtractedNet[];
  name: string;
  onRename: ApplyNetRename;
  onPickPart: (uuid: string) => void;
}> = ({ tr, project, nets, name, onRename, onPickPart }) => {
  const net = nets.find((n) => n.name === name);
  const same = (n: string) => n.toUpperCase() === name.toUpperCase();
  const tracks = project.pcb.tracks.filter((t) => same(t.netName));
  const vias = project.pcb.vias.filter((v) => same(v.netName)).length;
  let mm = 0;
  for (const t of tracks) {
    for (let i = 1; i < t.points.length; i++) mm += nmToMm(Math.hypot(t.points[i].xNm - t.points[i - 1].xNm, t.points[i].yNm - t.points[i - 1].yNm));
  }
  const auto = net && !net.aliases;
  return (
    <div data-testid="net-card" className="pb-3 border-b border-[var(--border-subtle)] space-y-2 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-[var(--text-primary)]">{tr ? 'Ağ' : 'Net'}</span>
        {auto && <span className="text-[10.5px] text-[var(--text-muted)]">{tr ? 'otomatik ad' : 'automatic name'}</span>}
      </div>
      <NetNameEditor tr={tr} project={project} target={{ name }} name={name} onApply={onRename} testId="net-card-name" className="w-full" />
      {(net?.aliases?.length ?? 0) > 1 && (
        <p className="text-[10.5px] text-[#E6A444]">
          {tr ? 'Bu ağda birden çok ad var' : 'This net carries several names'}: {net!.aliases!.join(', ')}
        </p>
      )}
      <div className="flex justify-between text-[var(--text-muted)]">
        <span>{tr ? 'Bakır' : 'Copper'}</span>
        <span className="font-mono text-[var(--text-secondary)]">
          {mm.toFixed(1)} mm · {vias} via
        </span>
      </div>
      {net && (
        <div className="flex flex-wrap gap-1">
          {net.pins.map((p) => (
            <button
              key={`${p.componentUuid}:${p.pinNumber}`}
              type="button"
              onClick={() => onPickPart(p.componentUuid)}
              title={p.pinName}
              className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] font-mono text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[#20B1C8]/60"
            >
              {p.refdes}.{p.pinNumber}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
