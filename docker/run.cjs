'use strict';

// Keep the existing npm commands and forward shutdown to their entire Linux
// process group (npm, its shell, and Node/Next). Docker init reaps descendants.
const { spawn } = require('node:child_process');

const commands = {
  backend: ['--prefix', 'server', 'run', 'start:data'],
  frontend: ['--prefix', 'client', 'run', 'dev', '--', '--hostname', '0.0.0.0', '--port', '3001'],
};
const args = commands[process.argv[2]];
if (!args || process.platform !== 'linux') {
  console.error('Use this Docker launcher only inside the Linux development image.');
  process.exit(1);
}

let stopping = false;
let restarting = false;
let child;
function signalGroup(pid, signal) {
  if (!pid) return;
  try { process.kill(-pid, signal); }
  catch (error) { if (error.code !== 'ESRCH') process.exitCode = 1; }
}
function stop(signal) {
  if (stopping) return;
  stopping = true;
  signalGroup(child?.pid, signal);
}
async function waitForGroupExit(pid) {
  const until = Date.now() + 25_000;
  while (Date.now() < until) {
    try { process.kill(-pid, 0); }
    catch (error) { if (error.code === 'ESRCH') return true; throw error; }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return false;
}
function launch() {
  const current = spawn('npm', args, { stdio: 'inherit', detached: true });
  child = current;
  current.once('error', () => {
    console.error('The Docker application command could not start.');
    process.exitCode = 1;
  });
  current.once('exit', async (code) => {
    if (restarting && !stopping && current.pid) {
      try {
        if (await waitForGroupExit(current.pid)) {
          restarting = false;
          if (!stopping) launch();
          return;
        }
      } catch { /* A failed reload exits the launcher with a nonzero status. */ }
      console.error('The previous backend process group did not exit cleanly.');
      process.exitCode = 1;
      return;
    }
    process.exitCode = stopping && (code === null || code === 130 || code === 143) ? 0 : (code ?? 1);
  });
}
process.once('SIGTERM', () => stop('SIGTERM'));
process.once('SIGINT', () => stop('SIGINT'));
// Reload DATA within its shared network namespace so Next and LiveKit keep their listeners.
if (process.argv[2] === 'backend') process.on('SIGHUP', () => {
  if (stopping || restarting || !child?.pid) return;
  restarting = true;
  signalGroup(child.pid, 'SIGTERM');
});
launch();
