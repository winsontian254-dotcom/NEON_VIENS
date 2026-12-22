// node build.cjs -> dist/nvui.js: the source files in order, in one function scope. No bundler and no dependencies.
const fs = require('fs'), path = require('path'), S = path.join(__dirname, 'src'), O = path.join(__dirname, 'dist');
const files = fs.readdirSync(S).filter(f => f.endsWith('.js')).sort(); fs.mkdirSync(O, { recursive: true });
const code = "/* Neon Veins native UI: DOM, CSS, layout and painting in plain JavaScript. Built from native/ui/src by build.cjs: do not edit. */\n(function (globalThis) {\n'use strict';\n" + files.map(f => '/* ===== ' + f + ' ===== */\n' + fs.readFileSync(path.join(S, f), 'utf8')).join('\n') + '\nglobalThis.NVUI = NVUI;\n})(typeof globalThis !== \'undefined\' ? globalThis : this);\n';
fs.writeFileSync(path.join(O, 'nvui.js'), code); console.log('dist/nvui.js', (code.length / 1024).toFixed(0) + ' KB from', files.length, 'files');
