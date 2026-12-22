// The live test on Node: node --expose-gc live_node.cjs <neon_audio.node>
const fs = require('fs'), path = require('path'), vm = require('vm'), { source } = require('./extract.cjs');
globalThis.window = globalThis; Object.assign(globalThis, require(path.resolve(process.argv[2])));
vm.runInThisContext(source()); vm.runInThisContext(fs.readFileSync(path.join(__dirname, 'babylon/live.js'), 'utf8'));
