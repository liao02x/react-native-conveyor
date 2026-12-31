import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const readmePath = path.join(rootDir, 'README.md');
const pkgPath = path.join(rootDir, 'package.json');
const appTsxPath = path.join(rootDir, 'example', 'App.tsx');

const SNACK_SDK_VERSION = '58.0.0';
const SNACK_SAVE_URL = 'https://api.expo.dev/v2/snack/save';
const SNACKAGER_BASE_URL = 'https://snackager.eascdn.net/bundle';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForNpmVersion(pkgName, version) {
  const url = `https://registry.npmjs.org/${pkgName}/${version}`;
  for (let attempt = 1; attempt <= 36; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return true;
      }
    } catch {
      // Ignore transient network errors while npm finalizes async publish
    }
    await sleep(5000);
  }
  return false;
}

async function prewarmSnackagerHandle(pkgName, version) {
  const url = `${SNACKAGER_BASE_URL}/${pkgName}@${version}?version_snackager=true&sdkVersion=${SNACK_SDK_VERSION}&platforms=ios,android,web`;
  for (let attempt = 1; attempt <= 15; attempt++) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (json.handle && !json.pending) {
          return json.handle;
        }
      }
    } catch {
      // Retry transient network hiccups while Snackager finishes bundling
    }
    await sleep(4000);
  }
  return undefined;
}

async function verifyLiveSnack(snackId) {
  const res = await fetch(`https://snack.expo.dev/${snackId}`);
  if (!res.ok) {
    throw new Error(
      `[sync-snack] Verification GET https://snack.expo.dev/${snackId} failed with HTTP ${res.status}`,
    );
  }
  const html = await res.text();
  const marker = 'window.__INITIAL_DATA__ = ';
  const idx = html.indexOf(marker);
  if (idx < 0) {
    throw new Error(
      `[sync-snack] Missing __INITIAL_DATA__ on https://snack.expo.dev/${snackId}`,
    );
  }
  const start = idx + marker.length;
  const end = html.indexOf('</script>', start);
  const parsed = JSON.parse(html.slice(start, end).trim().replace(/;$/, ''));
  if (parsed.data?.type !== 'success') {
    throw new Error(
      `[sync-snack] Snack ${snackId} returned non-success payload: ${JSON.stringify(parsed.data?.error ?? parsed.data)}`,
    );
  }
}

async function main() {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const appTsx = fs.readFileSync(appTsxPath, 'utf8');

  console.log(
    `[sync-snack] Waiting for ${pkg.name}@${pkg.version} to become live on registry.npmjs.org...`,
  );
  const npmReady = await waitForNpmVersion(pkg.name, pkg.version);
  if (!npmReady) {
    throw new Error(
      `[sync-snack] Timed out waiting for ${pkg.name}@${pkg.version} on registry.npmjs.org.`,
    );
  }

  console.log(
    `[sync-snack] Pre-warming Snackager bundle for ${pkg.name}@${pkg.version}...`,
  );
  const handle = await prewarmSnackagerHandle(pkg.name, pkg.version);
  if (handle) {
    console.log(`[sync-snack] Snackager handle ready: ${handle}`);
  } else {
    console.warn(
      `[sync-snack] Proceeding without pre-resolved handle (Snackager will resolve ${pkg.name}@${pkg.version} on demand).`,
    );
  }

  const payload = {
    manifest: {
      name: `${pkg.name} Playground`,
      description: pkg.description,
      sdkVersion: SNACK_SDK_VERSION,
    },
    code: {
      'App.tsx': {
        type: 'CODE',
        contents: appTsx,
      },
    },
    dependencies: {
      'expo-status-bar': { version: '*' },
      [pkg.name]: {
        version: pkg.version,
        ...(handle ? { handle } : {}),
      },
      'react-native-gesture-handler': { version: '*' },
      'react-native-reanimated': { version: '*' },
    },
  };

  const headers = {
    'Content-Type': 'application/json',
    'Snack-Api-Version': '3.0.0',
  };
  if (process.env.EXPO_TOKEN) {
    headers.Authorization = `Bearer ${process.env.EXPO_TOKEN}`;
  }

  const res = await fetch(SNACK_SAVE_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const saved = await res.json();
  if (!res.ok || !saved?.id) {
    throw new Error(
      `[sync-snack] Failed to save Snack (HTTP ${res.status}): ${JSON.stringify(saved)}`,
    );
  }

  await verifyLiveSnack(saved.id);
  console.log(
    `[sync-snack] Live Snack verified: https://snack.expo.dev/${saved.id}`,
  );

  const readme = fs.readFileSync(readmePath, 'utf8');
  const updatedReadme = readme.replace(
    /https:\/\/snack\.expo\.dev\/[A-Za-z0-9_@-]+(?:\/[A-Za-z0-9_-]+)?/g,
    `https://snack.expo.dev/${saved.id}`,
  );
  if (updatedReadme !== readme) {
    fs.writeFileSync(readmePath, updatedReadme, 'utf8');
    console.log(`[sync-snack] Updated Snack links in README.md -> ${saved.id}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
