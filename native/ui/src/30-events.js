/* ---- events ---- */
class NVEventTarget {
  addEventListener(type, fn, o) {
    if (!fn) return; const cap = o === true || !!(o && o.capture), M = this._ev || (this._ev = new Map()); let l = M.get(type); if (!l) M.set(type, l = []);
    if (l.some(x => x.fn === fn && x.cap === cap)) return; const e = { fn, cap, once: !!(o && o.once), dead: false }; l.push(e);
    if (o && o.signal) o.signal.addEventListener('abort', () => this.removeEventListener(type, fn, cap));
  }
  removeEventListener(type, fn, o) { const cap = o === true || !!(o && o.capture), l = this._ev && this._ev.get(type); if (!l) return; const i = l.findIndex(x => x.fn === fn && x.cap === cap); if (i >= 0) { l[i].dead = true; this._ev.set(type, l.filter((x, k) => k !== i)); } }
  dispatchEvent(e) { return fire(this, e); }
}
class NVEvent {
  constructor(type, o) { this.type = type; o = o || {}; this.bubbles = !!o.bubbles; this.cancelable = !!o.cancelable; this.composed = !!o.composed; this.detail = o.detail !== undefined ? o.detail : 0; this.defaultPrevented = false; this.isTrusted = false; this.target = this.currentTarget = null; this.eventPhase = 0; this.timeStamp = nowMs(); this._stop = 0; }
  preventDefault() { if (this.cancelable) this.defaultPrevented = true; } stopPropagation() { this._stop = Math.max(this._stop, 1); } stopImmediatePropagation() { this._stop = 2; }
  composedPath() { return this._path || []; } get srcElement() { return this.target; } get returnValue() { return !this.defaultPrevented; }
}
const evClass = (Base, props, name) => { const C = class extends Base { constructor(type, o) { super(type, o); o = o || {}; for (const k in props) this[k] = o[k] !== undefined ? o[k] : props[k]; } }; Object.defineProperty(C, 'name', { value: name }); return C; };
const NVCustomEvent = evClass(NVEvent, { detail: null }, 'CustomEvent'), NVUIEvent = evClass(NVEvent, { view: null }, 'UIEvent');
const MODS = { ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
const NVMouseEvent = evClass(NVUIEvent, Object.assign({ clientX: 0, clientY: 0, screenX: 0, screenY: 0, pageX: 0, pageY: 0, offsetX: 0, offsetY: 0, movementX: 0, movementY: 0, button: 0, buttons: 0, relatedTarget: null }, MODS), 'MouseEvent');
const NVPointerEvent = evClass(NVMouseEvent, { pointerId: 1, pointerType: 'mouse', isPrimary: true, pressure: 0, width: 1, height: 1, tiltX: 0, tiltY: 0 }, 'PointerEvent');
const NVWheelEvent = evClass(NVMouseEvent, { deltaX: 0, deltaY: 0, deltaZ: 0, deltaMode: 0 }, 'WheelEvent');
const NVKeyboardEvent = evClass(NVUIEvent, Object.assign({ key: '', code: '', repeat: false, location: 0, isComposing: false, keyCode: 0, which: 0 }, MODS), 'KeyboardEvent');
NVKeyboardEvent.prototype.getModifierState = function (k) { return !!this[k.toLowerCase() + 'Key']; };
const NVInputEvent = evClass(NVUIEvent, { data: null, inputType: '' }, 'InputEvent'), NVFocusEvent = evClass(NVUIEvent, { relatedTarget: null }, 'FocusEvent'), NVTouchEvent = evClass(NVUIEvent, Object.assign({ touches: [], targetTouches: [], changedTouches: [] }, MODS), 'TouchEvent');

function call(t, e, cap, atTarget) {
  const l = t._ev && t._ev.get(e.type); e.currentTarget = t;
  if (l) for (const x of l) { if (x.dead || (x.cap !== cap && !atTarget) || (atTarget && x.cap !== cap)) continue; if (x.once) t.removeEventListener(e.type, x.fn, x.cap); try { typeof x.fn === 'function' ? x.fn.call(t, e) : x.fn.handleEvent(e); } catch (err) { reportError(err); } if (e._stop === 2) return; }
  if (!cap) { const h = t['on' + e.type]; if (typeof h === 'function') { try { if (h.call(t, e) === false) e.preventDefault(); } catch (err) { reportError(err); } } }
}
function reportError(err) { if (NVUI.onError) NVUI.onError(err); else if (typeof console !== 'undefined') console.error(err && err.stack || err); }
function fire(target, e) {
  e.target = target; const path = []; let n = target; while (n) { path.push(n); n = n.parentNode || (n.nodeType === 9 ? n.defaultView : null); } e._path = path;
  if (path[path.length - 1] !== win && target.nodeType === undefined && target !== win) path.length = 1;
  for (let i = path.length - 1; i > 0 && !e._stop; i--) { e.eventPhase = 1; call(path[i], e, true, false); }
  if (!e._stop) { e.eventPhase = 2; call(target, e, true, true); if (e._stop < 2) call(target, e, false, true); }
  if (e.bubbles) for (let i = 1; i < path.length && !e._stop; i++) { e.eventPhase = 3; call(path[i], e, false, false); }
  e.eventPhase = 0; e.currentTarget = null; return !e.defaultPrevented;
}
