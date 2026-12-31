// 主线与手机 APP 共用游戏时间线。只读当前存档，删除和回退不需要维护额外日志。
(function () {
  'use strict';
  const settingsKey = 'tq_plus_memory';
  function loadSettings() {
    let data;
    try { data = JSON.parse(localStorage.getItem(settingsKey)); } catch (_) {}
    const rounds = (n, fallback) => Number.isInteger(n) && n >= 0 && n <= 100 ? n : fallback;
    return { summarize: data?.summarize !== false, main: rounds(data?.main, 5), phone: rounds(data?.phone, 1) };
  }
  function saveSettings(settings) {
    localStorage.setItem(settingsKey, JSON.stringify(settings));
  }
  const pad = n => String(n).padStart(2, '0');
  function minute(t) {
    if (!t || !(+t.day >= 1) || !(+t.h >= 0 && +t.h < 24 && +t.m >= 0 && +t.m < 60)) return null;
    return +t.day * 1440 + +t.h * 60 + +t.m;
  }
  function label(n) {
    return n == null ? '时间未知' : `第${Math.floor(n / 1440)}天 ${pad(Math.floor(n / 60) % 24)}:${pad(n % 60)}`;
  }
  function tweetTime(post) {
    const full = post.timeFull || '';
    const day = full.match(/第(\d+)天/);
    const time = full.match(/(上午|下午)?\s*(\d{1,2}):(\d{2})/);
    if (!day || !time) return null;
    const h = time[1] ? +time[2] % 12 + (time[1] === '下午' ? 12 : 0) : +time[2];
    return minute({ day: day[1], h, m: time[3] });
  }
  // 旧主线只保存了现实时间 at。按顺序读取变量命令，不执行、不改游戏状态。
  function storyClock(msg, previous) {
    if (minute(msg.gameTime) != null) return msg.gameTime;
    const clock = { ...previous };
    const block = String(msg.content).match(/<summernight_variables\b[^>]*>([\s\S]*?)<\/summernight_variables>/i);
    const commands = block && window.天青_variable_commands?.parseStatements(block[1]);
    for (const {path, cmd, value} of commands || []) {
      const key = path.replace(/^stat_data\./, '');
      if (key === '时间.天数') clock.day = cmd === 'add' ? +clock.day + +value : +value;
      if (key === '时间.具体时间' && Array.isArray(value)) [clock.h, clock.m] = value;
    }
    return clock;
  }
  function collect(route, {chatId, history: supplied, userText = '', phoneOnly = false}) {
    if (!['main', 'line', 'twitter', 'twitch'].includes(route)) throw new TypeError('未知记忆路由：' + route);
    const records = [], times = [];
    const history = supplied ?? window.天青_save?.load().messages ?? [];
    const end = window.天青_phone?.getCurrentMainAsstIndex() ?? history.length - 1;
    function add(time, index, source, body) {
      if (!body || index > end) return;
      const at = time ?? times[index] ?? null;
      records.push({ at: at ?? -1, index: index ?? -1, seq: records.length,
        text: `[${label(at)}] [${source}] ${body}` });
    }
    const builder = window.天青_prompt_builder;
    // 只按有效主线回复计轮，手机事件不占名额；混排之前选择正文或快照。
    const cfg = loadSettings();
    const keep = cfg.summarize ? (route === 'main' ? cfg.main : cfg.phone) : Infinity;
    let firstFull = history.length;
    for (let i = history.length - 1, left = keep; i >= 0 && left > 0; i--) {
      const msg = history[i];
      if (msg?.role !== 'assistant' || !(msg.content || '').trim() || (msg.memoryIndex ?? i) > end) continue;
      firstFull = i;
      left--;
    }
    let clock = {};
    history.forEach((msg, i) => {
      if (msg?.role !== 'assistant') return;
      clock = storyClock(msg, clock);
      const index = msg.memoryIndex ?? i;
      times[index] = minute(clock);
      if (phoneOnly || route !== 'main') return;
      const action = history[i - 1]?.role === 'user' ? history[i - 1].content : '';
      const full = i >= firstFull;
      const story = full ? builder.extractMainTurnFull(msg.content) : builder.extractMainTurnSummary(msg.content);
      add(times[index], index, full ? '主线' : '主线摘要', [action && '玩家：' + action, story].filter(Boolean).join('\n'));
    });
    const twitter = window.天青_phone_twitter?.loadStore();
    for (const post of (twitter?.tweets || []).slice().reverse()) {
      if (!post || post.mainMsgIndex > end) continue;
      const at = minute(post.gameTime) ?? tweetTime(post);
      const author = post.handle || post.name;
      add(at, post.mainMsgIndex, '公开推文·全网可见', `@${author}：${post.text || ''}${post.photoId ? ' [图片]' : ''}`);
      for (const c of post.comments || []) {
        if (!c?.text) continue;
        add(minute(c.gameTime) ?? times[c.mainMsgIndex] ?? at, c.mainMsgIndex ?? post.mainMsgIndex,
          '公开评论·全网可见', `@${c.handle || c.name} 回复 @${author}：${c.text}`);
      }
    }
    for (const live of window.天青_phone_twitch?.memorySessions?.() || []) {
      const at = minute(live.gameTime);
      add(at, live.index, '公开直播·公开可见', [live.title, live.form, live.bg, ...live.lines].filter(Boolean).join('\n'));
      for (const [index, kind, name, text, stamp] of live.events) {
        const payload = kind === 'Twitch 弹幕' ? `[弹幕|${name}|${text}]` : `[SC|${name}|${kind.split('¥')[1]}|${text}]`;
        if (route === 'main' && userText.includes(payload)) continue;
        add(minute(stamp) ?? times[index] ?? at, index, kind + '·公开可见', `${name}：${text}`);
      }
    }
    if (route === 'main' || route === 'line') {
      const line = window.天青_phone_line;
      const id = route === 'line' ? (chatId || 'tianqing') : 'tianqing';
      const chat = line?.loadStore().chats[id];
      if (chat && chat.type !== 'group') {
        const contact = id === 'tianqing' ? '天青' : (chat.name || id);
        for (const msg of chat.messages || []) {
          if (msg) add(minute(msg), msg.mainMsgIndex, 'LINE私聊·仅制作人与' + contact + '双方知晓', line.formatDmRecentLine(msg, chat));
        }
      }
    }
    records.sort((a,b) => b.at - a.at || b.index - a.index || b.seq - a.seq);
    return records.map(r => r.text);
  }

  function inject(messages, route, opts = {}) {
    const cfg = window.天青_api?.resolveConfig(route) || {};
    const limit = Number(cfg.contextLength) || 200000;
    const count = m => window.天青_tokens?.countMessage(m, cfg.model) ?? (4 + Math.ceil(m.content.length / 2));
    const slot = route === 'line' ? /\{\{\s*line_recent_message\s*\}\}/ : /(?!)/;
    const users = messages.filter(m => m.role === 'user');
    const target = messages[opts.targetIndex] || users.find(m => slot.test(m.content)) || users[users.length - 1];
    if (!target) return messages;
    const template = target.content;
    for (const msg of users) msg.content = msg.content.replace(new RegExp(slot, 'g'), '');
    const fixed = messages.reduce((n,m) => n + (m === target ? 0 : count(m)), 0);
    const rows = collect(route, opts);
    function render(n) {
      const block = n ? '[记忆时间线 · 新到旧]\n' + rows.slice(0, n).join('\n') : '';
      let used = false;
      target.content = slot.test(template) ? template.replace(new RegExp(slot, 'g'), () => {
        if (used) return '';
        used = true;
        return block;
      }) : (block ? block + '\n\n' : '') + template;
      return fixed + count(target) <= limit;
    }
    // 整条保留，二分查找预算内最长的新到旧前缀。固定任务始终保留。
    if (!render(0)) throw new Error(`${route} 预设和任务已超出上下文限制，请调大对应端点的上下文长度`);
    if (!rows.length) return messages;
    let lo = 0, hi = 1;
    while (hi <= rows.length && render(hi)) {
      lo = hi;
      if (lo === rows.length) return messages;
      hi = Math.min(rows.length, hi * 2);
    }
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (render(mid)) lo = mid;
      else hi = mid;
    }
    render(lo);
    return messages;
  }
  function buildPhoneOnlyMemoryBlock(maxTokens) {
    if (!Number.isFinite(maxTokens) || maxTokens < 0) throw new RangeError('手机记忆预算无效');
    const model = window.天青_api.resolveConfig('main').model;
    let block = '';
    for (const text of collect('main', { phoneOnly: true })) {
      const next = (block || '[手机互动记忆]') + '\n' + text;
      if (window.天青_tokens.countMessage({ role: 'system', content: next }, model) > maxTokens) break;
      block = next;
    }
    return block;
  }
  window.天青_memory = { buildPhoneOnlyMemoryBlock, inject, loadSettings, saveSettings };
})();
