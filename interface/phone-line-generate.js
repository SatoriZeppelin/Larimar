/**
 * LINE 私聊 · LLM 生成
 * 组装：预设 + 角色世界书 + 系统设置-手机-LINE 提示词
 * 对外：window.天青_phone_line_generate
 */
(function () {
  var generating = false;
  var STICKER_NAMES = null;
  var callGenId = 0;
  var callAbort = null;
  var pendingCallHook = null;

  function toast(msg) {
    if (window.天青_settings && window.天青_settings.toast) {
      window.天青_settings.toast(msg);
      return;
    }
    console.info('[LINE]', msg);
  }

  function appParseRaw(raw) {
    if (window.天青_hooks && typeof window.天青_hooks.stripHookBlock === 'function') {
      return window.天青_hooks.stripHookBlock(raw);
    }
    return raw;
  }

  async function dispatchSecondaryIfPrimary(raw, secondary) {
    if (secondary || !raw) return;
    if (!window.天青_hooks || typeof window.天青_hooks.dispatchSecondaryFromRaw !== 'function') return;
    try {
      await window.天青_hooks.dispatchSecondaryFromRaw(raw, 'line');
    } catch (e) {
      console.warn('[LINE] 二级钩子失败', e);
    }
  }

  function logPhoneAiReply(source, raw, summary, detail) {
    if (window.天青_chat && typeof window.天青_chat.logAiReply === 'function') {
      window.天青_chat.logAiReply(raw, null, {
        source: source,
        summary: summary || '',
        detail: detail,
      });
      return;
    }
    console.info('[SummerNight Plus] AI 回复 · ' + source + (summary ? ' · ' + summary : ''));
    console.log(String(raw == null ? '' : raw));
  }

  function stickerNameSet() {
    if (STICKER_NAMES) return STICKER_NAMES;
    var map = {};
    var stickers = window.天青_stickers && typeof window.天青_stickers === 'object' ? window.天青_stickers : {};
    Object.keys(stickers).forEach(function (k) {
      map[k] = true;
    });
    var api = window.天青_sticker_groups;
    if (api && api.getGroups) {
      (api.getGroups() || []).forEach(function (g) {
        (g.stickers || []).forEach(function (n) {
          map[n] = true;
        });
      });
    }
    STICKER_NAMES = map;
    return map;
  }

  function resolveUserName() {
    try {
      if (window.天青_persona && window.天青_persona.load) {
        var d = window.天青_persona.load();
        if (d && String(d.name || '').trim()) return String(d.name).trim();
      }
    } catch (e) {}
    var el = document.getElementById('cfg-user-name');
    if (el && String(el.value || '').trim()) return String(el.value).trim();
    return '制作人';
  }

  function getLineApi() {
    return window.天青_phone_line || null;
  }

  function pad2(n) {
    n = parseInt(n, 10);
    if (isNaN(n)) n = 0;
    return n < 10 ? '0' + n : String(n);
  }

  /** 当前游戏时间文案：第N天 星期X HH:MM */
  function formatGameTimeLabel() {
    var g = lineApiReadGame();
    var parts = ['第' + g.day + '天'];
    if (g.weekday) parts.push(g.weekday);
    parts.push(pad2(g.h) + ':' + pad2(g.m));
    return parts.join(' ');
  }

  /** 填充 LINE / 通话提示词占位符（仅私聊）；并确保带上当前游戏时间 */
  function fillLinePrompt(chat, opts) {
    opts = opts || {};
    var hookText = String(opts.hook || '').trim();
    var appId = opts.appId || 'line';
    var phoneSys = window.天青_settings_phone_sys;
    var tpl =
      phoneSys && typeof phoneSys.getPrompt === 'function' ? phoneSys.getPrompt(appId) : '';
    if (!tpl) {
      console.warn('[LINE] 未找到系统设置 · 手机 · ' + appId + ' 提示词');
      return '';
    }
    // 保留历史占位符，等预设、世界书和变量组装完毕再统一计费裁剪。
    var user = resolveUserName();
    var timeLabel = formatGameTimeLabel();
    var hasTimeMacro = /\{\{\s*(time|game_time|line_time)\s*\}\}/i.test(tpl);
    var out = String(tpl)
      .replace(/\{\{\s*user\s*\}\}/g, user)
      .replace(/\{\{\s*hook\s*\}\}/g, hookText)
      .replace(/\{\{\s*(time|game_time|line_time)\s*\}\}/gi, timeLabel);
    if (hookText && out.indexOf(hookText) < 0 && !/\{\{\s*hook\s*\}\}/.test(tpl)) {
      out = out.trim() + '\n\n[本回合钩子]\n' + hookText;
    }
    /* 模板未写时间宏时，自动前置当前游戏时间 */
    if (!hasTimeMacro) {
      out = '[当前游戏时间]\n' + timeLabel + '\n\n' + out.trim();
    }
    if (!opts.secondary && window.天青_hooks && typeof window.天青_hooks.appendPrimaryHookPrompt === 'function') {
      out = window.天青_hooks.appendPrimaryHookPrompt(out);
    }
    return out;
  }

  /**
   * 解析 <line_message> / <角色|内容|HH:MM>
   * @returns {Array<{name:string,text?:string,type?:string,sticker?:string,day:*,h:number,m:number,me:false}>}
   */
  function hashLinePhoto(str) {
    var h = 2166136261;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function parseLineMessage(raw, fallbackDay) {
    var text = String(raw == null ? '' : raw);
    var block = text.match(/<line_message\b[^>]*>([\s\S]*?)<\/line_message>/i);
    var body = block ? block[1] : text;
    var day = fallbackDay != null ? fallbackDay : 1;
    var stickers = stickerNameSet();
    var items = [];
    var re = /<\s*([^|>\n]+)\s*\|\s*([^|>\n]*?)\s*(?:\|\s*([^|>\n]*?))?\s*(?:\|\s*([^|>\n]*?))?\s*(?:\|\s*([^|>\n]*?))?\s*>/g;
    var m;
    while ((m = re.exec(body))) {
      var f1 = String(m[1] || '').trim();
      var f2 = String(m[2] || '').trim();
      var f3 = String(m[3] || '').trim();
      var f4 = String(m[4] || '').trim();
      var f5 = String(m[5] || '').trim();
      var f1Lower = f1.toLowerCase();
      if (f1Lower === 'line_calling' || f1Lower === '/line_calling') continue;

      if (f1Lower === 'line_photo' || f1Lower === 'photo') {
        var pWho = f2 || '天青';
        var pRatio = /^\d+\s*:\s*\d+$/.test(f3) ? f3.replace(/\s+/g, '') : '3:4';
        var pPrompt = /^\d+\s*:\s*\d+$/.test(f3) ? f4 : f3;
        var pTime = /^\d+\s*:\s*\d+$/.test(f3) ? f5 : f4;
        if (!pPrompt) continue;
        var ph = 0;
        var pmin = 0;
        var pDay = day;
        var ptm = String(pTime || '').match(/(\d{1,2})\s*:\s*(\d{1,2})/);
        if (ptm) {
          ph = Math.max(0, Math.min(23, parseInt(ptm[1], 10) || 0));
          pmin = Math.max(0, Math.min(59, parseInt(ptm[2], 10) || 0));
        } else {
          var pg = lineApiReadGame();
          ph = pg.h;
          pmin = pg.m;
          pDay = pg.day;
        }
        var photoId = 'line:' + hashLinePhoto(pWho + '|' + pRatio + '|' + pPrompt);
        items.push({
          me: false,
          name: pWho,
          type: 'photo',
          photoId: photoId,
          photoRatio: pRatio,
          photoPrompt: pPrompt,
          day: pDay,
          h: ph,
          m: pmin,
          sendStatus: 'sent',
        });
        continue;
      }

      var who = f1;
      var content = String(f2 || '')
        .replace(/#.*$/, '')
        .trim();
      var timeStr = f3;
      if (!who || !content) continue;
      var h = 0;
      var min = 0;
      var msgDay = day;
      var tm = timeStr.match(/(\d{1,2})\s*:\s*(\d{1,2})/);
      if (tm) {
        h = Math.max(0, Math.min(23, parseInt(tm[1], 10) || 0));
        min = Math.max(0, Math.min(59, parseInt(tm[2], 10) || 0));
      } else {
        var g = lineApiReadGame();
        h = g.h;
        min = g.m;
        msgDay = g.day;
      }
      if (stickers[content]) {
        items.push({
          me: false,
          name: who,
          type: 'sticker',
          sticker: content,
          day: msgDay,
          h: h,
          m: min,
          sendStatus: 'sent',
        });
      } else {
        items.push({
          me: false,
          name: who,
          text: content,
          day: msgDay,
          h: h,
          m: min,
          sendStatus: 'sent',
        });
      }
    }
    return items;
  }

  function hasLineCalling(raw) {
    return /<line_calling\b/i.test(String(raw == null ? '' : raw));
  }

  function scheduleIncomingCall(chatId, itemCount) {
    var delay = Math.max(0, (itemCount || 0) * 420) + 360;
    setTimeout(function () {
      var tools = window.天青_phone_line_tools;
      if (tools && typeof tools.isCallOpen === 'function' && tools.isCallOpen()) return;
      var lineApi = getLineApi();
      if (lineApi && typeof lineApi.offerIncomingCall === 'function') {
        lineApi.offerIncomingCall(chatId);
      }
    }, delay);
  }

  function formatCallDuration(sec) {
    sec = Math.max(0, parseInt(sec, 10) || 0);
    var min = Math.floor(sec / 60);
    var s = sec % 60;
    return min + ':' + pad2(s);
  }

  function parseDurationToken(s) {
    var t = String(s || '').trim();
    if (!t) return null;
    var hm = t.match(/^(\d{1,3})\s*[:：]\s*(\d{1,2})$/);
    if (hm) {
      var min = parseInt(hm[1], 10) || 0;
      var sec = Math.max(0, Math.min(59, parseInt(hm[2], 10) || 0));
      var total = min * 60 + sec;
      return { label: formatCallDuration(total), sec: total };
    }
    var cn = t.match(/^(\d{1,3})\s*分\s*(\d{1,2})\s*秒?$/);
    if (cn) {
      var min2 = parseInt(cn[1], 10) || 0;
      var sec2 = Math.max(0, Math.min(59, parseInt(cn[2], 10) || 0));
      var total2 = min2 * 60 + sec2;
      return { label: formatCallDuration(total2), sec: total2 };
    }
    var onlySec = t.match(/^(\d{1,4})\s*秒$/);
    if (onlySec) {
      var total3 = parseInt(onlySec[1], 10) || 0;
      return { label: formatCallDuration(total3), sec: total3 };
    }
    return null;
  }

  /**
   * 解析 <line_call>：<天青|表情|台词>
   * @returns {{msg: object, lines: Array}|null}
   */
  function parseLineCall(raw, fallbackDay) {
    var text = String(raw == null ? '' : raw);
    var block = text.match(/<line_call\b[^>]*>([\s\S]*?)<\/line_call>/i);
    var body = block ? block[1] : '';
    if (!body) return null;
    var day = fallbackDay != null ? fallbackDay : 1;
    var user = resolveUserName();
    var kind = '视频通话';
    var lines = [];
    var re = /<\s*([^|>\n]+)\s*\|\s*([^|>\n]*?)\s*(?:\|\s*([^|>\n]*?))?\s*>/g;
    var m;
    while ((m = re.exec(body))) {
      var who = String(m[1] || '').trim();
      var a = String(m[2] || '')
        .replace(/#.*$/, '')
        .trim();
      var b = String(m[3] || '')
        .replace(/#.*$/, '')
        .trim();
      var whoLower = who.toLowerCase();
      if (whoLower === 'call' || who === '语音通话' || who === '视频通话' || whoLower === 'line_call') {
        if (b) {
          if (a) kind = a;
        } else if (a && !parseDurationToken(a)) {
          kind = a;
        }
        continue;
      }
      if (!who) continue;
      var expr = '';
      var lineText = '';
      var looksTime = /^\d{1,2}:\d{2}$/.test(b);
      if (b && !looksTime) {
        expr = a;
        lineText = b;
      } else {
        lineText = a;
      }
      if (!lineText) continue;
      var isMe = who === '制作人' || who === user || who === '我';
      lines.push({
        name: isMe ? '制作人' : who,
        text: lineText,
        expr: expr,
        me: isMe,
      });
    }
    if (!lines.length) return null;
    var g = lineApiReadGame();
    var msg = {
      me: false,
      name: '天青',
      type: 'call',
      kind: kind || '视频通话',
      duration: '',
      durationSec: 0,
      lines: lines,
      text: kind || '视频通话',
      day: day,
      h: g.h,
      m: g.m,
      sendStatus: 'sent',
    };
    return { msg: msg, lines: lines };
  }

  function lineApiReadGame() {
    var lineApi = getLineApi();
    if (lineApi && typeof lineApi.readGameParts === 'function') return lineApi.readGameParts();
    return { day: 1, h: 16, m: 0 };
  }

  function appendInboundMessages(chatId, items, bindIndex) {
    var lineApi = getLineApi();
    if (!lineApi || !lineApi.appendInboundMessages) return;
    lineApi.appendInboundMessages(chatId, items, bindIndex);
    if (window.天青_t2i && window.天青_t2i.enqueue && Array.isArray(items)) {
      items.forEach(function (it) {
        if (it && it.type === 'photo' && it.photoId && it.photoPrompt) {
          window.天青_t2i.enqueue({
            id: it.photoId,
            scene: 'line',
            ratio: it.photoRatio || '3:4',
            prompt: it.photoPrompt,
            mainMsgIndex: typeof bindIndex === 'number' ? bindIndex : -1,
          });
        }
      });
    }
  }

  function getBindIndex() {
    if (window.天青_phone && typeof window.天青_phone.getCurrentMainAsstIndex === 'function') {
      return window.天青_phone.getCurrentMainAsstIndex();
    }
    if (window.天青_phone_line && typeof window.天青_phone_line.getCurrentMainAsstIndex === 'function') {
      return window.天青_phone_line.getCurrentMainAsstIndex();
    }
    return -1;
  }

  function bindIndexStillValid(bindIndex) {
    try {
      if (!window.天青_save || !window.天青_save.load) return false;
      var msgs = window.天青_save.load().messages || [];
      return !!(msgs[bindIndex] && msgs[bindIndex].role === 'assistant');
    } catch (e) {
      return false;
    }
  }

  /**
   * 私聊生成一轮回复
   * @param {string} chatId
   * @returns {Promise<{raw:string,items:Array}|null>}
   */
  async function generateDmReply(chatId) {
    if (!chatId) return null;
    if (generating) {
      console.warn('[LINE] 正在生成中，跳过重复请求');
      return null;
    }

    var lineApi = getLineApi();
    if (!lineApi || !lineApi.loadStore) {
      toast('LINE 模块未就绪');
      return null;
    }
    var store = lineApi.loadStore();
    var chat = store.chats && store.chats[chatId];
    if (!chat) {
      toast('找不到会话');
      return null;
    }
    if (chat.type === 'group') {
      console.warn('[LINE] generateDmReply：群聊暂不调用 LLM');
      return null;
    }
    if (!window.天青_prompt_builder || !window.天青_prompt_builder.buildLineChatMessages) {
      toast('提示词组装模块未加载');
      return null;
    }
    if (!window.天青_api || !window.天青_api.chat) {
      toast('API 未连接');
      return null;
    }

    var bindIndex = getBindIndex();
    var generationEpoch = window.天青_phone_line.getTimelineEpoch();
    var filled = fillLinePrompt(chat);
    if (!filled) {
      toast('LINE 提示词为空');
      return null;
    }

    generating = true;
    var result = null;
    try {
      var messages = window.天青_prompt_builder.buildLineChatMessages({
        linePrompt: filled,
        scanText: filled,
        chatId: chatId,
      });
      console.info('[LINE] 调用 LLM · messages=', messages.length);
      var raw = await window.天青_api.chat({ messages: messages, route: 'line' });
      if (window.天青_regex && window.天青_regex.applyAiOutput) {
        raw = window.天青_regex.applyAiOutput(raw);
      }
      var g = lineApiReadGame();
      var items = parseLineMessage(appParseRaw(raw), g.day);
      logPhoneAiReply('LINE', raw, 'items=' + items.length, items);
      if (generationEpoch !== window.天青_phone_line.getTimelineEpoch() || !bindIndexStillValid(bindIndex)) {
        console.info('[LINE] 主线已回退，丢弃本轮结果');
        result = { raw: raw, items: [], discarded: true };
        return result;
      }
      var api = window.天青_api;
      var calling = hasLineCalling(raw);
      if (
        !api ||
        !api.hasXmlPair ||
        !api.hasXmlPair(raw, 'line_message') ||
        (!items.length && !calling)
      ) {
        if (api && api.reportFormatError) {
          api.reportFormatError('LINE', '<line_message>…</line_message>', raw);
        }
        result = { raw: raw, items: [], formatError: true };
        return result;
      }
      /* 无时间戳时用游戏时间兜底 */
      items.forEach(function (it) {
        if (it.h == null || it.m == null) {
          it.h = g.h;
          it.m = g.m;
        }
        if (it.day == null) it.day = g.day;
      });
      appendInboundMessages(chatId, items, bindIndex);
      if (calling) scheduleIncomingCall(chatId, items.length);
      result = { raw: raw, items: items, calling: calling };
      return result;
    } catch (err) {
      console.error('[LINE] 生成失败', err);
      if (window.天青_settings && window.天青_settings.showError) {
        window.天青_settings.showError(err);
      } else {
        toast(String((err && err.message) || err || '生成失败'));
      }
      return null;
    } finally {
      generating = false;
      if (result && !result.discarded && !result.formatError) {
        await dispatchSecondaryIfPrimary(result.raw, false);
      }
    }
  }

  /**
   * 主线 <summernight_hook><line|…> 触发
   * 组装：预设 + 手机上下文 + 系统设置-手机-LINE 提示词（含钩子）
   * @param {string} chatId
   * @param {string} hookText
   * @param {{ secondary?: boolean }} [opts]
   */
  async function generateFromHook(chatId, hookText, opts) {
    opts = opts || {};
    var secondary = !!opts.secondary;
    if (!chatId || !String(hookText || '').trim()) return null;
    if (generating) {
      console.warn('[LINE] 正在生成中，跳过钩子');
      return null;
    }

    var lineApi = getLineApi();
    if (!lineApi || !lineApi.loadStore) {
      console.warn('[LINE] 钩子：LINE 模块未就绪');
      return null;
    }
    var store = lineApi.loadStore();
    var chat = store.chats && store.chats[chatId];
    if (!chat || chat.type === 'group') {
      console.warn('[LINE] 钩子：仅支持天青私聊');
      return null;
    }
    if (!window.天青_prompt_builder || !window.天青_prompt_builder.buildLineHookChatMessages) {
      console.warn('[LINE] 钩子：提示词组装模块未加载');
      return null;
    }
    if (!window.天青_api || !window.天青_api.chat) {
      console.warn('[LINE] 钩子：API 未连接');
      return null;
    }

    var bindIndex = getBindIndex();
    var generationEpoch = window.天青_phone_line.getTimelineEpoch();

    if (window.天青_tokens && window.天青_tokens.ensureReady) {
      try {
        var model =
          window.天青_api && window.天青_api.resolveConfig
            ? window.天青_api.resolveConfig('line').model
            : window.天青_api && window.天青_api.loadConfig
              ? window.天青_api.loadConfig().model
              : '';
        await window.天青_tokens.ensureReady(model);
      } catch (e) {
        console.warn('[LINE] 钩子：tokenizer 预加载失败', e);
      }
    }

    var filled = fillLinePrompt(chat, { hook: hookText, secondary: secondary });
    if (!filled) {
      console.warn('[LINE] 钩子：LINE 提示词为空');
      return null;
    }

    generating = true;
    var result = null;
    try {
      var messages = window.天青_prompt_builder.buildLineHookChatMessages({
        linePrompt: filled,
        chatId: chatId,
      });
      console.info(
        '[LINE] ' + (secondary ? '二级' : '') + '钩子调用 LLM · messages=',
        messages.length,
        '· hook=',
        hookText.slice(0, 80),
      );
      var raw = await window.天青_api.chat({ messages: messages, route: 'line' });
      if (window.天青_regex && window.天青_regex.applyAiOutput) {
        raw = window.天青_regex.applyAiOutput(raw);
      }
      var g = lineApiReadGame();
      var items = parseLineMessage(appParseRaw(raw), g.day);
      logPhoneAiReply(secondary ? 'LINE 二级钩子' : 'LINE 钩子', raw, 'items=' + items.length, items);
      if (generationEpoch !== window.天青_phone_line.getTimelineEpoch() || !bindIndexStillValid(bindIndex)) {
        console.info('[LINE] 钩子：主线已回退，丢弃本轮结果');
        result = { raw: raw, items: [], discarded: true };
        return result;
      }
      var api = window.天青_api;
      var calling = hasLineCalling(raw);
      if (
        !api ||
        !api.hasXmlPair ||
        !api.hasXmlPair(raw, 'line_message') ||
        (!items.length && !calling)
      ) {
        if (api && api.reportFormatError) {
          api.reportFormatError('LINE', '<line_message>…</line_message>', raw);
        }
        result = { raw: raw, items: [], formatError: true };
        return result;
      }
      items.forEach(function (it) {
        if (it.h == null || it.m == null) {
          it.h = g.h;
          it.m = g.m;
        }
        if (it.day == null) it.day = g.day;
      });
      appendInboundMessages(chatId, items, bindIndex);
      if (calling) scheduleIncomingCall(chatId, items.length);
      result = { raw: raw, items: items, calling: calling };
      return result;
    } catch (err) {
      console.error('[LINE] 钩子生成失败', err);
      if (window.天青_settings && window.天青_settings.showError) {
        window.天青_settings.showError(err);
      }
      return null;
    } finally {
      generating = false;
      if (result && !result.discarded && !result.formatError) {
        await dispatchSecondaryIfPrimary(result.raw, secondary);
      }
    }
  }

  function isAbortError(err) {
    var api = window.天青_api;
    if (api && typeof api.isAbortError === 'function') return api.isAbortError(err);
    if (!err) return false;
    if (err.name === 'AbortError') return true;
    return /aborted|The user aborted a request/i.test(String((err && err.message) || err || ''));
  }

  function isCallStale(genId, ac) {
    if (genId !== callGenId) return true;
    if (ac && ac.signal && ac.signal.aborted) return true;
    return false;
  }

  function setPendingCallHook(hookText, secondary) {
    pendingCallHook = {
      text: String(hookText || '').trim(),
      secondary: !!secondary,
    };
  }

  function takePendingCallHook() {
    var next = pendingCallHook;
    pendingCallHook = null;
    return next;
  }

  function clearPendingCallHook() {
    pendingCallHook = null;
  }

  function cancelCallGenerate() {
    callGenId += 1;
    if (callAbort) {
      try {
        callAbort.abort();
      } catch (e) {}
      callAbort = null;
      generating = false;
    }
  }

  /**
   * 私聊通话：生成微信格式语音通话
   * @param {string} chatId
   * @returns {Promise<{raw:string,items:Array,cancelled?:boolean}|null>}
   */
  async function generateCall(chatId) {
    if (!chatId) return null;
    if (generating && !callAbort) {
      console.warn('[LINE] 正在生成中，跳过通话');
      toast('正在生成中，请稍后再拨');
      return null;
    }
    cancelCallGenerate();

    var pending = takePendingCallHook();
    var hookText = pending && pending.text ? pending.text : '';
    var secondary = !!(pending && pending.secondary);

    var lineApi = getLineApi();
    if (!lineApi || !lineApi.loadStore) {
      toast('LINE 模块未就绪');
      return null;
    }
    var store = lineApi.loadStore();
    var chat = store.chats && store.chats[chatId];
    if (!chat) {
      toast('找不到会话');
      return null;
    }
    if (chat.type === 'group') {
      console.warn('[LINE] generateCall：仅支持天青私聊');
      return null;
    }
    if (!window.天青_prompt_builder || !window.天青_prompt_builder.buildLineChatMessages) {
      toast('提示词组装模块未加载');
      return null;
    }
    if (!window.天青_api || !window.天青_api.chat) {
      toast('API 未连接');
      return null;
    }

    var bindIndex = getBindIndex();
    var generationEpoch = window.天青_phone_line.getTimelineEpoch();
    var filled = fillLinePrompt(chat, { appId: 'call', hook: hookText, secondary: secondary });
    if (!filled) {
      toast('LINE 通话提示词为空');
      return null;
    }

    var ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var genId = ++callGenId;
    callAbort = ac;
    generating = true;
    var result = null;
    try {
      var messages = window.天青_prompt_builder.buildLineChatMessages({
        linePrompt: filled,
        scanText: filled,
        chatId: chatId,
      });
      console.info('[LINE] 通话连接 · messages=', messages.length);
      var raw = await window.天青_api.chat({
        messages: messages,
        route: 'line',
        signal: ac && ac.signal,
      });
      if (isCallStale(genId, ac)) {
        result = { raw: '', items: [], cancelled: true };
        return result;
      }
      if (window.天青_regex && window.天青_regex.applyAiOutput) {
        raw = window.天青_regex.applyAiOutput(raw);
      }
      var g = lineApiReadGame();
      var parsed = parseLineCall(appParseRaw(raw), g.day);
      logPhoneAiReply('LINE 通话', raw, parsed ? 'ok' : 'parse fail', parsed && parsed.lines);
      if (isCallStale(genId, ac)) {
        result = { raw: '', items: [], cancelled: true };
        return result;
      }
      if (generationEpoch !== window.天青_phone_line.getTimelineEpoch() || (bindIndex >= 0 && !bindIndexStillValid(bindIndex))) {
        console.info('[LINE] 通话：主线已回退，丢弃本轮结果');
        result = { raw: raw, items: [], discarded: true };
        return result;
      }
      var api = window.天青_api;
      if (!api || !api.hasXmlPair || !api.hasXmlPair(raw, 'line_call') || !parsed) {
        if (api && api.reportFormatError) {
          api.reportFormatError('LINE 通话', '<line_call>…</line_call>', raw);
        }
        result = { raw: raw, items: [], formatError: true };
        return result;
      }
      parsed.msg.name = chat.name || '天青';
      parsed.msg.day = g.day;
      parsed.msg.h = g.h;
      parsed.msg.m = g.m;
      if (isCallStale(genId, ac)) {
        result = { raw: '', items: [], cancelled: true };
        return result;
      }
      if (lineApi.pushInboundMessage) {
        lineApi.pushInboundMessage(chatId, parsed.msg, bindIndex);
      } else {
        appendInboundMessages(chatId, [parsed.msg], bindIndex);
      }
      result = { raw: raw, items: [parsed.msg] };
      return result;
    } catch (err) {
      if (isAbortError(err) || isCallStale(genId, ac)) {
        console.info('[LINE] 通话已取消');
        result = { raw: '', items: [], cancelled: true };
        return result;
      }
      console.error('[LINE] 通话生成失败', err);
      if (window.天青_settings && window.天青_settings.showError) {
        window.天青_settings.showError(err);
      } else {
        toast(String((err && err.message) || err || '通话生成失败'));
      }
      return null;
    } finally {
      if (callAbort === ac) callAbort = null;
      if (genId === callGenId) generating = false;
      if (result && !result.discarded && !result.formatError && !result.cancelled) {
        await dispatchSecondaryIfPrimary(result.raw, false);
      }
    }
  }

  function isGenerating() {
    return generating;
  }

  window.天青_phone_line_generate = {
    fillLinePrompt: fillLinePrompt,
    parseLineMessage: parseLineMessage,
    parseLineCall: parseLineCall,
    generateDmReply: generateDmReply,
    generateFromHook: generateFromHook,
    generateCall: generateCall,
    setPendingCallHook: setPendingCallHook,
    clearPendingCallHook: clearPendingCallHook,
    cancelCallGenerate: cancelCallGenerate,
    isGenerating: isGenerating,
  };
})();
