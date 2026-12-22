// Cuts the unmodified NV.Audio module out of index.html and wraps it in the few things it asks for.
const fs = require('fs'), path = require('path');
exports.source = () => {
  const html = fs.readFileSync(path.join(__dirname, '../../../index.html'), 'utf8');
  const from = html.indexOf('NV.Audio = (() => {'), to = html.indexOf('\n})();', from) + 6;
  if (from < 0 || to < 6) throw new Error('NV.Audio not found in index.html');
  const settings = { master: .8, music: .5, sfx: .8, duck: 1 };
  return `var NV = globalThis.NV = globalThis.NV || {}; NV.Settings = { get: () => (${JSON.stringify(settings)}) };\n` + html.slice(from, to);
};
exports.scenarios = () => fs.readFileSync(path.join(__dirname, 'scenarios.js'), 'utf8');
