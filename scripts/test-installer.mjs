/**
 * Installs the finished .exe the way a user does, on a Windows machine without Node.js in reach and
 * without internet for the app, then starts, checks, updates and removes it.
 * It removes the installed app at the end, so it only runs on a build machine (CI=true).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

if (process.platform !== 'win32' || !process.env.CI) {
  console.error('This test is for the Windows build machine: it installs the app and removes it again.');
  process.exit(1);
}

const NAME = 'HendeseLab EDA';
const PORT = 9333;
const CYCLES = Number(process.env.INSTALL_CYCLES) || 4;
const windir = process.env.SystemRoot;

// Only what Windows itself brings: Node.js, npm and Git of the build machine are not on this path
const env = { PATH: [path.join(windir, 'System32'), windir].join(';') };
for (const key of ['SystemRoot', 'windir', 'SystemDrive', 'ComSpec', 'TEMP', 'TMP', 'USERPROFILE', 'USERNAME', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH', 'ProgramData', 'ProgramFiles', 'PUBLIC', 'COMPUTERNAME', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE']) {
  if (process.env[key]) env[key] = process.env[key];
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(what, seconds, check) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(500)) {
    const value = await check();
    if (value) return value;
  }
  throw new Error(`Timed out: ${what}`);
}
const done = [];
function ok(condition, text) {
  if (!condition) throw new Error(`Failed: ${text}`);
  done.push(text);
  console.log(`ok - ${text}`);
}
const powershell = (command) => {
  const r = spawnSync(path.join(windir, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-Command', command], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr || `PowerShell: ${command}`);
  return r.stdout.trim();
};
const running = () => powershell(`@(Get-Process -Name '${NAME}' -ErrorAction SilentlyContinue).Count`) !== '0';

// The file alone, in an empty folder
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'only-the-exe-'));
const setup = path.join(folder, 'HendeseLab-EDA-Setup.exe');
fs.copyFileSync('installation/HendeseLab-EDA-Setup.exe', setup);

const programs = path.join(env.LOCALAPPDATA, 'Programs');
const findApp = () =>
  fs.existsSync(programs)
    ? fs.readdirSync(programs).map((d) => path.join(programs, d, `${NAME}.exe`)).find((f) => fs.existsSync(f))
    : undefined;
const uninstallEntries = () =>
  Number(powershell(`@(Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like '${NAME}*' }).Count`));
function install() {
  const started = Date.now();
  const r = spawnSync(setup, ['/S'], { env, cwd: folder, timeout: 300_000 });
  if (r.error) throw r.error;
  return { status: r.status, seconds: Math.round((Date.now() - started) / 1000) };
}

async function uninstall(app) {
  spawnSync(path.join(path.dirname(app), `Uninstall ${NAME}.exe`), ['/S'], { env });
  await until('program folder to go', 90, () => !fs.existsSync(app));
  await until('entry in Windows settings to go', 30, () => uninstallEntries() === 0);
}

/** Talks to the page of the running app over the DevTools protocol */
async function inspect(app) {
  const child = spawn(app, [`--remote-debugging-port=${PORT}`, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'], { env, cwd: windir, stdio: 'ignore' });
  const target = await until('window of the app', 90, async () => {
    try {
      return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page');
    } catch {
      return null;
    }
  });
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error('No connection to the page'));
  });
  const waiting = new Map();
  const problems = [];
  let id = 0;
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) waiting.get(m.id)?.(m);
    else if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Network.loadingFailed') problems.push(`not loaded: ${m.params.errorText}`);
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      waiting.set(++id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Page.enable');
  await send('Page.reload'); // so that every file is loaded while we listen
  await sleep(1000);
  await until('interface of the app', 60, () => evaluate(`document.querySelectorAll('[data-testid]').length > 20`).catch(() => false));
  return { child, evaluate, problems, close: () => socket.close() };
}

async function closeApp() {
  spawnSync(path.join(windir, 'System32/taskkill.exe'), ['/IM', `${NAME}.exe`]);
  await until('app to close', 30, () => !running());
}

const project = { name: 'Kurulum Denemesi', uuid: 'installer-test', json: '{"uuid":"installer-test"}' };
let saved;
try {
  ok(spawnSync(path.join(windir, 'System32/where.exe'), ['node'], { env }).status !== 0, 'Node.js is out of reach for the installer and the app');

  const first = install();
  ok(first.status === 0, `installed from the single file in ${first.seconds} s (exit code ${first.status})`);
  const app = findApp();
  ok(app, `program folder: ${app && path.dirname(app)}`);
  ok(powershell(`(Get-Item '${app}').VersionInfo.ProductName`) === NAME, 'program file carries the name of the app');
  ok(fs.existsSync(path.join(powershell(`[Environment]::GetFolderPath('Desktop')`), `${NAME}.lnk`)), 'desktop shortcut');
  ok(fs.existsSync(path.join(env.APPDATA, 'Microsoft/Windows/Start Menu/Programs', `${NAME}.lnk`)), 'Start menu shortcut');

  let page = await inspect(app);
  ok((await page.evaluate('document.title')).includes(NAME), 'app opens without internet');
  const fonts = await page.evaluate(`Promise.all(['600 14px "Plus Jakarta Sans"', '500 12px "JetBrains Mono"'].map((f) => document.fonts.load(f, 'Ağ Ω'))).then((l) => l.map((x) => x.length))`);
  ok(fonts.every((n) => n > 0), 'fonts come from the installed files');
  saved = (await page.evaluate(`hendeseDesktop.projects.save(${JSON.stringify(project)})`)).ref;
  ok(fs.readFileSync(saved, 'utf8') === project.json, `project saved to ${path.dirname(saved)}`);
  ok(page.problems.length === 0, `no errors and no missing files${page.problems.length ? `: ${page.problems.join(' | ')}` : ''}`);
  page.close();
  await closeApp();

  ok(install().status === 0 && findApp() === app && uninstallEntries() === 1, 'installing again updates the same copy');
  page = await inspect(app);
  ok((await page.evaluate('hendeseDesktop.projects.list()')).some((p) => p.ref === saved), 'the saved project is still listed');
  page.close();
  const over = install();
  ok(over.status === 0 && !running(), `installing while the app is open closes it first (${over.seconds} s)`);

  await uninstall(app);
  ok(fs.existsSync(saved), 'removing the app keeps the projects');

  // A first install has failed by chance before, so one good run says little
  const codes = [];
  const seconds = [];
  for (let i = 0; i < CYCLES; i++) {
    const run = install();
    codes.push(run.status);
    seconds.push(run.seconds);
    if (findApp()) await uninstall(app);
  }
  ok(codes.every((c) => c === 0), `${CYCLES} more first installs in a row (exit codes ${codes.join(' ')}; ${seconds.join(' ')} s)`);

  console.log(`::notice title=Installer test::${done.length} checks passed: ${done.join('; ')}`);
} catch (e) {
  console.log(`::error title=Installer test::${String(e.stack || e).replace(/\r?\n/g, '%0A')}%0Apassed: ${done.join('; ')}`);
  process.exitCode = 1;
} finally {
  if (saved) fs.rmSync(saved, { force: true });
  spawnSync(path.join(windir, 'System32/taskkill.exe'), ['/F', '/IM', `${NAME}.exe`]);
  fs.rmSync(folder, { recursive: true, force: true });
}
