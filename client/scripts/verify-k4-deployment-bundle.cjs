/** Build the deployment Next artifact with synthetic canaries and inspect every generated file. */
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dist = `.next-e2ee-k4-${randomUUID().slice(0, 8)}`;
const canaries = Object.freeze({
  GEMINI_API_KEY: 'SYNTHETIC_GEMINI_KEY_K4_6f08c1b2d3e4',
  AI_CONSENT_SECRET: 'SYNTHETIC_CONSENT_SECRET_K4_9a87b65c43d2', // gitleaks:allow
  NEXT_PUBLIC_GEMINI_API_KEY: 'SYNTHETIC_PUBLIC_KEY_TRAP_K4_5e31d8c0',
  AI_SYNTHETIC_PROMPT: 'SYNTHETIC_PRIVATE_PROMPT_K4_7f1c9d2a',
  AI_SYNTHETIC_RESPONSE: 'SYNTHETIC_PRIVATE_RESPONSE_K4_4b6a8e0d',
  AI_SYNTHETIC_AUTH: 'SYNTHETIC_AUTH_SECRET_K4_2c5d7e9f',
});
const env = {
  PATH: process.env.PATH || '', SystemRoot: process.env.SystemRoot || '',
  WINDIR: process.env.WINDIR || '', TEMP: process.env.TEMP || '', TMP: process.env.TMP || '',
  APPDATA: process.env.APPDATA || '', LOCALAPPDATA: process.env.LOCALAPPDATA || '',
  USERPROFILE: process.env.USERPROFILE || '',
  NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', CLIENT_TEST_DIST_DIR: dist,
  AUTH_BACKEND_URL: 'https://data.invalid',
  NEXT_PUBLIC_AUTH_MODE: 'api', NEXT_PUBLIC_AUTH_API_READY: 'true',
  NEXT_PUBLIC_AUTH_API_BASE_PATH: '/api/auth', NEXT_PUBLIC_SECURE_CONTEXT_REQUIRED: 'true',
  NEXT_PUBLIC_REALTIME_CONTRACT_READY: 'false', NEXT_PUBLIC_ATTACHMENT_API_READY: 'false',
  NEXT_PUBLIC_LIVEKIT_ENABLED: 'false', NEXT_PUBLIC_AI_REMOTE_READY: 'false',
  ...canaries,
};
const build = spawnSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build'], {
  cwd: root, env, windowsHide: true, stdio: 'inherit', timeout: 600_000,
});
if (build.error || build.status !== 0) {
  process.stderr.write(`K4 bundle build failed: ${build.error?.code || build.status}\n`);
  process.exit(1);
}

const generated = path.join(root, dist);
const files = [];
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(filename);
    else if (entry.isFile()) files.push(filename);
  }
}
walk(generated);
const staticFiles = files.filter(file => file.startsWith(path.join(generated, 'static') + path.sep));
const maps = files.filter(file => file.endsWith('.map'));
const markers = [
  ...Object.values(canaries), 'GEMINI_API_KEY', 'AI_CONSENT_SECRET',
  'NEXT_PUBLIC_GEMINI_API_KEY', 'x-goog-api-key', 'generativelanguage.googleapis.com',
];
const leaks = [];
for (const file of files) {
  const bytes = fs.readFileSync(file);
  for (const marker of markers) if (bytes.includes(Buffer.from(marker))) leaks.push({ file: path.relative(generated, file), marker });
}
const routeManifest = path.join(generated, 'routes-manifest.json');
const routes = JSON.parse(fs.readFileSync(routeManifest, 'utf8')).rewrites;
const routeList = Array.isArray(routes) ? routes : [...(routes.beforeFiles || []), ...(routes.afterFiles || []), ...(routes.fallback || [])];
const aiRoutes = routeList.filter(route => route.source.startsWith('/api/ai/'));
const expected = ['/api/ai/consent', '/api/ai/requests'];
const routesValid = aiRoutes.length === 2 && expected.every(source => aiRoutes.some(route => route.source === source && route.destination === `https://data.invalid${source}`));
process.stdout.write(`K4 bundle audit: ${files.length} generated files, ${staticFiles.length} static files, ${maps.length} maps; ${leaks.length} sensitive-marker matches; AI routes ${routesValid ? 'valid' : 'invalid'}; artifact ${dist}\n`);
if (leaks.length) process.stdout.write(`${leaks.map(item => `${item.file}: ${item.marker}`).join('\n')}\n`);
if (leaks.length || !routesValid) process.exitCode = 1;
