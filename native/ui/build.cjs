// node build.cjs -> dist/nvui.js: the source files in order, in one function scope. No bundler and no dependencies.
const fs = require('fs'), path = require('path'), S = path.join(__dirname, 'src'), O = path.join(__dirname, 'dist');
const files = fs.readdirSync(S).filter(f => f.endsWith('.js')).sort(); fs.mkdirSync(O, { recursive: true });
// The app's V8 is built without ICU: a Unicode property class is a syntax error there (the whole file would not load) and the internationalisation object does not exist. Node and JavaScriptCore accept both, so no test shows it.
for (const f of [...files.map(f => path.join(S, f)), path.join(__dirname, 'host-babylon.js')]) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { const m = /\\[pP]\{|\bIntl\b/.exec(l); if (m) { console.error(`${path.relative(__dirname, f)}:${i + 1}:${m.index + 1}: "${m[0]}" does not work in the app's V8 (no ICU)`); process.exitCode = 1; } });
if (process.exitCode) return;
const code = "/* Neon Veins native UI: DOM, CSS, layout and painting in plain JavaScript. Built from native/ui/src by build.cjs: do not edit. */\n(function (globalThis) {\n'use strict';\n" + files.map(f => '/* ===== ' + f + ' ===== */\n' + fs.readFileSync(path.join(S, f), 'utf8')).join('\n') + '\nglobalThis.NVUI = NVUI;\n})(typeof globalThis !== \'undefined\' ? globalThis : this);\n';
fs.writeFileSync(path.join(O, 'nvui.js'), code); console.log('dist/nvui.js', (code.length / 1024).toFixed(0) + ' KB from', files.length, 'files');
