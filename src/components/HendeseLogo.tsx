import React from 'react';

interface HendeseLogoProps {
  size?: number;
  className?: string;
}

/**
 * HendeseLab EDA accepted mark (HLEDA-DOC-001 Section 02):
 * Hexagonal PCB frame, central microchip, copper gold traces (#E6A444),
 * and circuit cyan pads/vias (#20B1C8).
 */
export const HendeseLogo: React.FC<HendeseLogoProps> = ({
  size = 24,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Hexagon PCB Outline */}
    <polygon
      points="20,2.5 35.2,11.25 35.2,28.75 20,37.5 4.8,28.75 4.8,11.25"
      fill="#121B2C"
      stroke="#E6A444"
      strokeWidth="2"
    />
    {/* Copper Gold Traces radiating from microchip */}
    <path
      d="M15 16 H9.5 L7.5 14 M25 16 H30.5 L32.5 14 M15 24 H9.5 L7.5 26 M25 24 H30.5 L32.5 26 M20 14 V8.5 M20 26 V31.5"
      stroke="#E6A444"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Central Microchip Body */}
    <rect
      x="14.5"
      y="14.5"
      width="11"
      height="11"
      rx="1.8"
      fill="#1A2942"
      stroke="#F4F7FA"
      strokeWidth="1.4"
    />
    <rect x="17.5" y="17.5" width="5" height="5" rx="0.8" fill="#E6A444" />
    {/* Circuit Cyan Pads / Vias */}
    <circle cx="20" cy="7.5" r="2" fill="#20B1C8" />
    <circle cx="20" cy="32.5" r="2" fill="#20B1C8" />
    <circle cx="7.5" cy="14" r="1.8" fill="#20B1C8" />
    <circle cx="32.5" cy="14" r="1.8" fill="#20B1C8" />
    <circle cx="7.5" cy="26" r="1.8" fill="#20B1C8" />
    <circle cx="32.5" cy="26" r="1.8" fill="#20B1C8" />
  </svg>
);
