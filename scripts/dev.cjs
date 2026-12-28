// Reliable cross-environment dev runner: starts Vite dev server + Electron concurrently
// without relying on cmd.exe or platform-specific shell wrappers.
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

const rootDir = path.join(__dirname, '..');
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const electronPath = require('electron');

const DEV_PORT = 5173;
const DEV_URL = `http://localhost:${DEV_PORT}`;

function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
        } else {
          setTimeout(check, 250);
        }
      });
    };
    check();
  });
}

async function run() {
  console.log('[KairosFlow] Starting Vite dev server...');
  const viteProc = spawn(process.execPath, [viteBin], {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env },
  });

  let electronProc = null;

  const cleanup = (code = 0) => {
    if (electronProc && !electronProc.killed) {
      try {
        electronProc.kill();
      } catch {}
    }
    if (viteProc && !viteProc.killed) {
      try {
        viteProc.kill();
      } catch {}
    }
    process.exit(code);
  };

  process.on('SIGINT', () => cleanup(0));
  process.on('SIGTERM', () => cleanup(0));

  viteProc.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[KairosFlow] Vite exited with code ${code}`);
      cleanup(code);
    }
  });

  try {
    await waitForServer(DEV_URL);
    console.log(`[KairosFlow] Vite ready at ${DEV_URL}. Launching Electron...`);

    electronProc = spawn(electronPath, ['.'], {
      cwd: rootDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_ENV: 'development',
      },
    });

    electronProc.on('exit', (code) => {
      cleanup(code || 0);
    });
  } catch (err) {
    console.error('[KairosFlow] Failed to launch dev mode:', err);
    cleanup(1);
  }
}

run();
