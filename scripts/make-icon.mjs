/**
 * Draws build/icon.ico from the logo component, so the logo has one source and no picture is kept
 * in the repository. Run with tsx (it imports a .tsx file).
 */
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Resvg } from '@resvg/resvg-js';
import { HendeseLogo } from '../src/components/HendeseLogo.tsx';

const SIZES = [16, 24, 32, 48, 64, 128, 256];
const svg = renderToStaticMarkup(React.createElement(HendeseLogo, { size: 256 }));
const pngs = SIZES.map((size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());

// ICO: 6 byte header, 16 bytes per picture, then the PNG files
const head = Buffer.alloc(6 + 16 * SIZES.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(SIZES.length, 4);
let offset = head.length;
SIZES.forEach((size, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(size % 256, at); // 0 means 256
  head.writeUInt8(size % 256, at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(pngs[i].length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += pngs[i].length;
});

fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/icon.ico', Buffer.concat([head, ...pngs]));
console.log(`build/icon.ico: ${offset} bytes`);
