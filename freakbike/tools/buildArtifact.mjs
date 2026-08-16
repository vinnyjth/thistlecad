/**
 * Package the web build as ONE self-contained HTML file.
 *
 * The target is a sandbox that permits no outbound requests at all — no CDN,
 * no same-origin asset fetches, nothing. So the Metro bundle, CanvasKit's wasm
 * and expo-router's images all have to travel inside the page, under a 16 MB
 * ceiling.
 *
 * Raw base64 of the 7.7 MB wasm alone is 10.3 MB and puts the total near 13 MB.
 * Gzipping first and inflating in-page with DecompressionStream halves it to
 * about 4 MB, which is the difference between "tight" and "comfortable".
 *
 *   node tools/buildArtifact.mjs [--skip-export]
 *
 * Writes dist-artifact/freakbike.html.
 */

import { execSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const OUT_DIR = join(ROOT, 'dist-artifact');
const OUT = join(OUT_DIR, 'freakbike.html');

const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;

if (!process.argv.includes('--skip-export')) {
  console.log('› expo export --platform web');
  execSync('npx expo export --platform web --output-dir dist --clear', {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

// ---- Collect what the page needs -------------------------------------------

/** Every file under dir, as paths relative to dist/. */
function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const jsFiles = walk(join(DIST, '_expo')).filter((f) => f.endsWith('.js'));
if (jsFiles.length === 0) throw new Error('No JS bundle in dist/. Did the export run?');

/**
 * The entry is whichever bundle index.html loads; the rest are async chunks
 * from dynamic imports.
 *
 * There IS one here, deliberately: CanvasHost.web.tsx must import the canvas
 * lazily, because react-native-skia's web entry reads global.CanvasKit at
 * import time and a static import would capture it as undefined before the
 * wasm has loaded. So rather than trying to eliminate the chunk, inline it
 * and neutralise the loader — see the shim below.
 */
const indexHtml = readFileSync(join(DIST, 'index.html'), 'utf8');
const entryMatch = indexHtml.match(/src="([^"]*\/([^"/]+\.js))"/);
if (!entryMatch) throw new Error('Could not find the entry script in dist/index.html');
const entryName = entryMatch[2];

const entryFile = jsFiles.find((f) => f.endsWith(entryName));
if (!entryFile) throw new Error(`index.html points at ${entryName}, which is not in dist/`);
const chunkFiles = jsFiles.filter((f) => f !== entryFile);

const bundle = readFileSync(entryFile, 'utf8');
const chunks = chunkFiles.map((f) => ({
  path: `/${relative(DIST, f).split(/[\\/]/).join('/')}`,
  source: readFileSync(f, 'utf8'),
}));
const wasm = readFileSync(join(DIST, 'canvaskit.wasm'));
const wasmGz = gzipSync(wasm, { level: 9 });

/** Small binary assets (expo-router's icons), keyed by their served path. */
const assets = {};
for (const file of walk(join(DIST, 'assets'))) {
  const served = `/${relative(DIST, file).split(/[\\/]/).join('/')}`;
  assets[served] = readFileSync(file).toString('base64');
}

// Belt and braces: the loader is stubbed out below, but if anything still
// reaches for a chunk over the network, serve it from memory rather than 404.
for (const c of chunks) assets[c.path] = Buffer.from(c.source, 'utf8').toString('base64');

console.log(
  `› entry ${mb(bundle.length)} · ${chunks.length} chunk(s) ` +
    `${mb(chunks.reduce((n, c) => n + c.source.length, 0))} · ` +
    `wasm ${mb(wasm.length)} -> ${mb(wasmGz.length)} gzipped · ` +
    `${Object.keys(assets).length} inlined files`,
);

// ---- Assemble ---------------------------------------------------------------

/**
 * The app is phone-first, so give it a phone rather than letting it stretch
 * across a desktop window as one very wide handset.
 *
 * The phone is <body> itself, not a div inside it, and that is deliberate.
 * React Native Web renders Modal through a portal appended to document.body,
 * and the overlay inside it is `position: fixed`, so a nested frame would be
 * escaped by every modal in the app — the spec panel would cover the whole
 * desktop window. Sizing body and giving it a transform makes it the
 * containing block those fixed overlays resolve against, so they land inside
 * the phone with no changes to the app.
 */
const css = `
  html {
    height: 100%; margin: 0; overflow: hidden; background: #0a0d11;
    display: flex; align-items: center; justify-content: center;
  }
  body {
    position: relative;
    flex: none;
    width: 420px; height: 900px;
    max-width: 100vw; max-height: 100vh;
    margin: 0; overflow: hidden;
    border-radius: 28px;
    background: #12161c;
    box-shadow: 0 24px 70px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.07);
    transform: translate(0);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  @media (max-width: 460px), (max-height: 920px) {
    body { border-radius: 0; box-shadow: none; width: 100vw; height: 100vh; }
  }
  #root { position: absolute; inset: 0; display: flex; }
  #nowasm {
    position: absolute; inset: 0; z-index: 9;
    display: flex; flex-direction: column; gap: 10px;
    align-items: center; justify-content: center;
    padding: 32px; text-align: center;
    background: #12161c; color: #8b95a3; font-size: 13px; line-height: 1.5;
  }
  #nowasm strong { display: block; color: #e8e3d8; font-size: 15px; }
  #nowasm code { color: #d9643a; font-family: ui-monospace, Menlo, monospace; }
`;

/**
 * Runs before the bundle.
 *
 * 1. expo-router resolves its initial route from location.pathname. Served at
 *    an artifact URL that matches no route, it would land on the not-found
 *    screen, so rewrite to "/" first. Guarded: some sandboxes forbid it.
 * 2. Everything the bundle would fetch is answered from memory instead. The
 *    wasm response carries a real application/wasm content type so
 *    WebAssembly.instantiateStreaming is satisfied rather than falling back.
 * 3. Skia on the web IS WebAssembly, so a host whose CSP omits
 *    wasm-unsafe-eval cannot run this page at all. Probe for it up front:
 *    without the probe the failure surfaces as the loading spinner never
 *    going away, which reads like a hang rather than an answer.
 */
const shim = `
(function () {
  try { history.replaceState(null, '', '/'); } catch (e) {}

  try {
    new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0]));
  } catch (e) {
    document.addEventListener('DOMContentLoaded', function () {
      var el = document.createElement('div');
      el.id = 'nowasm';
      el.innerHTML =
        '<strong>This page cannot run here.</strong>' +
        "<div>Freakbike draws with Skia, which is WebAssembly, and this " +
        "host's content policy does not permit compiling it " +
        '(<code>wasm-unsafe-eval</code>).</div>' +
        '<div>Nothing is wrong with the app — it needs somewhere that ' +
        'allows wasm. Opening this file straight from disk works.</div>';
      document.body.appendChild(el);
    });
    return;
  }

  var b64 = function (s) {
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };

  var ASSETS = window.__FB_ASSETS__;
  var wasmPromise = null;

  function wasmBytes() {
    if (!wasmPromise) {
      var gz = b64(window.__FB_WASM_GZ__);
      wasmPromise = (typeof DecompressionStream === 'function')
        ? new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip')))
            .arrayBuffer()
        : Promise.reject(new Error('This browser cannot inflate the drawing engine.'));
    }
    return wasmPromise;
  }

  var realFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    var url = String((input && input.url) || input || '');
    if (url.indexOf('canvaskit.wasm') !== -1) {
      return wasmBytes().then(function (buf) {
        return new Response(buf, {
          status: 200,
          headers: { 'Content-Type': 'application/wasm' },
        });
      });
    }
    var path = url.replace(/^[a-z]+:\\/\\/[^/]+/i, '').split('?')[0];
    if (ASSETS[path]) {
      return Promise.resolve(new Response(b64(ASSETS[path]), { status: 200 }));
    }
    // Nothing else is allowed to leave the page; failing loudly beats a hang.
    if (/^https?:/i.test(url)) {
      return Promise.reject(new Error('Blocked external request: ' + url));
    }
    return realFetch ? realFetch(input, init) : Promise.reject(new Error('no fetch'));
  };
})();
`;

/**
 * Runs after the entry and its chunks, and neutralises Metro's async loader.
 *
 * Metro fetches an async chunk and injects it as a script. Both steps are
 * unnecessary here because the chunk has already been evaluated inline, and
 * both are things a strict sandbox may refuse. Since the module is registered
 * by then, resolving immediately is enough for the pending `require` to find
 * it.
 */
const loaderStub = `
(function () {
  try {
    var key = (globalThis.__METRO_GLOBAL_PREFIX__ || '') + '__loadBundleAsync';
    globalThis[key] = function () { return Promise.resolve(); };
  } catch (e) {}
})();
`;

// The charset declaration is not redundant with whatever <head> the host
// wraps this in: served without a charset parameter, every em dash in the
// app's own copy renders as mojibake. It has to stay inside the first 1024
// bytes, so it goes first.
const html = `<meta charset="utf-8">
<title>Freakbike</title>
<style>${css}</style>
<div id="root"></div>
<script>window.__FB_WASM_GZ__=${JSON.stringify(wasmGz.toString('base64'))};</script>
<script>window.__FB_ASSETS__=${JSON.stringify(assets)};</script>
<script>${shim}</script>
<script>${bundle}</script>
${chunks.map((c) => `<script>${c.source}</script>`).join('\n')}
<script>${loaderStub}</script>
`;

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT, html, 'utf8');

const size = Buffer.byteLength(html);
console.log(`› wrote ${relative(ROOT, OUT)} — ${mb(size)}`);
if (size > 16 * 1048576) {
  throw new Error(`Artifact is ${mb(size)}, over the 16 MB ceiling.`);
}
