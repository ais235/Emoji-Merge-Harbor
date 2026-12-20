// Запускает скрипт проверки с dev-сервером, который живёт ровно столько,
// сколько сама проверка: закончился скрипт, упал или прерван — сервер уходит с ним.
// Если на порту уже отвечает чей-то сервер (ваш `npm run dev`), используем его и не трогаем.
//
//   node scripts/with-server.mjs scripts/qa-story.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const HOST = '127.0.0.1', PORT = Number(process.env.QA_PORT ?? 5174);
const url = `http://${HOST}:${PORT}/`;
const [script, ...args] = process.argv.slice(2);
if (!script) { console.error('with-server: не указан скрипт'); process.exit(2); }

const alive = async () => {
  try { return (await fetch(url, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; }
};

let server = null;
if (!(await alive())) {
  server = await createServer({ server: { host: HOST, port: PORT, strictPort: true, open: false, hmr: false, watch: null }, logLevel: 'warn' });
  await server.listen();
}

let closing = false;
const finish = async code => {
  if (closing) return;
  closing = true;
  if (server) await server.close().catch(() => {});
  process.exit(code);
};

const child = spawn(process.execPath, [script, ...args], { stdio: 'inherit', env: { ...process.env, GAME_URL: url } });
child.on('exit', code => finish(code ?? 1));
child.on('error', () => finish(1));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => { child.kill(); finish(130); });
