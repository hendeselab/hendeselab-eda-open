/**
 * Builds the one file that users need: installation/HendeseLab-EDA-Setup.exe
 * Run with `npm run dist:win`. Node.js is needed to build it, not to install or use the app.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

// Only used for packaging, so they stay out of package.json. electron-builder must be 26.12 or newer:
// installers of older versions crash now and then on a first install under Windows 11 24H2
// (0xC0000005 in System.dll, electron-builder#9769).
const TOOLS = ['electron@33', 'electron-builder@26.18.0', 'resedit@3', '@resvg/resvg-js@2'];
const OUT = 'installation/HendeseLab-EDA-Setup.exe';

function run(command) {
  console.log(`\n> ${command}`);
  const { status } = spawnSync(command, {
    shell: true,
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_BUILD: 'true', CSC_IDENTITY_AUTO_DISCOVERY: 'false', CSC_LINK: '', WIN_CSC_LINK: '' },
  });
  if (status !== 0) process.exit(status || 1);
}

// A packaging step that stops halfway leaves a small file that looks like the installer
fs.rmSync(OUT, { force: true });
process.on('exit', (code) => {
  if (code !== 0) fs.rmSync(OUT, { force: true });
});

run('npm run build');
run(`npm install --no-save --no-audit --no-fund ${TOOLS.join(' ')}`);
run('npx tsx scripts/make-icon.mjs');
run('npx electron-builder --win --config electron-builder.yml --publish never');

const megabytes = fs.statSync(OUT).size / 1e6;
if (megabytes < 50) {
  console.error(`${OUT} is only ${megabytes.toFixed(1)} MB, the app is not in it.`);
  process.exit(1);
}
console.log(`\n${OUT}: ${megabytes.toFixed(0)} MB`);
