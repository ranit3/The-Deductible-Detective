const { spawn } = require('child_process');
const path = require('path');
const electronPath = require('electron');

// Clear ELECTRON_RUN_AS_NODE in case we're launched from an Electron-based IDE terminal
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const appDir = path.resolve(__dirname, '..');
const args = [appDir, ...process.argv.slice(2)];

const child = spawn(electronPath, args, {
  stdio: 'inherit',
  env,
  windowsHide: false
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});
