/** 酒馆宏解释器；未知宏留给项目原有宏引擎。对外：window.天青_tavernMacros */
(function () {
  var memory = { chat: Object.create(null), global: Object.create(null), preset: Object.create(null) };

  function valueString(value) {
    if (value == null) return '';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }

  function variables(type) {
    var helper = window.天青_tavernHelper;
    return helper && helper.getVariables ? helper.getVariables({ type: type }) : memory[type];
  }

  function write(type, name, value, remove) {
    if (!name) throw new TypeError('酒馆变量名不能为空');
    if (name === '__proto__' || name === 'constructor' || name === 'prototype') throw new TypeError('无效的酒馆变量名');
    var vars = variables(type);
    if (remove) delete vars[name];
    else Object.defineProperty(vars, name, { value: value, enumerable: true, configurable: true, writable: true });
    var helper = window.天青_tavernHelper;
    if (helper && helper.replaceVariables) helper.replaceVariables(vars, { type: type });
  }

  function read(type, name) {
    var vars = variables(type);
    var value = Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : undefined;
    if (value === undefined && type === 'chat') {
      var preset = variables('preset');
      value = Object.prototype.hasOwnProperty.call(preset, name) ? preset[name] : undefined;
    }
    return value;
  }

  function persona() {
    var p = window.天青_persona;
    return p && p.load ? p.load() : {};
  }

  function lastMessage(role) {
    var save = window.天青_save;
    var messages = save && save.load ? save.load().messages : [];
    for (var i = messages.length - 1; i >= 0; i--) {
      if (!role || messages[i].role === role) return messages[i].tavernRaw || messages[i].content || '';
    }
    return '';
  }

  function hash(text) {
    var result = 2166136261;
    for (var i = 0; i < text.length; i++) result = Math.imul(result ^ text.charCodeAt(i), 16777619);
    return result >>> 0;
  }

  function roll(arg, full) {
    var n;
    if (/^\d+$/.test(arg)) {
      n = Number(arg);
      if (!Number.isSafeInteger(n)) throw new RangeError('roll 上限必须是安全整数');
      return String(n <= 1 ? 1 : 1 + Math.floor(Math.random() * n));
    }
    var dice = /^(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?$/i.exec(arg);
    if (!dice) return full;
    var count = Math.min(1000, dice[1] ? Number(dice[1]) : 1);
    var sides = Number(dice[2]);
    var delta = Number(dice[4] || 0) * (dice[3] === '-' ? -1 : 1);
    if (!Number.isSafeInteger(sides) || sides < 1 || !Number.isSafeInteger(delta) ||
      !Number.isSafeInteger(sides * count + Math.abs(delta))) throw new RangeError('无效的 roll 骰子范围');
    var total = delta;
    for (var i = 0; i < count; i++) total += 1 + Math.floor(Math.random() * sides);
    return String(total);
  }

  function substitute(text, options) {
    if (typeof text !== 'string' || text.indexOf('{{') === -1) return text;
    var opts = options || {};
    var limit = opts.maxDepth == null ? 8 : Number(opts.maxDepth);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('maxDepth 必须为 1..100 的整数');
    if (opts.nest === false) limit = 1;
    var seed = text + '::' + valueString(opts.scope) + '::' +
      (window.天青_preset && window.天青_preset.getActiveId ? window.天青_preset.getActiveId() : '');
    var out = text.replace(/\{\{\/\/[\s\S]*?\}\}/g, '');
    out = out.replace(/(?:[ \t]*\r?\n)*\{\{trim\}\}(?:[ \t]*\r?\n)*/gi, '');
    function expand(full, body) {
      var token = /^\s*([a-z][a-z0-9_]*)([\s\S]*)$/i.exec(body);
      if (!token) return full;
      var name = token[1].toLowerCase();
      var tail = token[2];
      var arg = tail.replace(/^\s*(?:::|:|\s)\s*/, '');
      var parts = arg.split('::');
      var key = (parts[0] || '').trim();
      var value = parts.slice(1).join('::');
      var result;
      switch (name) {
        case 'roll': result = roll(arg.trim(), full); break;
        case 'random':
        case 'pick':
          var choices = tail.indexOf('::') !== -1 ? parts : arg.split(',');
          result = choices[(name === 'pick' ? hash(seed + full) : Math.floor(Math.random() * choices.length)) % choices.length];
          break;
        case 'setvar': write('chat', key, value); result = ''; break;
        case 'getvar': result = read('chat', key); break;
        case 'setglobalvar': write('global', key, value); result = ''; break;
        case 'getglobalvar': result = read('global', key); break;
        case 'delvar':
        case 'flushvar': write('chat', key, undefined, true); result = ''; break;
        case 'addvar':
          var old = read('chat', key);
          var a = Number(old == null ? 0 : old);
          var b = Number(value);
          write('chat', key, isFinite(a) && isFinite(b) ? a + b : valueString(old) + value);
          result = '';
          break;
        case 'incvar':
        case 'decvar':
          var current = Number(read('chat', key) || 0);
          if (!isFinite(current)) throw new TypeError(name + ' 需要有限数值');
          result = current + (name === 'incvar' ? 1 : -1);
          write('chat', key, result);
          break;
        case 'user':
        case 'producer':
          var p = window.天青_persona;
          result = opts.user != null ? opts.user : (p && p.getName ? p.getName() : persona().name) || '制作人';
          break;
        case 'char': result = opts.char != null ? opts.char : '天青'; break;
        case 'persona': result = persona().description || ''; break;
        case 'lastmessage': result = opts.lastMessage != null ? opts.lastMessage : lastMessage(); break;
        case 'lastusermessage': result = opts.lastUserMessage != null ? opts.lastUserMessage : lastMessage('user'); break;
        case 'lastcharmessage': result = opts.lastCharMessage != null ? opts.lastCharMessage : lastMessage('assistant'); break;
        case 'lastmessageid': result = window.天青_save ? window.天青_save.load().messages.length - 1 : -1; break;
        case 'time': result = new Date().toLocaleTimeString(); break;
        case 'date': result = new Date().toLocaleDateString(); break;
        case 'weekday': result = new Date().toLocaleDateString(undefined, { weekday: 'long' }); break;
        case 'isotime': result = new Date().toTimeString().slice(0, 8); break;
        case 'isodate':
          var now = new Date();
          result = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
          break;
        case 'newline': result = '\n'; break;
        case 'trim':
        case 'noop': result = ''; break;
        default: return full;
      }
      result = valueString(result);
      return opts.escapeRegex ? result.replace(/[$.*+?^{}()|[\]\\]/g, '\\$&') : result;
    }
    for (var i = 0; i < limit; i++) {
      var next = out.replace(/\{\{((?:(?!\{\{|\}\})[\s\S])*)\}\}/g, expand);
      if (next === out) break;
      out = next;
    }
    return out;
  }

  window.天青_tavernMacros = { substitute: substitute };
})();
