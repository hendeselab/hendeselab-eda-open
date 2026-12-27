import React from 'react';

/** App mark: a copper trace that draws a "D" between two pads, with a via in the middle */
export const AppLogo: React.FC<{ size?: number; className?: string }> = ({ size = 24, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
    <rect x="2" y="2" width="36" height="36" rx="9" fill="#121B2C" stroke="#20B1C8" strokeWidth="1.6" />
    <path d="M12.5 11 V29 M12.5 11 H20 L28 17 V23 L20 29 H12.5" stroke="#E6A444" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="12.5" cy="11" r="3.2" fill="#20B1C8" />
    <circle cx="12.5" cy="29" r="3.2" fill="#20B1C8" />
    <circle cx="20" cy="20" r="2.6" fill="#121B2C" stroke="#F4F7FA" strokeWidth="1.6" />
  </svg>
);
