/** 酒馆助手核心运行时与同源脚本容器。对外：TavernHelper / SillyTavern / 天青_tavernHelper */
(function () {
  var doc = window.document;
  var nativeFetch = window.fetch;
  var backendGenerateHandler;
  var logs = [];
  var uiListeners = new Set();
  var runtimes = new Map();
  var listeners = new Map();
  var injections = new Map();
  var runtimeButtons = new Map();
  var controllers = new Set();
  var GLOBAL_KEY = 'tq_plus_th_global_vars';
  var SCRIPTS_KEY = 'tq_plus_th_global_scripts';
  var ENABLED_KEY = 'tq_plus_th_enabled';

  function record(level, message, ownerId) {
    logs.push({ at: Date.now(), level: level, message: String(message), scriptId: ownerId || '' });
    if (logs.length > 200) logs.shift();
    if (level === 'error') console.error('[天青 酒馆助手]', message);
    notifyUi();
  }

  function notifyUi() {
    uiListeners.forEach(function (fn) {
      try { fn(); } catch (e) { console.error('[天青 酒馆助手 UI]', e); }
    });
  }

  function readStorage(key, fallback) {
    var value = localStorage.getItem(key);
    return value == null ? fallback : JSON.parse(value);
  }

  function object(value, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(label + '必须是对象');
    return value;
  }

  function safeKey(key) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new TypeError('不允许的属性路径：' + key);
    return key;
  }

  function pathParts(path) {
    var parts = Array.isArray(path) ? path.map(String) : String(path).replace(/\[\s*["']?([^\]"']+)["']?\s*\]/g, '.$1').split('.').filter(Boolean);
    return parts.map(safeKey);
  }

  function cloneDeep(value, seen) {
    if (value == null || typeof value !== 'object') return value;
    if (value instanceof Date) return new Date(value.getTime());
    if (value instanceof RegExp) return new RegExp(value.source, value.flags);
    seen = seen || new Map();
    if (seen.has(value)) return seen.get(value);
    var out = Array.isArray(value) ? [] : {};
    seen.set(value, out);
    Object.keys(value).forEach(function (key) { safeKey(key); out[key] = cloneDeep(value[key], seen); });
    return out;
  }

  function get(target, path, fallback) {
    var parts = pathParts(path);
    var value = target;
    for (var i = 0; i < parts.length; i++) {
      if (value == null || !Object.prototype.hasOwnProperty.call(Object(value), parts[i])) return fallback;
      value = value[parts[i]];
    }
    return value === undefined ? fallback : value;
  }

  function set(target, path, value) {
    var parts = pathParts(path);
    if (!parts.length) throw new TypeError('变量路径不能为空');
    var cursor = target;
    parts.forEach(function (key, i) {
      if (i === parts.length - 1) cursor[key] = value;
      else {
        if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = /^\d+$/.test(parts[i + 1]) ? [] : {};
        cursor = cursor[key];
      }
    });
    return target;
  }

  function unset(target, path) {
    var parts = pathParts(path);
    var key = parts.pop();
    var parent = parts.length ? get(target, parts) : target;
    return parent == null || delete parent[key];
  }

  function isPlainObject(value) {
    if (Object.prototype.toString.call(value) !== '[object Object]') return false;
    var proto = Object.getPrototypeOf(value);
    return proto === null || Object.getPrototypeOf(proto) === null;
  }

  function merge(target) {
    Array.prototype.slice.call(arguments, 1).forEach(function (source) {
      Object.keys(source || {}).forEach(function (key) {
        safeKey(key);
        var value = source[key];
        if (isPlainObject(value) || Array.isArray(value)) {
          if (!target[key] || typeof target[key] !== 'object') target[key] = Array.isArray(value) ? [] : {};
          merge(target[key], value);
        } else if (value !== undefined) target[key] = value;
      });
    });
    return target;
  }

  function isEqual(a, b, seen) {
    if (Object.is(a, b)) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Object.prototype.toString.call(a) !== Object.prototype.toString.call(b)) return false;
    if (a instanceof Date) return +a === +b;
    if (a instanceof RegExp) return String(a) === String(b);
    seen = seen || new Map();
    if (seen.has(a)) return seen.get(a) === b;
    seen.set(a, b);
    var keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(function (key) {
      return Object.prototype.hasOwnProperty.call(b, key) && isEqual(a[key], b[key], seen);
    });
  }

  function debounce(fn, wait, options) {
    var timer, args, receiver, result;
    var opts = options || {};
    function invoke() { var a = args; args = undefined; result = fn.apply(receiver, a); return result; }
    function finish() { timer = undefined; if (args && opts.trailing !== false) invoke(); args = receiver = undefined; }
    function wrapped() {
      var first = !timer;
      args = arguments; receiver = this;
      clearTimeout(timer); timer = setTimeout(finish, wait || 0);
      if (first && opts.leading) invoke();
      return result;
    }
    wrapped.cancel = function () { clearTimeout(timer); timer = args = receiver = undefined; };
    wrapped.flush = function () { clearTimeout(timer); if (args) invoke(); timer = undefined; return result; };
    return wrapped;
  }

  function throttle(fn, wait, options) {
    var last = 0, timer, args, receiver, result;
    var opts = options || {};
    function invoke() { last = Date.now(); timer = undefined; result = fn.apply(receiver, args); args = receiver = undefined; }
    function wrapped() {
      var now = Date.now();
      if (!last && opts.leading === false) last = now;
      args = arguments; receiver = this;
      if (now - last >= (wait || 0)) { clearTimeout(timer); invoke(); }
      else if (!timer && opts.trailing !== false) timer = setTimeout(invoke, wait - (now - last));
      return result;
    }
    wrapped.cancel = function () { clearTimeout(timer); timer = args = receiver = undefined; last = 0; };
    wrapped.flush = function () { if (timer) { clearTimeout(timer); invoke(); } return result; };
    return wrapped;
  }

  if (!window._) window._ = {
    cloneDeep: cloneDeep, get: get, set: set, unset: unset,
    has: function (o, p) { var missing = {}; return get(o, p, missing) !== missing; },
    merge: merge, assign: Object.assign, isPlainObject: isPlainObject, isEqual: isEqual,
    debounce: debounce, throttle: throttle,
    uniq: function (array) { return Array.from(new Set(array)); },
    pick: function (o, keys) { var out = {}; [].concat.apply([], Array.prototype.slice.call(arguments, 1)).forEach(function (k) { if (get(o, k) !== undefined) set(out, k, get(o, k)); }); return out; },
    omit: function (o, keys) { var out = cloneDeep(o); [].concat.apply([], Array.prototype.slice.call(arguments, 1)).forEach(function (k) { unset(out, k); }); return out; },
    noop: function () {}, identity: function (value) { return value; },
  };

  function createDollar(host) {
    var document = host.document;
    var events = new WeakMap();
    var dataStore = new WeakMap();
    function nodes(target) {
      if (target == null) return [];
      if (target instanceof Collection) return target.toArray();
      if (typeof target === 'string') {
        if (!document) return [];
        if (/^\s*</.test(target)) { var template = document.createElement('template'); template.innerHTML = target; return Array.from(template.content.childNodes); }
        return Array.from(document.querySelectorAll(target));
      }
      if (target === host || target.nodeType || typeof target.addEventListener === 'function') return [target];
      if (Array.isArray(target) || typeof target.length === 'number') return Array.from(target);
      return [target];
    }
    function Collection(items) { this.length = items.length; items.forEach(function (item, i) { this[i] = item; }, this); }
    function $(target) {
      if (typeof target === 'function') {
        if (document && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { target($); }, { once: true });
        else target($);
        return new Collection(document ? [document] : []);
      }
      return new Collection(nodes(target));
    }
    var proto = Collection.prototype;
    $.fn = proto;
    proto.toArray = function () { return Array.prototype.slice.call(this); };
    proto.get = function (i) { return i == null ? this.toArray() : this[i < 0 ? this.length + i : i]; };
    proto.each = function (fn) { for (var i = 0; i < this.length; i++) { if (fn.call(this[i], i, this[i]) === false) break; } return this; };
    proto.map = function (fn) { return $(this.toArray().flatMap(function (el, i) { var result = fn.call(el, i, el); return result == null ? [] : result; })); };
    proto.eq = function (i) { return $(this.get(i)); };
    proto.first = function () { return this.eq(0); };
    proto.last = function () { return this.eq(-1); };
    function bind(collection, names, selector, fn, once) {
      if (typeof names === 'object') { Object.keys(names).forEach(function (name) { bind(collection, name, selector, names[name], once); }); return collection; }
      if (typeof selector === 'function') { fn = selector; selector = null; }
      if (typeof fn !== 'function') throw new TypeError('事件监听器必须是函数');
      return collection.each(function () {
        var el = this;
        String(names).split(/\s+/).filter(Boolean).forEach(function (name) {
          var type = name.split('.')[0];
          function wrapped(event) {
            var matched = selector ? event.target.closest(selector) : el;
            if (!matched || (selector && el.contains && !el.contains(matched))) return;
            if (once) $(el).off(name, fn);
            var result = fn.apply(matched, [event].concat(event.detail && event.detail.tqArgs || []));
            if (result === false) { event.preventDefault(); event.stopPropagation(); }
          }
          var rows = events.get(el) || [];
          rows.push({ name: name, type: type, fn: fn, selector: selector, wrapped: wrapped }); events.set(el, rows);
          if (el.addEventListener) el.addEventListener(type, wrapped);
        });
      });
    }
    proto.on = function (names, selector, fn) { return bind(this, names, selector, fn, false); };
    proto.one = function (names, selector, fn) { return bind(this, names, selector, fn, true); };
    proto.off = function (names, selector, fn) {
      if (typeof selector === 'function') { fn = selector; selector = null; }
      return this.each(function () {
        var el = this;
        var requested = names ? String(names).split(/\s+/) : [''];
        var keep = (events.get(el) || []).filter(function (row) {
          var remove = requested.some(function (name) { return (!name || (name[0] === '.' ? row.name.endsWith(name) : name.indexOf('.') === -1 ? row.type === name : row.name === name)) && (!fn || row.fn === fn) && (!selector || row.selector === selector); });
          if (remove && el.removeEventListener) el.removeEventListener(row.type, row.wrapped);
          return !remove;
        });
        events.set(el, keep);
      });
    };
    proto.trigger = function (name, args) { return this.each(function () {
      var Ctor = host.CustomEvent || window.CustomEvent;
      if (this.dispatchEvent && Ctor) this.dispatchEvent(typeof name === 'string' ? new Ctor(name.split('.')[0], { bubbles: true, cancelable: true, detail: { tqArgs: args == null ? [] : [].concat(args) } }) : name);
    }); };
    ['find', 'closest', 'parent', 'children'].forEach(function (method) {
      proto[method] = function (selector) {
        var out = [];
        this.each(function () {
          var list = method === 'find' ? this.querySelectorAll(selector) : method === 'closest' ? [this.closest(selector)] : method === 'parent' ? [this.parentElement] : Array.from(this.children || []);
          out = out.concat(Array.from(list).filter(function (el) { return el && (method !== 'children' && method !== 'parent' || !selector || el.matches(selector)); }));
        });
        return $(Array.from(new Set(out)));
      };
    });
    ['append', 'prepend', 'before', 'after'].forEach(function (method) {
      proto[method] = function (value) {
        var content = nodes(value);
        var length = this.length;
        return this.each(function (i) {
          var target = this;
          var list = content.map(function (node) { return i === length - 1 ? node : node.cloneNode(true); });
          target[method].apply(target, list);
        });
      };
    });
    proto.appendTo = function (target) { $(target).append(this); return this; };
    proto.remove = function () { return this.each(function () { this.remove(); }); };
    proto.empty = function () { return this.html(''); };
    function access(collection, field, key, value, kind) {
      if (typeof key === 'object') { Object.keys(key).forEach(function (name) { access(collection, field, name, key[name], kind); }); return collection; }
      if (value === undefined) {
        var el = collection[0]; if (!el) return undefined;
        if (kind === 'attr') return el.getAttribute(key);
        if (kind === 'css') return host.getComputedStyle ? host.getComputedStyle(el).getPropertyValue(key) || el.style[key] : el.style[key];
        return key == null ? el[field] : el[key];
      }
      return collection.each(function (i) {
        var v = typeof value === 'function' ? value.call(this, i, access($(this), field, key, undefined, kind)) : value;
        if (kind === 'attr') { if (v == null) this.removeAttribute(key); else this.setAttribute(key, v); }
        else if (kind === 'css') {
          if (typeof v === 'number' && !/^(opacity|zIndex|z-index|fontWeight|lineHeight|flexGrow|flexShrink|order)$/.test(key)) v += 'px';
          if (key.indexOf('-') !== -1) this.style.setProperty(key, v); else this.style[key] = v;
        } else if (key == null) this[field] = v; else this[key] = v;
      });
    }
    ['html', 'text', 'val'].forEach(function (method, i) {
      proto[method] = function (value) { return access(this, ['innerHTML', 'textContent', 'value'][i], null, value); };
    });
    proto.attr = function (key, value) { return access(this, null, key, value, 'attr'); };
    proto.prop = function (key, value) { return access(this, null, key, value); };
    proto.css = function (key, value) { return access(this, null, key, value, 'css'); };
    proto.removeAttr = function (keys) { return this.each(function () { var el = this; keys.split(/\s+/).forEach(function (key) { el.removeAttribute(key); }); }); };
    ['addClass', 'removeClass', 'toggleClass'].forEach(function (method) {
      proto[method] = function (value, state) { return this.each(function () {
        var el = this;
        if (method === 'removeClass' && value == null) { el.className = ''; return; }
        String(value || '').split(/\s+/).filter(Boolean).forEach(function (name) {
          if (method === 'toggleClass') { if (typeof state === 'boolean') el.classList.toggle(name, state); else el.classList.toggle(name); }
          else el.classList[method === 'addClass' ? 'add' : 'remove'](name);
        });
      }); };
    });
    proto.hasClass = function (name) { return this.toArray().some(function (el) { return el.classList.contains(name); }); };
    proto.hide = function () { return this.each(function () { var d = dataStore.get(this) || {}; d.display = this.style.display; dataStore.set(this, d); this.style.display = 'none'; }); };
    proto.show = function () { return this.each(function () { this.style.display = (dataStore.get(this) || {}).display || ''; if (host.getComputedStyle && host.getComputedStyle(this).display === 'none') this.style.display = 'block'; }); };
    proto.data = function (key, value) {
      if (typeof key === 'object') { var self = this; Object.keys(key).forEach(function (k) { self.data(k, key[k]); }); return this; }
      if (value === undefined) {
        if (!this[0]) return undefined;
        var d = Object.assign({}, this[0].dataset || {}, dataStore.get(this[0]) || {});
        return key == null ? d : d[key];
      }
      return this.each(function () { var d = dataStore.get(this) || {}; safeKey(key); d[key] = value; dataStore.set(this, d); });
    };
    $.extend = function () {
      var args = Array.from(arguments); var deep = args[0] === true; if (deep) args.shift();
      var target = args.shift() || {};
      return deep ? merge.apply(null, [target].concat(args)) : Object.assign.apply(null, [target].concat(args));
    };
    return $;
  }

  if (!window.jQuery) window.jQuery = window.$ || createDollar(window);
  if (!window.$) window.$ = window.jQuery;

  if (!window.toastr) {
    var cards = new Set();
    var toastOptions = {};
    function removeToast(card) { if (card) { clearTimeout(card._tqTimer); card.remove(); cards.delete(card); } else Array.from(cards).forEach(removeToast); }
    function toast(level, message, title, options) {
      var opts = Object.assign({}, toastOptions, options || {});
      if (opts.silent || !doc || !doc.body) return;
      var container = doc.getElementById('tq-toastr-container');
      if (!container) {
        container = doc.createElement('div'); container.id = 'tq-toastr-container';
        container.style.cssText = 'position:fixed;right:20px;top:20px;z-index:99999;width:320px;max-width:90vw;pointer-events:none;';
        doc.body.appendChild(container);
      }
      var card = doc.createElement('div');
      var colors = { info: '#60a5fa', success: '#34d399', warning: '#fbbf24', error: '#f87171' };
      card.style.cssText = 'pointer-events:auto;cursor:pointer;margin-bottom:10px;padding:14px 16px;border-radius:10px;background:#202735;color:#f1f5f9;box-shadow:0 8px 28px #0005;font:14px/1.5 system-ui;transition:opacity .25s;border-left:4px solid ' + colors[level];
      if (title) { var heading = doc.createElement('strong'); heading.textContent = title; card.appendChild(heading); }
      var body = doc.createElement('div'); body.textContent = String(message); card.appendChild(body);
      card.addEventListener('click', function () { removeToast(card); });
      container.appendChild(card); cards.add(card);
      card._tqTimer = setTimeout(function () { card.style.opacity = '0'; card._tqTimer = setTimeout(function () { removeToast(card); }, 250); }, opts.timeOut == null ? 3200 : opts.timeOut);
      return card;
    }
    window.toastr = { options: toastOptions, clear: removeToast, remove: removeToast };
    ['info', 'success', 'warning', 'error'].forEach(function (level) { window.toastr[level] = function (msg, title, opts) { return toast(level, msg, title, opts); }; });
  }

  // 最底层网关先安装；脚本之后包装 top.fetch 时，仍会落回此处。
  function baseFetch(input, init) {
    var rawUrl = typeof input === 'string' ? input : input && (input.url || input.href);
    var base = window.location && window.location.href || 'http://localhost/';
    var url = rawUrl ? new URL(rawUrl, base) : null;
    var hit = url && /\/api\/backends\/[^/]+\/(generate|status)\b/.exec(url.pathname);
    if (hit) {
      var ResponseClass = window.Response || Response;
      if (hit[1] === 'status') return Promise.resolve(new ResponseClass(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (!backendGenerateHandler) return Promise.resolve(new ResponseClass(JSON.stringify({ error: '酒馆生成处理器尚未注册' }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
      return Promise.resolve().then(function () { return backendGenerateHandler(rawUrl, init, nativeFetch); });
    }
    if (typeof nativeFetch !== 'function') return Promise.reject(new Error('宿主未提供 fetch'));
    return nativeFetch.apply(this, arguments);
  }
  baseFetch.__tqBaseHook = true;
  function installBaseFetchHook() {
    if (window.fetch === baseFetch || typeof window.fetch !== 'function') return;
    if (nativeFetch && window.fetch !== nativeFetch) return;
    nativeFetch = window.fetch;
    window.fetch = baseFetch;
  }
  installBaseFetchHook();
  function hasExternalFetchHook() {
    const engine = window.__antiTruncationEngine;
    return (typeof window.fetch === 'function' && window.fetch !== baseFetch) || !!(engine && engine.installed !== false);
  }
  function callable(fn) {
    if (typeof fn !== 'function') throw new TypeError('需要函数');
    return fn;
  }
  const tavern_events = {};
  for (const key of `APP_READY MESSAGE_SENT MESSAGE_RECEIVED MESSAGE_UPDATED MESSAGE_DELETED MESSAGE_SWIPED CHAT_CHANGED
    GENERATION_STARTED GENERATION_AFTER_COMMANDS CHAT_COMPLETION_SETTINGS_READY CHAT_COMPLETION_PROMPT_READY
    GENERATE_BEFORE_COMBINE_PROMPTS GENERATE_AFTER_DATA STREAM_TOKEN_RECEIVED STREAM_REASONING_DONE GENERATION_STOPPED
    GENERATION_ENDED SETTINGS_UPDATED PRESET_CHANGED WORLDINFO_UPDATED CHARACTER_MESSAGE_RENDERED USER_MESSAGE_RENDERED`.split(/\s+/)) {
    tavern_events[key] = key.toLowerCase();
  }
  Object.freeze(tavern_events);
  function removeListeners(owner, event, fn) {
    for (const [name, list] of listeners) {
      if (event != null && name !== event) continue;
      const kept = list.filter(x => x.owner !== owner || (fn && fn !== x.fn));
      if (kept.length) listeners.set(name, kept);
      else listeners.delete(name);
    }
  }
  function listen(owner, name, fn, mode) {
    callable(fn);
    if (mode === 'first' || mode === 'last') removeListeners(owner, name, fn);
    const list = listeners.get(name) || [];
    const stop = () => {
      const current = listeners.get(name);
      const idx = current?.indexOf(entry) ?? -1;
      if (idx >= 0) current.splice(idx, 1);
      if (!current?.length) listeners.delete(name);
    };
    const entry = { owner, fn, once: mode === 'once', stop };
    list[mode === 'first' ? 'unshift' : 'push'](entry);
    listeners.set(name, list);
    return { stop };
  }
  async function eventEmit(name, ...args) {
    for (const entry of [...(listeners.get(name) || [])]) {
      if (!listeners.get(name)?.includes(entry)) continue;
      if (entry.once) entry.stop();
      try { await entry.fn(...args); }
      catch (e) { record('error', e?.stack || e, entry.owner); }
    }
  }

  const preset = window.天青_preset, save = window.天青_save;
  const current = () => preset.load();
  const getGlobalScripts = () => readStorage(SCRIPTS_KEY, []);
  const getPresetScripts = () => current().tavernHelper.scripts;
  function saveGlobalScripts(list) {
    localStorage.setItem(SCRIPTS_KEY, JSON.stringify(list.map(preset.normalizeHelperScript)));
    notifyUi();
  }
  function savePresetScripts(list) {
    const p = current();
    p.tavernHelper.scripts = list.map(preset.normalizeHelperScript);
    preset.save(p);
    notifyUi();
  }
  function flatten(list, enabledOnly = false) {
    return list.flatMap(s => enabledOnly && s.enabled === false ? [] :
      s.type === 'folder' ? flatten(s.scripts, enabledOnly) : [s]);
  }
  function scriptById(id, data) {
    for (const [read, write] of [[getGlobalScripts, saveGlobalScripts], [getPresetScripts, savePresetScripts]]) {
      const tree = read(), script = flatten(tree).find(s => s.id === id);
      if (!script) continue;
      if (data !== undefined) { script.data = data; write(tree); }
      return script;
    }
    throw new RangeError('脚本不存在：' + id);
  }
  function indexOfMessage(id, length) {
    if (id === 'latest') id = -1;
    if (typeof id === 'string' && /^-?\d+$/.test(id)) id = Number(id);
    if (!Number.isInteger(id) || id < -length || id >= length) throw new RangeError('消息编号无效：' + id);
    return id < 0 ? length + id : id;
  }
  function variables(option = {}, value) {
    const type = typeof option === 'string' ? option : option.type ?? 'chat';
    const writing = value !== undefined;
    if (writing) value = cloneDeep(object(value, '变量'));
    switch (type) {
      case 'chat': case 'character':
        return writing ? save.setTavernVars(value) : save.getTavernVars();
      case 'global':
        if (writing) localStorage.setItem(GLOBAL_KEY, JSON.stringify(value));
        return writing ? value : object(readStorage(GLOBAL_KEY, {}), '全局变量');
      case 'preset': {
        const p = current();
        if (writing) { p.tavernHelper.variables = value; preset.save(p); }
        return p.tavernHelper.variables;
      }
      case 'message': {
        const d = save.load(), m = d.messages[indexOfMessage(option.message_id ?? -1, d.messages.length)];
        if (writing) { m.variables = value; save.save(d, { bumpTime: false }); }
        return m.variables ?? {};
      }
      case 'script': return scriptById(option.script_id, value).data;
      case 'stat_data': {
        const api = window.天青_settings_variable;
        if (writing) {
          if (api) api.set(value);
          else window.天青_statData = value;
          return value;
        }
        return cloneDeep(api ? api.get() : window.天青_statData ?? {});
      }
      default: throw new RangeError('无效变量作用域：' + type);
    }
  }
  const schemas = new Map();
  function variableApi(owner) {
    const scope = opt => opt === 'script' || opt?.type === 'script' ?
      { type: 'script', script_id: opt?.script_id ?? owner } : opt;
    const read = opt => variables(scope(opt));
    const write = (v, opt) => variables(scope(opt), object(v, '变量'));
    function update(fn, opt) {
      const vars = read(opt), next = fn(vars);
      const commit = result => write(result === undefined ? vars : result, opt);
      return next?.then ? next.then(commit) : commit(next);
    }
    function deleteVariable(path, opt) {
      const vars = read(opt), found = get(vars, path) !== undefined;
      if (found) { unset(vars, path); write(vars, opt); }
      return { variables: vars, delete_occurred: found };
    }
    return {
      getVariables: read, replaceVariables: write, updateVariablesWith: update,
      insertOrAssignVariables: (v, opt) => write(merge(read(opt), object(v, '变量')), opt),
      insertVariables: (v, opt) => write(merge({}, object(v, '变量'), read(opt)), opt),
      deleteVariable, registerVariableSchema(schema, opt) {
        const registry = schemas.get(owner) || new Map();
        registry.set(scope(opt)?.type ?? opt ?? 'chat', schema);
        schemas.set(owner, registry);
      },
      getVar(key, opt = 'chat') {
        const val = get(read(opt), key);
        return val === undefined && (opt === 'chat' || opt.type === 'chat') ? get(read('preset'), key) : val;
      },
      setVar: (key, val, opt) => write(set(read(opt), key, val), opt),
      deleteVar: (key, opt) => deleteVariable(key, opt).delete_occurred
    };
  }

  const lastId = () => save.load().messages.length - 1;
  function getChatMessages(range = '0-{{lastMessageId}}', opts = {}) {
    const list = save.load().messages;
    if (!list.length) return [];
    const match = String(range).replace(/\{\{lastMessageId\}\}/gi, list.length - 1).match(/^(-?\d+)(?:-(-?\d+))?$/);
    if (!match) throw new RangeError('无效消息范围：' + range);
    const start = indexOfMessage(match[1], list.length), end = indexOfMessage(match[2] ?? match[1], list.length);
    return list.slice(start, end + 1).map((m, i) => ({
      ...m, message_id: start + i, message: m.tavernRaw || m.content || '', is_hidden: !!m.is_hidden
    })).filter(m => !opts.role || opts.role === 'all' || m.role === opts.role);
  }
  function message(input, old = {}) {
    const { message_id, message, ...rest } = input;
    const text = message ?? rest.tavernRaw ?? rest.content;
    const m = { ...old, ...rest };
    if (text !== undefined) m.content = m.tavernRaw = text;
    if (typeof m.content !== 'string' || !['system','user','assistant'].includes(m.role)) throw new TypeError('消息内容或角色无效');
    return m;
  }
  async function setChatMessages(items) {
    const d = save.load();
    const ids = items.map(item => {
      const i = indexOfMessage(item.message_id, d.messages.length);
      d.messages[i] = message(item, d.messages[i]);
      return i;
    });
    save.save(d);
    for (const id of ids) await eventEmit(tavern_events.MESSAGE_UPDATED, id);
  }
  async function createChatMessages(items, opts = {}) {
    const d = save.load(), list = d.messages;
    const start = opts.insert_before == null || opts.insert_before === 'end' || opts.insert_before === list.length ?
      list.length : indexOfMessage(opts.insert_before, list.length);
    list.splice(start, 0, ...items.map(item => message(item)));
    save.save(d);
    for (const [i, m] of items.entries()) await eventEmit(m.role === 'user' ? tavern_events.MESSAGE_SENT : tavern_events.MESSAGE_RECEIVED, start + i);
  }
  async function deleteChatMessages(ids) {
    const d = save.load(), indices = new Set(ids.map(id => indexOfMessage(id, d.messages.length)));
    d.messages = d.messages.filter((_, i) => !indices.has(i));
    save.save(d);
    for (const i of indices) await eventEmit(tavern_events.MESSAGE_DELETED, i);
  }
  function rotateChatMessages(start, middle, end) {
    const d = save.load(), list = d.messages;
    if (![start,middle,end].every(Number.isInteger) || start < 0 || start > middle || middle > end || end > list.length)
      throw new RangeError('旋转范围无效');
    list.splice(start, end - start, ...list.slice(middle, end), ...list.slice(start, middle));
    save.save(d);
    return eventEmit(tavern_events.CHAT_CHANGED);
  }

  const activeControllers = new Set();
  const activeStopCallbacks = new Map();
  function setActiveController(ac, notifyStopped) {
    if (ac == null) return clearActiveController();
    callable(ac.abort);
    activeControllers.add(ac);
    if (notifyStopped) activeStopCallbacks.set(ac, callable(notifyStopped));
    return () => clearActiveController(ac);
  }
  function clearActiveController(ac) {
    if (ac != null) {
      activeControllers.delete(ac);
      activeStopCallbacks.delete(ac);
    } else {
      activeControllers.clear();
      activeStopCallbacks.clear();
    }
  }
  const setActiveAbortController = setActiveController;
  async function generateRaw(config = {}) {
    const ac = new AbortController();
    controllers.add(ac);
    try {
      const messages = config.messages ?? config.ordered_prompts ?? [];
      const response = await window.fetch('/api/backends/chat-completions/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...config, messages }), signal: ac.signal
      });
      if (!response.ok) throw new Error(await response.text());
      if (!response.headers.get('content-type')?.includes('json')) return response.text();
      const result = await response.json();
      const text = result.choices?.[0]?.message?.content ?? result.content ?? result.text;
      if (typeof text !== 'string') throw new Error('生成响应缺少文本');
      return text;
    } finally { controllers.delete(ac); }
  }
  function generate(config = {}) {
    const messages = preset.buildChatMessages({ userText: config.user_input ?? '' });
    return generateRaw({ messages, ...config });
  }
  function stopAllGeneration() {
    const current = [...activeControllers];
    if (!current.length && !controllers.size) return Promise.resolve();
    const callbacks = [...new Set(activeStopCallbacks.values())];
    for (const ac of controllers) ac.abort();
    for (const ac of current) ac.abort();
    controllers.clear();
    clearActiveController();
    return callbacks.length ? Promise.all(callbacks.map(fn => fn())) : eventEmit(tavern_events.GENERATION_STOPPED);
  }
  const substituteMacros = (...args) => window.天青_tavernMacros.substitute(...args);
  async function slash(api, line) {
    let pipe = '';
    let sent = false;
    for (const part of line.split('|')) {
      const match = part.trim().match(/^\/(\w+)\s*([\s\S]*)$/);
      if (!match) throw new SyntaxError('命令格式错误：' + part);
      const cmd = match[1], arg = substituteMacros(match[2].replace(/\{\{pipe\}\}/gi, () => pipe));
      const [, key, tail] = arg.match(/^(?:key=)?([^\s]+)\s*([\s\S]*)$/) || [];
      const val = tail || pipe;
      switch (cmd) {
        case 'echo': case 'toast': pipe = arg || pipe; window.toastr.info(pipe); break;
        case 'pass': pipe = arg || pipe; break;
        case 'input': case 'setinput': case 'send': case 'trigger': {
          if (cmd === 'trigger' && sent) break;
          const input = document.querySelector('#choices.show .choices-manual__input, #stage-input, #free-input');
          pipe = arg || pipe || (cmd === 'trigger' ? input?.value : '') || '';
          if (!input && cmd !== 'send') throw new Error('舞台自由输入框未打开');
          if (input) {
            input.value = pipe;
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
          sent = false;
          if (cmd === 'input' || cmd === 'setinput') break;
          if (!pipe.trim()) throw new SyntaxError('发送内容不能为空');
          const button = input?.closest('.choices-manual')?.querySelector('.choices-manual__send');
          if (button) button.click();
          else await createChatMessages([{ role: 'user', message: pipe }]);
          sent = true;
          break;
        }
        case 'sys': case 'comment':
          pipe = arg || pipe;
          await createChatMessages([{ role: 'system', message: pipe, is_hidden: cmd === 'comment' }]);
          break;
        case 'getvar': case 'setvar': case 'addvar': case 'delvar': case 'flushvar': {
          if (!key) throw new SyntaxError('缺少变量名');
          const old = api.getVar(key) ?? '';
          if (cmd === 'getvar') pipe = String(old);
          else if (cmd === 'delvar' || cmd === 'flushvar') { api.deleteVar(key); pipe = ''; }
          else {
            pipe = cmd === 'setvar' ? val : Number.isFinite(+old) && Number.isFinite(+val) ? String(+old + +val) : old + val;
            api.setVar(key, pipe);
          }
          break;
        }
        default: throw new SyntaxError('未知命令：' + cmd);
      }
    }
    return pipe;
  }
  const getInjectedPrompts = () => cloneDeep([...injections.values()]);
  function uninjectPrompts(ids) { for (const id of ids) injections.delete(id); }
  function consumeOneShotPrompts() {
    const once = getInjectedPrompts().filter(p => p.once);
    uninjectPrompts(once.map(p => p.id));
    return once;
  }
  const persona = () => window.天青_persona?.load() ?? {};
  const getCharData = () => window.天青_character?.load() ?? { name: current().importedMeta?.name || current().name };
  function getPreset(name = 'in_use') {
    if (name === 'in_use' || name === current().name) return current();
    const item = readStorage('tq_plus_preset', { items: [] }).items.find(p => p.name === name);
    if (!item) throw new RangeError('预设不存在：' + name);
    return item;
  }
  const bookKey = 'tq_plus_th_worldbooks';
  function books() { return new Map(readStorage(bookKey, [])); }
  function getWorldbook(name = current().name) {
    if (name === current().name) return current().worldbook;
    const entries = books().get(name);
    if (!entries) throw new RangeError('世界书不存在：' + name);
    return entries;
  }
  function createOrReplaceWorldbook(name, entries) {
    if (!name || !Array.isArray(entries)) throw new TypeError('世界书名称或条目无效');
    const p = current();
    if (name === p.name) { p.worldbook = entries; preset.save(p); }
    else localStorage.setItem(bookKey, JSON.stringify([...books().set(name, entries)]));
    return eventEmit(tavern_events.WORLDINFO_UPDATED, name);
  }
  const buttonEvent = (id, name) => 'tq_button:' + id + ':' + name;
  function makeApi(owner) {
    const script = () => scriptById(owner);
    const getScriptButtons = () => cloneDeep(runtimeButtons.get(owner) ?? script().button.buttons);
    function replaceScriptButtons(buttons) {
      if (!Array.isArray(buttons) || buttons.some(b => !b.name)) throw new TypeError('按钮列表无效');
      runtimeButtons.set(owner, cloneDeep(buttons));
      notifyUi();
    }
    const api = {
      ...variableApi(owner), tavern_events, eventEmit,
      eventOn: (e, fn) => listen(owner, e, fn), eventOnce: (e, fn) => listen(owner, e, fn, 'once'),
      eventMakeFirst: (e, fn) => listen(owner, e, fn, 'first'), eventMakeLast: (e, fn) => listen(owner, e, fn, 'last'),
      eventRemoveListener: (e, fn) => removeListeners(owner, e, fn),
      eventClearEvent: e => removeListeners(owner, e), eventClearListener: fn => removeListeners(owner, null, fn),
      eventClearAll: () => removeListeners(owner),
      getChatMessages, setChatMessages, createChatMessages, deleteChatMessages, rotateChatMessages,
      getCurrentMessageId: lastId, getLastMessageId: lastId, generate, generateRaw, stopAllGeneration,
      substituteMacros, substitudeMacros: substituteMacros, triggerSlash: line => slash(api, line),
      triggerSlashWithResult: async line => ({ pipe: await slash(api, line) }),
      injectPrompts(prompts, opts = {}) {
        if (prompts.some(p => !p.id || typeof p.content !== 'string')) throw new TypeError('提示词缺少 id 或 content');
        for (const p of prompts) injections.set(p.id, { ...p, ownerId: owner, once: opts.once ?? p.once ?? false });
        return { uninject: () => uninjectPrompts(prompts.map(p => p.id)) };
      },
      uninjectPrompts, getInjectedPrompts, consumeOneShotPrompts,
      getWorldbookNames: () => [...new Set([current().name, ...books().keys()])],
      getWorldbook, createOrReplaceWorldbook,
      replaceWorldbook(name, entries) { getWorldbook(name); return createOrReplaceWorldbook(name, entries); },
      getPresetNames: () => preset.listPresets().map(p => p.name), getPreset,
      loadPreset(name) { preset.switchPreset(getPreset(name).id); syncPreset(); return eventEmit(tavern_events.PRESET_CHANGED, name); },
      getLoadedPresetName: () => current().name, getCharData, getCharacterNames: () => [getCharData().name],
      getPersonaName: () => persona().name || 'User', getPersonaDescription: () => persona().description || '',
      formatAsTavernRegexedString: (text, source, destination, opts = {}) => window.天青_regex.runScripts(text, null, {
        placement: ({ user_input: 1, ai_output: 2, world_info: 5 })[source] ?? source,
        isPrompt: destination === 'prompt', isMarkdown: destination === 'display', evaluateMacros: true, ...opts
      }),
      getTavernRegexes: () => current().regexScripts, isCharacterTavernRegexesEnabled: () => current().regexScripts.some(r => !r.disabled),
      getTavernHelperVersion: () => '4.13.2-larimar', getScriptId: () => owner,
      getScriptName: () => script().name, getScriptInfo: () => script().info,
      getScriptTrees: (opt = {}) => opt.type === 'global' ? getGlobalScripts() : opt.type === 'preset' ? getPresetScripts() : [...getGlobalScripts(), ...getPresetScripts()],
      getScriptButtons, replaceScriptButtons,
      appendInexistentScriptButtons(buttons) {
        const list = getScriptButtons();
        for (const b of buttons) if (!list.some(x => x.name === b.name)) list.push(b);
        replaceScriptButtons(list);
      },
      getButtonEvent: name => buttonEvent(owner, name), reloadIframe: () => reloadScript(owner)
    };
    return api;
  }
  function silly(api) {
    return { getContext: () => ({
      chat: getChatMessages().map(m => ({ ...m, mes: m.message, is_user: m.role === 'user', is_system: m.role === 'system' })),
      name1: api.getPersonaName(), name2: getCharData().name, characters: [getCharData()], characterId: 0,
      eventTypes: tavern_events, eventSource: { on: api.eventOn, once: api.eventOnce, removeListener: api.eventRemoveListener, emit: eventEmit },
      substituteParams: substituteMacros, generate, stopGeneration: stopAllGeneration
    }) };
  }

  const isEnabled = () => readStorage(ENABLED_KEY, true);
  function getAllEffectiveScripts() {
    if (!isEnabled()) return [];
    return [getGlobalScripts(), getPresetScripts()].flatMap((tree, i) =>
      flatten(tree, true).map(s => ({ ...s, source: i ? 'preset' : 'global' })));
  }
  function unmount(id) {
    const { frame } = runtimes.get(id);
    const win = frame.contentWindow;
    try {
      for (const type of ['pagehide', 'beforeunload']) win.dispatchEvent(new win.Event(type));
      if (win.__antiTruncationEngine && window.__antiTruncationEngine === win.__antiTruncationEngine)
        delete window.__antiTruncationEngine;
    } finally {
      frame.remove();
      runtimes.delete(id);
      removeListeners(id);
      runtimeButtons.delete(id);
      schemas.delete(id);
      for (const [key, p] of injections) if (p.ownerId === id) injections.delete(key);
    }
  }
  function mount(script) {
    let root = doc.getElementById('tq-th-iframes');
    if (!root) {
      root = doc.createElement('div');
      root.id = 'tq-th-iframes';
      root.hidden = true;
      doc.body.appendChild(root);
    }
    const frame = doc.createElement('iframe'), id = script.id;
    frame.dataset.scriptId = id;
    root.appendChild(frame);
    const win = frame.contentWindow, api = makeApi(id), dollar = createDollar(win);
    runtimes.set(id, { frame, script });
    win.addEventListener('error', e => record('error', e.error?.stack || e.message, id));
    win.addEventListener('unhandledrejection', e => record('error', e.reason, id));
    Object.assign(win, api, { TavernHelper: api, SillyTavern: silly(api), toastr: window.toastr,
      _: window._, $: dollar, jQuery: dollar });
    const node = win.document.createElement('script');
    node.textContent = script.content;
    win.document.body.appendChild(node);
  }
  function sync(filter) {
    if (!doc?.body) return;
    const next = getAllEffectiveScripts();
    if (new Set(next.map(s => s.id)).size !== next.length) throw new Error('启用的脚本 ID 重复');
    for (const [id, r] of [...runtimes].reverse()) if (filter(r.script)) unmount(id);
    for (const script of next.filter(filter)) {
      try { mount(script); }
      catch (e) {
        if (runtimes.has(script.id)) unmount(script.id);
        record('error', e.stack || e, script.id);
      }
    }
    notifyUi();
  }
  const syncAll = () => sync(() => true);
  const syncPreset = () => sync(s => s.source === 'preset');
  const reloadScript = id => sync(s => s.id === id);
  function getRuntimeState() {
    return [...runtimes.values()].map(({script: s}) => ({
      id: s.id, name: s.name, source: s.source, buttons: cloneDeep(runtimeButtons.get(s.id) ?? s.button.buttons)
    }));
  }
  function importScriptsFromJson(json) {
    const raw = typeof json === 'string' ? JSON.parse(json) : json;
    const list = raw.extensions?.tavern_helper?.scripts ?? raw.tavernHelper?.scripts ?? (raw.type === 'folder' ? [raw] : raw.scripts ?? raw);
    return (Array.isArray(list) ? list : [list]).map(preset.normalizeHelperScript);
  }
  const TavernHelper = makeApi('');
  window.TavernHelper = TavernHelper;
  window.SillyTavern = silly(TavernHelper);
  Object.assign(window, TavernHelper);
  window.天青_tavernHelper = {
    ...TavernHelper, TavernHelper, isEnabled, setEnabled(b) {
      if (typeof b !== 'boolean') throw new TypeError('开关必须为布尔值');
      localStorage.setItem(ENABLED_KEY, String(b));
      syncAll();
    },
    getGlobalScripts, saveGlobalScripts, getPresetScripts, savePresetScripts, getAllEffectiveScripts,
    getRuntimeState, getLogs: () => cloneDeep(logs), clearLogs() { logs.length = 0; notifyUi(); },
    syncAll, syncPreset, reloadAll: syncAll, reloadScript,
    triggerScriptButton: (id, name) => eventEmit(buttonEvent(id, name)),
    importScriptsFromJson, exportScriptsToJson: list => JSON.stringify(list, null, 2),
    registerBackendGenerateHandler(fn) { backendGenerateHandler = callable(fn); },
    installBaseFetchHook, hasExternalFetchHook, setActiveAbortController, setActiveController, clearActiveController,
    notifyChatChanged: (...args) => eventEmit(tavern_events.CHAT_CHANGED, ...args),
    subscribeUi(fn) { uiListeners.add(callable(fn)); return () => uiListeners.delete(fn); }
  };
  if (doc?.readyState === 'loading') doc.addEventListener('DOMContentLoaded', syncAll, { once: true });
  else if (doc) setTimeout(syncAll, 0);
})();
