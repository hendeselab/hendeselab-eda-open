import React from 'react';
import type { ComponentDefinition, FootprintDefinition } from '../core/types';

/**
 * Shared IEEE/IEC schematic symbol SVG body renderer.
 * Used both on the live SchematicStudio canvas and inside LibraryStudio / LibraryBuilder previews.
 */
export function renderSchematicSymbolBody(
  def: ComponentDefinition,
  options: {
    stroke: string;
    railLabel?: string;
    gridPx?: number;
  }
): React.ReactNode {
  const { stroke, railLabel } = options;
  const g = options.gridPx ?? 24;

  switch (def.symbol) {
    case 'resistor':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-2 * g} y1={0} x2={-1.15 * g} y2={0} />
          <polyline
            points={`${-1.15 * g},0 ${-0.9 * g},-8 ${-0.55 * g},8 ${-0.2 * g},-8 ${0.2 * g},8 ${0.55 * g},-8 ${0.9 * g},8 ${1.15 * g},0`}
          />
          <line x1={1.15 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'potentiometer':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-2 * g} y1={0} x2={-1.15 * g} y2={0} />
          <polyline
            points={`${-1.15 * g},0 ${-0.9 * g},-8 ${-0.55 * g},8 ${-0.2 * g},-8 ${0.2 * g},8 ${0.55 * g},-8 ${0.9 * g},8 ${1.15 * g},0`}
          />
          <line x1={1.15 * g} y1={0} x2={2 * g} y2={0} />
          {/* Wiper arrow from top */}
          <line x1={0} y1={-2 * g} x2={0} y2={-9} />
          <polygon points="0,-7 -4,-14 4,-14" fill={stroke} stroke="none" />
        </g>
      );
    case 'capacitor':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round">
          <line x1={-2 * g} y1={0} x2={-0.3 * g} y2={0} />
          <line x1={-0.3 * g} y1={-14} x2={-0.3 * g} y2={14} strokeWidth="2.5" />
          <line x1={0.3 * g} y1={-14} x2={0.3 * g} y2={14} strokeWidth="2.5" />
          <line x1={0.3 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'cap_pol':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round">
          <line x1={-2 * g} y1={0} x2={-0.3 * g} y2={0} />
          <line x1={-0.3 * g} y1={-14} x2={-0.3 * g} y2={14} strokeWidth="2.6" />
          <path d={`M ${0.42 * g} -14 Q ${0.08 * g} 0 ${0.42 * g} 14`} strokeWidth="2.4" />
          <line x1={0.28 * g} y1={0} x2={2 * g} y2={0} />
          <text x={-0.9 * g} y={-9} fontSize="11" fontWeight="700" fill={stroke} stroke="none">+</text>
        </g>
      );
    case 'inductor':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round">
          <line x1={-2 * g} y1={0} x2={-1.2 * g} y2={0} />
          <path
            d={`M ${-1.2 * g} 0 A 7 7 0 0 1 ${-0.6 * g} 0 A 7 7 0 0 1 0 0 A 7 7 0 0 1 ${0.6 * g} 0 A 7 7 0 0 1 ${1.2 * g} 0`}
          />
          <line x1={1.2 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'ferrite':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round">
          <line x1={-2 * g} y1={0} x2={-1.0 * g} y2={0} />
          <rect x={-1.0 * g} y={-8} width={2.0 * g} height={16} rx="2" fill="rgba(230,164,68,0.16)" />
          <line x1={-0.7 * g} y1={8} x2={0.7 * g} y2={-8} strokeWidth="1.6" />
          <line x1={1.0 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'fuse':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round">
          <line x1={-2 * g} y1={0} x2={-1.0 * g} y2={0} />
          <rect x={-1.0 * g} y={-8} width={2.0 * g} height={16} rx="2" fill="rgba(230,164,68,0.08)" />
          <path d={`M ${-0.95 * g} 0 Q ${-0.48 * g} -8 0 0 T ${0.95 * g} 0`} strokeWidth="1.6" />
          <line x1={1.0 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'header2':
      return (
        <g stroke={stroke} strokeWidth="1.8" fill="none">
          <rect x={-0.7 * g} y={-1.6 * g} width={1.5 * g} height={3.2 * g} rx="3" fill="rgba(230,164,68,0.08)" />
          <circle cx={0.1 * g} cy={-g} r="4" fill={stroke} />
          <circle cx={0.1 * g} cy={g} r="4" fill={stroke} />
          <line x1={0.35 * g} y1={-g} x2={2 * g} y2={-g} />
          <line x1={0.35 * g} y1={g} x2={2 * g} y2={g} />
        </g>
      );
    case 'sma':
      return (
        <g stroke={stroke} strokeWidth="1.8" fill="none">
          <rect x={-0.9 * g} y={-0.9 * g} width={1.8 * g} height={1.8 * g} rx="2" fill="rgba(230,164,68,0.1)" />
          <circle cx={0} cy={0} r="7" />
          <circle cx={0} cy={0} r="2.5" fill={stroke} />
          <line x1={0.3 * g} y1={0} x2={2 * g} y2={0} />
          <line x1={0} y1={0.9 * g} x2={0} y2={2 * g} />
        </g>
      );
    case 'opamp':
      return (
        <g stroke={stroke} strokeWidth="1.8" fill="rgba(230,164,68,0.06)" strokeLinejoin="round">
          <polygon points={`${-1.2 * g},${-1.6 * g} ${1.3 * g},0 ${-1.2 * g},${1.6 * g}`} />
          <line x1={-2 * g} y1={-g} x2={-1.2 * g} y2={-g} />
          <line x1={-2 * g} y1={g} x2={-1.2 * g} y2={g} />
          <line x1={1.3 * g} y1={0} x2={2 * g} y2={0} />
          <line x1={0} y1={0.85 * g} x2={0} y2={2 * g} />
          <line x1={0} y1={-0.85 * g} x2={0} y2={-2 * g} />
          <text x={-0.95 * g} y={-g + 4} fontSize="11" fill={stroke} stroke="none">+</text>
          <text x={-0.95 * g} y={g + 4} fontSize="12" fill={stroke} stroke="none">−</text>
        </g>
      );
    case 'vac':
    case 'vpulse':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none">
          <circle cx={0} cy={0} r={1.15 * g} fill="rgba(32,177,200,0.08)" />
          {def.symbol === 'vpulse' ? (
            <polyline points="-11,5 -5,5 -5,-5 5,-5 5,5 11,5" strokeWidth="1.7" />
          ) : (
            <path d="M -12 0 Q -6 -10 0 0 T 12 0" strokeWidth="1.8" />
          )}
          <line x1={0} y1={-2 * g} x2={0} y2={-1.15 * g} />
          <line x1={0} y1={1.15 * g} x2={0} y2={2 * g} />
          <text x={8} y={-1.25 * g} fontSize="11" fill={stroke} stroke="none">+</text>
        </g>
      );
    case 'probe':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none">
          <line x1={-g} y1={0} x2={0} y2={0} />
          <polygon points="0,-10 22,-10 30,0 22,10 0,10" fill="rgba(32,177,200,0.16)" />
          <text x={5} y={4} fontSize="9.5" fontFamily="JetBrains Mono, monospace" fill={stroke} stroke="none">V</text>
        </g>
      );
    case 'diode':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-2 * g} y1={0} x2={-0.55 * g} y2={0} />
          <polygon points={`${-0.55 * g},-10 ${0.55 * g},0 ${-0.55 * g},10`} fill="rgba(230,164,68,0.12)" />
          <path d={`M ${0.55 * g - 4} -11 L ${0.55 * g} -11 L ${0.55 * g} 11 L ${0.55 * g + 4} 11`} />
          <line x1={0.55 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'zener':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-2 * g} y1={0} x2={-0.55 * g} y2={0} />
          <polygon points={`${-0.55 * g},-10 ${0.55 * g},0 ${-0.55 * g},10`} fill="rgba(230,164,68,0.12)" />
          <path d={`M ${0.55 * g - 5} -12 L ${0.55 * g} -9 L ${0.55 * g} 9 L ${0.55 * g + 5} 12`} />
          <line x1={0.55 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'tvs':
      return (
        <g stroke={stroke} strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-2 * g} y1={0} x2={-0.85 * g} y2={0} />
          <polygon points={`${-0.85 * g},-9 0,0 ${-0.85 * g},9`} fill="rgba(230,164,68,0.12)" />
          <polygon points={`${0.85 * g},-9 0,0 ${0.85 * g},9`} fill="rgba(230,164,68,0.12)" />
          <path d="M -4 -11 L 0 -8 L 0 8 L 4 11" />
          <line x1={0.85 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'led':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-2 * g} y1={0} x2={-0.55 * g} y2={0} />
          <polygon points={`${-0.55 * g},-10 ${0.55 * g},0 ${-0.55 * g},10`} fill="rgba(16,185,129,0.22)" />
          <line x1={0.55 * g} y1={-10} x2={0.55 * g} y2={10} />
          <line x1={0.55 * g} y1={0} x2={2 * g} y2={0} />
          <path d="M -2 -13 L 6 -21 M 2 -21 L 6 -21 L 6 -17" strokeWidth="1.4" stroke="#10B981" />
          <path d="M 5 -10 L 13 -18 M 9 -18 L 13 -18 L 13 -14" strokeWidth="1.4" stroke="#10B981" />
        </g>
      );
    case 'nmos':
    case 'pmos': {
      const isP = def.symbol === 'pmos';
      return (
        <g stroke={stroke} strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx={4} cy={0} r={1.15 * g} strokeOpacity="0.45" strokeWidth="1.2" fill="rgba(230,164,68,0.06)" />
          <line x1={-2 * g} y1={0} x2={-0.45 * g} y2={0} />
          <line x1={-0.45 * g} y1={-14} x2={-0.45 * g} y2={14} strokeWidth="2.2" />
          <line x1={-0.1 * g} y1={-14} x2={-0.1 * g} y2={-6} strokeWidth="2.2" />
          <line x1={-0.1 * g} y1={-3} x2={-0.1 * g} y2={3} strokeWidth="2.2" />
          <line x1={-0.1 * g} y1={6} x2={-0.1 * g} y2={14} strokeWidth="2.2" />
          <line x1={-0.1 * g} y1={-10} x2={g} y2={-10} />
          <line x1={g} y1={-10} x2={g} y2={-2 * g} />
          <line x1={-0.1 * g} y1={0} x2={g} y2={0} />
          {isP ? (
            <polygon points={`${0.6 * g},0 ${0.15 * g},-3.5 ${0.15 * g},3.5`} fill={stroke} stroke="none" />
          ) : (
            <polygon points={`${0.1 * g},0 ${0.55 * g},-3.5 ${0.55 * g},3.5`} fill={stroke} stroke="none" />
          )}
          <line x1={-0.1 * g} y1={10} x2={g} y2={10} />
          <line x1={g} y1={0} x2={g} y2={2 * g} />
        </g>
      );
    }
    case 'bjt_npn':
    case 'bjt_pnp': {
      const isPnp = def.symbol === 'bjt_pnp';
      return (
        <g stroke={stroke} strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx={4} cy={0} r={1.15 * g} strokeOpacity="0.45" strokeWidth="1.2" fill="rgba(230,164,68,0.06)" />
          <line x1={-2 * g} y1={0} x2={-0.3 * g} y2={0} />
          <line x1={-0.3 * g} y1={-14} x2={-0.3 * g} y2={14} strokeWidth="2.4" />
          <line x1={-0.3 * g} y1={-6} x2={g} y2={-16} />
          <line x1={g} y1={-16} x2={g} y2={-2 * g} />
          <line x1={-0.3 * g} y1={6} x2={g} y2={16} />
          <line x1={g} y1={16} x2={g} y2={2 * g} />
          {isPnp ? (
            <polygon points={`${-0.1 * g},-8 ${0.45 * g},-14 ${0.65 * g},-8`} fill={stroke} stroke="none" />
          ) : (
            <polygon points={`${0.9 * g},15 ${0.25 * g},14 ${0.55 * g},9`} fill={stroke} stroke="none" />
          )}
        </g>
      );
    }
    case 'ldo':
      return (
        <g stroke={stroke} strokeWidth="1.8" fill="none" strokeLinejoin="round">
          <rect x={-2 * g} y={-1.6 * g} width={4 * g} height={3.0 * g} rx="3" fill="rgba(230,164,68,0.08)" />
          <line x1={-3 * g} y1={-g} x2={-2 * g} y2={-g} />
          <line x1={2 * g} y1={-g} x2={3 * g} y2={-g} />
          <line x1={0} y1={1.4 * g} x2={0} y2={2 * g} />
          <text x={-1.8 * g} y={-g + 3.5} fontSize="8.5" fontFamily="JetBrains Mono, monospace" fill={stroke} stroke="none">IN</text>
          <text x={0.75 * g} y={-g + 3.5} fontSize="8.5" fontFamily="JetBrains Mono, monospace" fill={stroke} stroke="none">OUT</text>
          <text x={-10} y={1.15 * g} fontSize="8.5" fontFamily="JetBrains Mono, monospace" fill={stroke} stroke="none">GND</text>
          <text x={0} y={4} textAnchor="middle" fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace" fill={stroke} stroke="none">REG</text>
        </g>
      );
    case 'crystal':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round">
          <line x1={-2 * g} y1={0} x2={-0.65 * g} y2={0} />
          <line x1={-0.65 * g} y1={-12} x2={-0.65 * g} y2={12} />
          <rect x={-0.35 * g} y={-14} width={0.7 * g} height={28} fill="rgba(230,164,68,0.1)" />
          <line x1={0.65 * g} y1={-12} x2={0.65 * g} y2={12} />
          <line x1={0.65 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'switch':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round">
          <line x1={-2 * g} y1={0} x2={-0.75 * g} y2={0} />
          <circle cx={-0.65 * g} cy={0} r="3" fill="var(--bg-canvas)" />
          <line x1={-0.55 * g} y1={-2} x2={0.65 * g} y2={-11} />
          <line x1={0} y1={-6} x2={0} y2={-17} strokeWidth="1.5" />
          <line x1={-8} y1={-17} x2={8} y2={-17} strokeWidth="2.2" />
          <circle cx={0.65 * g} cy={0} r="3" fill="var(--bg-canvas)" />
          <line x1={0.75 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'buzzer':
      return (
        <g stroke={stroke} strokeWidth="1.9" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={-2 * g} y1={0} x2={-0.85 * g} y2={0} />
          <circle cx={0} cy={0} r={0.85 * g} fill="rgba(230,164,68,0.08)" />
          <path d="M -6 -6 L 4 -10 L 4 10 L -6 6 Z" fill="rgba(230,164,68,0.16)" />
          <line x1={0.85 * g} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'relay':
      return (
        <g stroke={stroke} strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x={-2.1 * g} y={-1.6 * g} width={4.2 * g} height={3.2 * g} rx="3" fill="rgba(230,164,68,0.06)" />
          {/* Coil on left */}
          <rect x={-1.6 * g} y={-0.85 * g} width={0.9 * g} height={1.7 * g} />
          <line x1={-1.6 * g} y1={0.6 * g} x2={-0.7 * g} y2={-0.6 * g} strokeWidth="1.3" />
          <line x1={-3 * g} y1={-g} x2={-1.15 * g} y2={-g} />
          <line x1={-1.15 * g} y1={-g} x2={-1.15 * g} y2={-0.85 * g} />
          <line x1={-3 * g} y1={g} x2={-1.15 * g} y2={g} />
          <line x1={-1.15 * g} y1={g} x2={-1.15 * g} y2={0.85 * g} />
          {/* SPDT contacts on right */}
          <line x1={3 * g} y1={0} x2={1.4 * g} y2={0} />
          <line x1={1.4 * g} y1={0} x2={0.3 * g} y2={-0.8 * g} />
          <line x1={3 * g} y1={-g} x2={0.6 * g} y2={-g} />
          <line x1={3 * g} y1={g} x2={0.6 * g} y2={g} />
        </g>
      );
    case 'mounting_hole':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none">
          <circle cx={0} cy={0} r={14} strokeDasharray="3 2" />
          <circle cx={0} cy={0} r={8} fill="rgba(230,164,68,0.14)" />
          <line x1={14} y1={0} x2={2 * g} y2={0} />
        </g>
      );
    case 'vcc': {
      const text = railLabel || def.defaultValue || '+3V3';
      return (
        <g stroke="#F43F5E" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={0} y1={g} x2={0} y2={-4} />
          <polyline points="-9,4 0,-8 9,4" />
          <text
            x={0}
            y={-13}
            textAnchor="middle"
            fontSize="10"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
            fill="#F43F5E"
            stroke="none"
          >
            {text}
          </text>
        </g>
      );
    }
    case 'gnd':
      return (
        <g stroke={stroke} strokeWidth="2" fill="none" strokeLinecap="round">
          <line x1={0} y1={-g} x2={0} y2={0} />
          <line x1={-14} y1={0} x2={14} y2={0} />
          <line x1={-9} y1={5} x2={9} y2={5} />
          <line x1={-4} y1={10} x2={4} y2={10} />
        </g>
      );
    case 'ic8':
    case 'buck':
    case 'usb_c':
    case 'connector_multi':
    case 'ic_generic':
    default: {
      // Dynamic parametric IC / Multi-Pin Connector symbol renderer derived directly from def.pins!
      const pins = def.pins.length > 0 ? def.pins : [{ number: '1', name: 'P1', type: 'passive' as const, dx: -2, dy: 0 }];
      const xs = pins.map((p) => p.dx * g);
      const ys = pins.map((p) => p.dy * g);
      const minPinX = Math.min(...xs, -2 * g);
      const maxPinX = Math.max(...xs, 2 * g);
      const minPinY = Math.min(...ys, -1 * g);
      const maxPinY = Math.max(...ys, 1 * g);

      const hasLeft = pins.some((p) => p.dx < 0);
      const hasRight = pins.some((p) => p.dx > 0);
      const hasTop = pins.some((p) => p.dy < 0 && Math.abs(p.dx) < Math.max(Math.abs(minPinX / g), Math.abs(maxPinX / g)));
      const hasBottom = pins.some((p) => p.dy > 0 && Math.abs(p.dx) < Math.max(Math.abs(minPinX / g), Math.abs(maxPinX / g)));

      const bodyLeft = hasLeft ? minPinX + g * 0.85 : -1.2 * g;
      const bodyRight = hasRight ? maxPinX - g * 0.85 : 1.2 * g;
      const bodyTop = hasTop ? minPinY + g * 0.7 : minPinY - g * 0.6;
      const bodyBottom = hasBottom ? maxPinY - g * 0.7 : maxPinY + g * 0.6;
      const bw = Math.max(g * 2.2, bodyRight - bodyLeft);
      const bh = Math.max(g * 1.8, bodyBottom - bodyTop);
      const bx = (bodyLeft + bodyRight) / 2 - bw / 2;
      const by = (bodyTop + bodyBottom) / 2 - bh / 2;

      return (
        <g stroke={stroke} strokeWidth="1.7" fill="none" strokeLinejoin="round">
          <rect
            x={bx}
            y={by}
            width={bw}
            height={bh}
            rx="3"
            fill={def.symbol === 'usb_c' ? 'rgba(32,177,200,0.08)' : 'rgba(230,164,68,0.07)'}
          />
          {/* Orientation notch at top center for ICs */}
          {(def.symbol === 'ic8' || def.symbol === 'ic_generic' || def.symbol === 'buck') && (
            <path d={`M ${bx + bw / 2 - 6} ${by} A 6 6 0 0 0 ${bx + bw / 2 + 6} ${by}`} strokeWidth="1.3" />
          )}
          {pins.map((p) => {
            const px = p.dx * g;
            const py = p.dy * g;
            let ix = px;
            let iy = py;
            let textAnchor: 'start' | 'end' | 'middle' = 'start';
            let tx = ix;
            let ty = iy + 3;

            if (px <= bx) {
              ix = bx;
              textAnchor = 'start';
              tx = bx + 5;
            } else if (px >= bx + bw) {
              ix = bx + bw;
              textAnchor = 'end';
              tx = bx + bw - 5;
            } else if (py <= by) {
              iy = by;
              textAnchor = 'middle';
              ty = by + 11;
            } else {
              iy = by + bh;
              textAnchor = 'middle';
              ty = by + bh - 5;
            }

            return (
              <g key={`${p.number}-${p.dx}-${p.dy}`}>
                <line x1={px} y1={py} x2={ix} y2={iy} />
                <text
                  x={tx}
                  y={ty}
                  textAnchor={textAnchor}
                  fontSize="7.5"
                  fontFamily="JetBrains Mono, monospace"
                  fill={stroke}
                  stroke="none"
                >
                  {p.name.slice(0, 8)}
                </text>
                {Math.abs(px - ix) > 8 && (
                  <text
                    x={(px + ix) / 2 + (px < ix ? 2 : -2)}
                    y={py - 3}
                    textAnchor="middle"
                    fontSize="6.5"
                    fontFamily="JetBrains Mono, monospace"
                    fill="var(--text-muted)"
                    stroke="none"
                  >
                    {p.number}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      );
    }
  }
}

export const SymbolPreviewSvg: React.FC<{
  def: ComponentDefinition;
  className?: string;
}> = ({ def, className = 'w-full h-36' }) => {
  const g = 24;
  const xs = def.pins.map((p) => p.dx * g);
  const ys = def.pins.map((p) => p.dy * g);
  const minX = Math.min(...xs, -48) - 24;
  const maxX = Math.max(...xs, 48) + 24;
  const minY = Math.min(...ys, -32) - 24;
  const maxY = Math.max(...ys, 32) + 24;
  const vbW = Math.max(120, maxX - minX);
  const vbH = Math.max(96, maxY - minY);
  const isSim = def.defaultRole === 'simulation-only';
  const stroke = isSim ? '#20B1C8' : '#E6A444';

  return (
    <svg
      viewBox={`${minX} ${minY} ${vbW} ${vbH}`}
      className={className}
      role="img"
      aria-label={`${def.name} schematic symbol preview`}
    >
      {/* Subtle schematic dot grid */}
      <defs>
        <pattern id={`sym-grid-${def.id}`} width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="12" cy="12" r="0.8" fill="rgba(148,163,184,0.18)" />
        </pattern>
      </defs>
      <rect x={minX} y={minY} width={vbW} height={vbH} fill={`url(#sym-grid-${def.id})`} />
      {renderSchematicSymbolBody(def, { stroke, railLabel: def.defaultValue, gridPx: g })}
      {def.pins.map((p) => (
        <circle
          key={`dot-${p.number}-${p.dx}-${p.dy}`}
          cx={p.dx * g}
          cy={p.dy * g}
          r="2.8"
          fill="#0B121F"
          stroke={stroke}
          strokeWidth="1.5"
        />
      ))}
    </svg>
  );
};

export const FootprintPreviewSvg: React.FC<{
  fp: FootprintDefinition;
  className?: string;
}> = ({ fp, className = 'w-full h-36' }) => {
  let minX = -fp.courtyardW / 2;
  let maxX = fp.courtyardW / 2;
  let minY = -fp.courtyardH / 2;
  let maxY = fp.courtyardH / 2;
  for (const p of fp.pads) {
    minX = Math.min(minX, p.xMm - p.widthMm / 2);
    maxX = Math.max(maxX, p.xMm + p.widthMm / 2);
    minY = Math.min(minY, p.yMm - p.heightMm / 2);
    maxY = Math.max(maxY, p.yMm + p.heightMm / 2);
  }
  const padMargin = Math.max(1.2, Math.max(maxX - minX, maxY - minY) * 0.22);
  const vx = minX - padMargin;
  const vy = minY - padMargin;
  const vw = maxX - minX + padMargin * 2;
  const vh = maxY - minY + padMargin * 2;
  const strokeUnit = Math.max(0.06, Math.max(vw, vh) * 0.012);

  return (
    <svg
      viewBox={`${vx} ${vy} ${vw} ${vh}`}
      className={className}
      role="img"
      aria-label={`${fp.id} PCB footprint preview`}
    >
      {/* Crosshair origin */}
      <line x1={vx} y1={0} x2={vx + vw} y2={0} stroke="rgba(148,163,184,0.12)" strokeWidth={strokeUnit * 0.7} />
      <line x1={0} y1={vy} x2={0} y2={vy + vh} stroke="rgba(148,163,184,0.12)" strokeWidth={strokeUnit * 0.7} />

      {/* Courtyard dashed outline */}
      <rect
        x={-fp.courtyardW / 2}
        y={-fp.courtyardH / 2}
        width={fp.courtyardW}
        height={fp.courtyardH}
        fill="rgba(32,177,200,0.04)"
        stroke="#64748B"
        strokeWidth={strokeUnit}
        strokeDasharray={`${strokeUnit * 3} ${strokeUnit * 2}`}
      />

      {/* Silkscreen body approximation */}
      <rect
        x={-fp.courtyardW * 0.36}
        y={-fp.courtyardH * 0.36}
        width={fp.courtyardW * 0.72}
        height={fp.courtyardH * 0.72}
        fill="none"
        stroke="rgba(241,245,249,0.55)"
        strokeWidth={strokeUnit * 1.1}
      />

      {/* Copper Pads + Drills */}
      {fp.pads.map((p, idx) => {
        const isTht = p.layer === 'All' || p.drillMm > 0;
        const fill = isTht ? '#20B1C8' : '#E6A444';
        const rx = p.shape === 'round' ? Math.min(p.widthMm, p.heightMm) / 2 : p.shape === 'oval' ? Math.min(p.widthMm, p.heightMm) / 2 : Math.min(0.18, Math.min(p.widthMm, p.heightMm) * 0.15);
        return (
          <g key={`${p.pinNumber}-${idx}`}>
            <rect
              x={p.xMm - p.widthMm / 2}
              y={p.yMm - p.heightMm / 2}
              width={p.widthMm}
              height={p.heightMm}
              rx={rx}
              fill={fill}
              fillOpacity={0.88}
              stroke={p.pinNumber === '1' ? '#F8FAFC' : 'none'}
              strokeWidth={p.pinNumber === '1' ? strokeUnit * 0.9 : 0}
            />
            {p.drillMm > 0 && (
              <circle cx={p.xMm} cy={p.yMm} r={p.drillMm / 2} fill="#0B121F" />
            )}
          </g>
        );
      })}
    </svg>
  );
};
