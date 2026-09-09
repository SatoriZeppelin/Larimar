/**
 * LINE 私聊 · 顶栏工具（查找 / 通话 / 日历 / 资料）
 * 对外：window.天青_phone_line_tools
 */
(function () {
  var ctx = null;
  var openOverlay = '';
  var searchScope = 'room'; /* room | all */
  var callPhase = 'idle'; /* idle | ringing | connected */
  var callDirection = ''; /* in | out */
  var callHadRecord = false;
  var callTimerId = null;
  var callTick = 0;
  var callLines = [];
  var callLineIdx = 0;

  var DEFAULT_PROFILE = {
    gender: '女',
    signature: 'ただ君に晴れ',
  };

  function $(id) {
    return document.getElementById(id);
  }

  function activeChat() {
    if (!ctx || !ctx.getActiveChatId) return null;
    var id = ctx.getActiveChatId();
    if (!id) return null;
    var store = ctx.loadStore();
    return store && store.chats ? store.chats[id] : null;
  }

  function profileOf(chat) {
    var p = (chat && chat.profile) || {};
    return {
      name: (chat && chat.name) || '天青',
      avatar: (chat && chat.avatar) || ctx.tqAvatar(),
      gender: p.gender || DEFAULT_PROFILE.gender,
      signature: p.signature || DEFAULT_PROFILE.signature,
    };
  }

  function msgText(m) {
    if (!m) return '';
    if (m.type === 'sticker') return '[表情] ' + (m.sticker || '');
    if (m.type === 'call') {
      var kind = (m.kind || '视频通话').trim() || '视频通话';
      var head = kind;
      var talk = (m.lines || [])
        .map(function (line) {
          if (!line || !line.text) return '';
          var n = line.me ? '制作人' : line.name || '';
          return n ? n + '：' + line.text : String(line.text);
        })
        .filter(Boolean)
        .join(' ');
      return talk ? head + ' ' + talk : head;
    }
    return m.text || '';
  }

  function stopCallTimer() {
    if (callTimerId) {
      clearInterval(callTimerId);
      callTimerId = null;
    }
  }

  function formatInCallClock(sec) {
    sec = Math.max(0, parseInt(sec, 10) || 0);
    var min = Math.floor(sec / 60);
    var s = sec % 60;
    return (min < 10 ? '0' + min : String(min)) + ':' + (s < 10 ? '0' + s : String(s));
  }

  function updateCallStatus(text) {
    ['tq-line-call-status', 'tq-line-call-gal-status'].forEach(function (id) {
      var el = $(id);
      if (el) el.textContent = text || '';
    });
  }

  function hideCallGal() {
    callLines = [];
    callLineIdx = 0;
    setCallGenerating(false);
    var callEl = $('tq-line-overlay-call');
    if (callEl) callEl.classList.remove('is-gal');
    var gal = $('tq-line-call-gal');
    if (gal) gal.hidden = true;
    var text = $('tq-line-call-gal-text');
    if (text) text.textContent = '';
    var sprite = $('tq-line-call-sprite');
    if (sprite) sprite.removeAttribute('src');
  }

  function resetCallUi() {
    stopCallTimer();
    callPhase = 'ringing';
    callTick = 0;
    hideCallGal();
    var callEl = $('tq-line-overlay-call');
    if (callEl) callEl.classList.remove('is-connected', 'is-ended', 'is-outgoing');
    updateCallStatus('正在呼叫…');
  }

  function setCallOverlayOpen(on) {
    var pages = document.querySelector('.tq-line__pages');
    if (pages) pages.classList.toggle('is-call-open', !!on);
  }

  function closeOverlay() {
    var leavingCall = openOverlay === 'call';
    var hangupInfo = null;
    if (leavingCall) {
      var chat = activeChat();
      hangupInfo = {
        incoming: callDirection === 'in',
        hadRecord: !!callHadRecord,
        phase: callPhase,
        chatId: chat && chat.id,
      };
    }
    stopCallTimer();
    callPhase = 'idle';
    callDirection = '';
    callHadRecord = false;
    var callEl = $('tq-line-overlay-call');
    if (callEl) callEl.classList.remove('is-connected', 'is-ended', 'is-outgoing', 'is-gal');
    hideCallGal();
    openOverlay = '';
    setCallOverlayOpen(false);
    document.querySelectorAll('.tq-line__overlay').forEach(function (el) {
      el.hidden = true;
    });
    if (hangupInfo && ctx && typeof ctx.onCallHangup === 'function') {
      ctx.onCallHangup(hangupInfo);
    }
  }

  function searchHint() {
    if (searchScope === 'all') return '输入关键字查找全部聊天记录';
    var chat = activeChat();
    return '输入关键字查找与 ' + ctx.esc((chat && chat.name) || '对方') + ' 的聊天';
  }

  function showOverlay(name, opts) {
    opts = opts || {};
    var nextScope = name === 'search-all' ? 'all' : 'room';
    if (name === 'search-all') name = 'search';
    if (name === 'profile') {
      var chat = activeChat();
      if (chat && chat.type === 'group') return;
    }
    closeOverlay();
    searchScope = nextScope;
    openOverlay = name;
    var el = $('tq-line-overlay-' + name);
    if (el) el.hidden = false;
    if (name === 'search') {
      var input = $('tq-line-search-input');
      var results = $('tq-line-search-results');
      if (input) {
        input.value = '';
        setTimeout(function () {
          input.focus({ preventScroll: true });
        }, 30);
      }
      if (results) {
        results.innerHTML = '<p class="tq-line__tool-hint">' + searchHint() + '</p>';
      }
    }
    if (name === 'calendar') renderCalendar();
    if (name === 'profile') renderProfile();
    if (name === 'call') {
      resetCallUi();
      renderCall();
      setCallOverlayOpen(true);
      if (opts.incoming) startIncomingCall();
      else startOutgoingCall();
    }
  }

  function scrollToMsg(index) {
    var msgs = $('tq-line-msgs');
    if (!msgs) return;
    var node = msgs.querySelector('[data-msg-i="' + index + '"]');
    if (!node) return;
    node.classList.add('is-highlight');
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(function () {
      node.classList.remove('is-highlight');
    }, 1600);
  }

  function firstMsgIndexOnDay(chat, day) {
    var list = (chat && chat.messages) || [];
    for (var i = 0; i < list.length; i++) {
      if (String(ctx.msgStamp(list[i]).day) === String(day)) return i;
    }
    return -1;
  }

  function daysWithMessages(chat) {
    var map = {};
    (chat && chat.messages ? chat.messages : []).forEach(function (m) {
      map[String(ctx.msgStamp(m).day)] = true;
    });
    return Object.keys(map)
      .map(function (d) {
        return parseInt(d, 10);
      })
      .filter(function (d) {
        return !isNaN(d);
      })
      .sort(function (a, b) {
        return a - b;
      });
  }

  function allChats() {
    var store = ctx && ctx.loadStore ? ctx.loadStore() : null;
    var chats = store && store.chats ? store.chats : {};
    var ids = ['tianqing', 'group'].filter(function (id) {
      return !!chats[id];
    });
    Object.keys(chats).forEach(function (id) {
      if (ids.indexOf(id) < 0) ids.push(id);
    });
    return ids
      .map(function (id) {
        return chats[id];
      })
      .filter(Boolean);
  }

  function chatsToSearch() {
    if (searchScope === 'all') return allChats();
    var chat = activeChat();
    return chat ? [chat] : [];
  }

  function runSearch(keyword) {
    var box = $('tq-line-search-results');
    if (!box) return;
    var chats = chatsToSearch();
    if (!chats.length) {
      box.innerHTML = '<p class="tq-line__tool-empty">暂无聊天记录</p>';
      return;
    }
    var q = String(keyword || '').trim().toLowerCase();
    if (!q) {
      box.innerHTML = '<p class="tq-line__tool-hint">' + searchHint() + '</p>';
      return;
    }
    var hits = [];
    chats.forEach(function (chat) {
      (chat.messages || []).forEach(function (m, i) {
        var preview = msgText(m);
        if (String(preview).toLowerCase().indexOf(q) >= 0) {
          hits.push({ chat: chat, i: i, m: m, preview: preview });
        }
      });
    });
    if (!hits.length) {
      box.innerHTML = '<p class="tq-line__tool-empty">没有找到相关消息</p>';
      return;
    }
    var showChatName = searchScope === 'all' || chats.length > 1;
    box.innerHTML = hits
      .map(function (hit) {
        var stamp = ctx.msgStamp(hit.m);
        var who = hit.m.me ? '你' : hit.m.name || hit.chat.name;
        var meta = showChatName
          ? ctx.esc(hit.chat.name) + ' · ' + ctx.esc(who) + ' · 第' + stamp.day + '天 ' + ctx.esc(ctx.formatClock(hit.m))
          : ctx.esc(who) + ' · 第' + stamp.day + '天 ' + ctx.esc(ctx.formatClock(hit.m));
        return (
          '<button type="button" class="tq-line__search-hit" data-line-search-chat="' +
          ctx.esc(hit.chat.id) +
          '" data-line-search-hit="' +
          hit.i +
          '">' +
          '<span class="tq-line__search-hit-meta">' +
          meta +
          '</span>' +
          '<span class="tq-line__search-hit-text">' +
          ctx.esc(hit.preview) +
          '</span></button>'
        );
      })
      .join('');
  }

  function renderCalendar() {
    var grid = $('tq-line-calendar-grid');
    var title = $('tq-line-calendar-title');
    if (!grid) return;
    var chat = activeChat();
    var game = ctx.readGameParts();
    var days = daysWithMessages(chat);
    var maxDay = game.day;
    days.forEach(function (d) {
      if (d > maxDay) maxDay = d;
    });
    if (maxDay < 1) maxDay = 1;
    if (title) title.textContent = '日历';
    var has = {};
    days.forEach(function (d) {
      has[d] = true;
    });
    var html = '';
    for (var d = 1; d <= maxDay; d++) {
      var on = has[d];
      var cur = d === game.day;
      html +=
        '<button type="button" class="tq-line__cal-day' +
        (on ? ' has-msg' : '') +
        (cur ? ' is-today' : '') +
        '" data-line-cal-day="' +
        d +
        '"' +
        (on ? '' : ' disabled') +
        '>' +
        '<span class="tq-line__cal-day-num">' +
        d +
        '</span>' +
        '<span class="tq-line__cal-day-label">天</span></button>';
    }
    grid.innerHTML = html;
  }

  function renderProfile() {
    var chat = activeChat();
    if (!chat) return;
    var p = profileOf(chat);
    var av = $('tq-line-profile-avatar');
    var name = $('tq-line-profile-name');
    var gender = $('tq-line-profile-gender');
    var sign = $('tq-line-profile-sign');
    if (av) av.src = p.avatar;
    if (name) name.textContent = p.name;
    if (gender) {
      gender.textContent = p.gender === '男' ? '♂' : p.gender === '女' ? '♀' : '·';
      gender.classList.toggle('is-male', p.gender === '男');
      gender.classList.toggle('is-female', p.gender === '女');
    }
    if (sign) sign.textContent = p.signature;
  }

  function renderCall() {
    var chat = activeChat();
    if (!chat) return;
    var p = profileOf(chat);
    var av = $('tq-line-call-avatar');
    var name = $('tq-line-call-name');
    if (av) av.src = p.avatar;
    if (name) name.textContent = p.name;
  }

  function startCallTimer() {
    stopCallTimer();
    callTick = 0;
    updateCallStatus('通话中 ' + formatInCallClock(0));
    callTimerId = setInterval(function () {
      callTick += 1;
      if (callPhase !== 'connected') return;
      updateCallStatus('通话中 ' + formatInCallClock(callTick));
    }, 1000);
  }

  function startIncomingCall() {
    callDirection = 'in';
    callHadRecord = false;
    callPhase = 'ringing';
    var callEl = $('tq-line-overlay-call');
    if (callEl) callEl.classList.remove('is-outgoing', 'is-connected', 'is-ended');
    updateCallStatus('正在呼叫…');
  }

  function startOutgoingCall() {
    var chat = activeChat();
    if (!chat || chat.type === 'group') return;
    callDirection = 'out';
    callHadRecord = false;
    callPhase = 'outgoing';
    var callEl = $('tq-line-overlay-call');
    if (callEl) {
      callEl.classList.add('is-outgoing');
      callEl.classList.remove('is-connected', 'is-ended');
    }
    updateCallStatus('正在呼叫…');
    if (ctx && ctx.onCallConnect) ctx.onCallConnect(chat);
    else console.info('[LINE] 通话连接钩子待实现');
  }

  function setCallConnected() {
    callPhase = 'connected';
    var callEl = $('tq-line-overlay-call');
    if (callEl) {
      callEl.classList.add('is-connected');
      callEl.classList.remove('is-ended');
    }
    startCallTimer();
  }

  function resolveCallSprite(expr) {
    var map = window.天青_expressions || {};
    if (expr && map[expr]) return map[expr];
    return map['微笑'] || map['疑问'] || '';
  }

  function resolveCallBg() {
    var map = window.天青_backgrounds || {};
    var band = '白日';
    try {
      if (window.天青_state && typeof window.天青_state.getTimeBand === 'function') {
        band = window.天青_state.getTimeBand() || '白日';
      }
    } catch (e) {}
    return map['宿舍·' + band] || map['宿舍·白日'] || map['宿舍·夜晚'] || '';
  }

  function paintCallLine(i) {
    var line = callLines[i];
    if (!line) return;
    var sprite = $('tq-line-call-sprite');
    var speaker = $('tq-line-call-gal-speaker');
    var text = $('tq-line-call-gal-text');
    var hint = $('tq-line-call-gal-hint');
    if (!line.me) {
      var url = resolveCallSprite(line.expr);
      if (sprite && url) sprite.src = url;
    }
    if (speaker) {
      speaker.textContent = line.me ? '制作人' : line.name || '天青';
      speaker.classList.toggle('is-me', !!line.me);
    }
    if (text) {
      text.textContent = line.text || '';
      text.classList.toggle('is-me', !!line.me);
    }
    if (hint) {
      var last = i >= callLines.length - 1;
      hint.hidden = last;
      hint.textContent = last ? '' : '▼ 点击继续';
    }
  }

  function advanceCallLine() {
    if (callPhase !== 'connected' || !callLines.length) return;
    if (callLineIdx >= callLines.length - 1) return;
    callLineIdx += 1;
    paintCallLine(callLineIdx);
  }

  function setCallGenerating(on) {
    var callEl = $('tq-line-overlay-call');
    if (callEl) callEl.classList.toggle('is-generating', !!on);
    var gen = $('tq-line-call-gal-gen');
    if (gen) gen.hidden = !on;
    var speaker = $('tq-line-call-gal-speaker');
    if (speaker) speaker.hidden = !!on;
    var text = $('tq-line-call-gal-text');
    if (text) text.hidden = !!on;
    var hint = $('tq-line-call-gal-hint');
    if (hint && on) {
      hint.hidden = true;
      hint.textContent = '';
    }
  }

  function enterCallGalWaiting() {
    callLines = [];
    callLineIdx = 0;
    var callEl = $('tq-line-overlay-call');
    if (callEl) callEl.classList.add('is-gal', 'is-connected');
    var gal = $('tq-line-call-gal');
    if (gal) gal.hidden = false;
    var bg = $('tq-line-call-gal-bg');
    var bgUrl = resolveCallBg();
    if (bg) {
      bg.style.backgroundImage = bgUrl ? 'url("' + bgUrl + '")' : '';
    }
    var sprite = $('tq-line-call-sprite');
    var url = resolveCallSprite('微笑');
    if (sprite && url) sprite.src = url;
    setCallGenerating(true);
  }

  function enterCallGal(lines) {
    callLines = (lines || []).filter(function (line) {
      return line && String(line.text || '').trim();
    });
    callLineIdx = 0;
    var callEl = $('tq-line-overlay-call');
    if (callEl) callEl.classList.add('is-gal', 'is-connected');
    var gal = $('tq-line-call-gal');
    if (gal) gal.hidden = false;
    var bg = $('tq-line-call-gal-bg');
    var bgUrl = resolveCallBg();
    if (bg) {
      bg.style.backgroundImage = bgUrl ? 'url("' + bgUrl + '")' : '';
    }
    var sprite = $('tq-line-call-sprite');
    var firstExpr = '';
    callLines.forEach(function (line) {
      if (!firstExpr && line && !line.me && line.expr) firstExpr = line.expr;
    });
    var url = resolveCallSprite(firstExpr);
    if (sprite && url) sprite.src = url;
    setCallGenerating(false);
    if (callLines.length) paintCallLine(0);
  }

  function onCallGenerated(result) {
    if (openOverlay !== 'call' || callPhase === 'idle') return;
    callHadRecord = true;
    var msg = result && result.items && result.items[0];
    var lines = (msg && msg.lines) || [];
    var callEl = $('tq-line-overlay-call');
    if (callEl) {
      callEl.classList.add('is-connected');
      if (callDirection === 'out') callEl.classList.add('is-outgoing');
      callEl.classList.remove('is-ended');
    }
    callPhase = 'connected';
    if (lines.length) enterCallGal(lines);
    startCallTimer();
  }

  function onCallFailed() {
    if (openOverlay !== 'call') return;
    stopCallTimer();
    hideCallGal();
    var callEl = $('tq-line-overlay-call');
    var wasOutgoing = !!(callEl && callEl.classList.contains('is-outgoing'));
    if (wasOutgoing) {
      callPhase = 'outgoing';
      if (callEl) {
        callEl.classList.add('is-outgoing');
        callEl.classList.remove('is-connected', 'is-ended');
      }
    } else {
      callPhase = 'ringing';
      if (callEl) callEl.classList.remove('is-connected', 'is-ended', 'is-outgoing');
    }
    updateCallStatus('无法接通');
  }

  function onConnectCall() {
    var chat = activeChat();
    if (!chat || chat.type === 'group') return;
    if (callPhase === 'connected' || callPhase === 'outgoing') return;
    setCallConnected();
    enterCallGalWaiting();
    if (ctx && ctx.onCallConnect) ctx.onCallConnect(chat);
    else console.info('[LINE] 通话连接钩子待实现');
  }

  function overlaysHtml() {
    return (
      '<div class="tq-line__overlay" id="tq-line-overlay-search" hidden>' +
      '<div class="tq-line__overlay-head">' +
      '<button type="button" class="tq-line__overlay-close" data-line-overlay-close aria-label="关闭">×</button>' +
      '<span class="tq-line__overlay-title">查找聊天</span></div>' +
      '<div class="tq-line__overlay-body tq-line__overlay-body--search">' +
      '<input type="search" class="tq-line__search-input" id="tq-line-search-input" placeholder="搜索关键字…" autocomplete="off" />' +
      '<div class="tq-line__search-results" id="tq-line-search-results">' +
      '<p class="tq-line__tool-hint">输入关键字查找聊天记录</p></div></div></div>' +
      '<div class="tq-line__overlay tq-line__overlay--call" id="tq-line-overlay-call" hidden>' +
      '<div class="tq-line__call-main">' +
      '<img class="tq-line__call-avatar" id="tq-line-call-avatar" alt="" />' +
      '<div class="tq-line__call-name" id="tq-line-call-name">天青</div>' +
      '<div class="tq-line__call-status" id="tq-line-call-status">正在呼叫…</div></div>' +
      '<div class="tq-line__call-gal" id="tq-line-call-gal" hidden data-line-call-advance>' +
      '<div class="tq-line__call-gal-bg" id="tq-line-call-gal-bg"></div>' +
      '<div class="tq-line__call-gal-sprites">' +
      '<img class="tq-line__call-gal-sprite" id="tq-line-call-sprite" alt="" draggable="false" /></div>' +
      '<div class="tq-line__call-gal-hud">' +
      '<div class="tq-line__call-gal-status" id="tq-line-call-gal-status">通话中 00:00</div></div>' +
      '<div class="tq-line__call-gal-dlg">' +
      '<div class="tq-line__call-gal-speaker" id="tq-line-call-gal-speaker">天青</div>' +
      '<div class="tq-line__call-gal-text" id="tq-line-call-gal-text"></div>' +
      '<div class="tq-line__call-gal-gen" id="tq-line-call-gal-gen" hidden>' +
      '<span class="tq-line__call-gal-spinner" aria-hidden="true"></span>' +
      '<span>对话生成中</span></div>' +
      '<div class="tq-line__call-gal-hint" id="tq-line-call-gal-hint">▼ 点击继续</div></div></div>' +
      '<div class="tq-line__call-actions">' +
      '<button type="button" class="tq-line__call-btn tq-line__call-btn--hangup" data-line-call-hangup aria-label="挂断">' +
      '<svg class="tq-line__call-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
      '<path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56a.977.977 0 00-1.01.24l-1.57 1.57c-2.83-1.44-5.15-3.75-6.59-6.59l1.57-1.57a.977.977 0 00.24-1.01A11.36 11.36 0 008.62 4.1a.977.977 0 00-1-.74V2.01C7.62 1.45 7.17 1 6.61 1 3.56 1 1.1 3.56 1.1 6.61c0 10.04 8.15 18.19 18.19 18.19 3.05 0 5.61-2.46 5.61-5.51v-1.36a.977.977 0 00-.9-1.01z"/></svg></button>' +
      '<button type="button" class="tq-line__call-btn tq-line__call-btn--connect" data-line-call-connect aria-label="连接">' +
      '<svg class="tq-line__call-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
      '<path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56a.977.977 0 00-1.01.24l-1.57 1.57c-2.83-1.44-5.15-3.75-6.59-6.59l1.57-1.57a.977.977 0 00.24-1.01A11.36 11.36 0 008.62 4.1a.977.977 0 00-1-.74V2.01C7.62 1.45 7.17 1 6.61 1 3.56 1 1.1 3.56 1.1 6.61c0 10.04 8.15 18.19 18.19 18.19 3.05 0 5.61-2.46 5.61-5.51v-1.36a.977.977 0 00-.9-1.01z"/></svg></button></div></div>' +
      '<div class="tq-line__overlay" id="tq-line-overlay-calendar" hidden>' +
      '<div class="tq-line__overlay-head">' +
      '<button type="button" class="tq-line__overlay-close" data-line-overlay-close aria-label="关闭">×</button>' +
      '<span class="tq-line__overlay-title" id="tq-line-calendar-title">日历</span></div>' +
      '<div class="tq-line__overlay-body">' +
      '<div class="tq-line__calendar-grid" id="tq-line-calendar-grid"></div></div></div>' +
      '<div class="tq-line__overlay tq-line__overlay--profile" id="tq-line-overlay-profile" hidden>' +
      '<div class="tq-line__overlay-head">' +
      '<button type="button" class="tq-line__overlay-close" data-line-overlay-close aria-label="关闭">×</button>' +
      '<span class="tq-line__overlay-title">详细资料</span></div>' +
      '<div class="tq-line__overlay-body tq-line__overlay-body--profile">' +
      '<div class="tq-line__profile-head">' +
      '<img class="tq-line__profile-avatar" id="tq-line-profile-avatar" alt="" />' +
      '<div class="tq-line__profile-id">' +
      '<span class="tq-line__profile-name" id="tq-line-profile-name">天青</span>' +
      '<span class="tq-line__profile-gender is-female" id="tq-line-profile-gender">♀</span></div></div>' +
      '<div class="tq-line__profile-row">' +
      '<span class="tq-line__profile-label">签名</span>' +
      '<span class="tq-line__profile-value" id="tq-line-profile-sign"></span></div></div></div>'
    );
  }

  function bind(api) {
    ctx = api;
    var root = document.querySelector('.tq-line[data-app-sheet="line"]');
    if (!root || root.dataset.lineToolsBound) return;
    root.dataset.lineToolsBound = '1';

    root.addEventListener('click', function (e) {
      var tool = e.target.closest('[data-line-tool]');
      if (tool) {
        e.preventDefault();
        e.stopPropagation();
        showOverlay(tool.getAttribute('data-line-tool') || '');
        return;
      }
      if (e.target.closest('[data-line-overlay-close]')) {
        e.preventDefault();
        e.stopPropagation();
        closeOverlay();
        return;
      }
      if (e.target.closest('[data-line-call-hangup]')) {
        e.preventDefault();
        e.stopPropagation();
        closeOverlay();
        return;
      }
      if (e.target.closest('[data-line-call-connect]')) {
        e.preventDefault();
        e.stopPropagation();
        onConnectCall();
        return;
      }
      if (e.target.closest('[data-line-call-advance]')) {
        e.preventDefault();
        e.stopPropagation();
        advanceCallLine();
        return;
      }
      var hit = e.target.closest('[data-line-search-hit]');
      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        var chatId = hit.getAttribute('data-line-search-chat') || (activeChat() && activeChat().id) || '';
        var idx = parseInt(hit.getAttribute('data-line-search-hit') || '-1', 10);
        closeOverlay();
        if (ctx && typeof ctx.openChatAtMessage === 'function') {
          ctx.openChatAtMessage(chatId, idx);
        } else {
          scrollToMsg(idx);
        }
        return;
      }
      var dayBtn = e.target.closest('[data-line-cal-day]');
      if (dayBtn && !dayBtn.disabled) {
        e.preventDefault();
        e.stopPropagation();
        var day = dayBtn.getAttribute('data-line-cal-day');
        var chat = activeChat();
        var idx = firstMsgIndexOnDay(chat, day);
        if (idx >= 0) {
          scrollToMsg(idx);
          closeOverlay();
        }
      }
    });

    var searchInput = $('tq-line-search-input');
    if (searchInput && !searchInput.dataset.bound) {
      searchInput.dataset.bound = '1';
      searchInput.addEventListener('input', function () {
        runSearch(searchInput.value);
      });
    }
  }

  window.天青_phone_line_tools = {
    overlaysHtml: overlaysHtml,
    bind: bind,
    closeOverlay: closeOverlay,
    scrollToMsg: scrollToMsg,
    onCallGenerated: onCallGenerated,
    onCallFailed: onCallFailed,
    showIncomingCall: function () {
      showOverlay('call', { incoming: true });
    },
    isCallOpen: function () {
      return openOverlay === 'call';
    },
    isOpen: function () {
      return !!openOverlay;
    },
  };
})();
