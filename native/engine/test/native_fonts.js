// Registers the test fonts found next to the scripts (Scripts/nv/fonts/index.json: { "Orbitron:700": "file.ttf", ... }).
globalThis.NV_LOAD_FONTS = async () => {
  const get = (url, type) => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = type; x.addEventListener('loadend', () => ok(type === 'text' ? x.responseText : x.response)); x.addEventListener('error', () => no(new Error('cannot load ' + url))); x.send(); });
  const base = 'app:///Scripts/nv/fonts/', index = JSON.parse(await get(base + 'index.json', 'text'));
  for (const name of Object.keys(index)) _native.Canvas.loadTTF(name, await get(base + index[name], 'arraybuffer'));
};
