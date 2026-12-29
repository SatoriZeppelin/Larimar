/**
 * 系统设置 · 手机（各 App 提示词）
 * 对外：window.天青_settings_phone_sys
 */
(function () {
  var KEY = 'tq_plus_phone_prompts';

  var APPS = [
    { id: 'line', label: 'LINE' },
    { id: 'call', label: 'call' },
    { id: 'twitter', label: 'Twitter' },
    { id: 'twitch', label: 'Twitch' },
    { id: 'agency', label: 'HOOK' },
  ];

  /* 升高版本号 → 下次加载强制用 DEFAULT_PROMPTS 覆盖本地对应项 */
  var LINE_PROMPT_VER = 8;
  var LINE_PROMPT_VER_KEY = 'tq_plus_phone_prompt_line_ver';
  var LINE_CALL_PROMPT_VER = 4;
  var LINE_CALL_PROMPT_VER_KEY = 'tq_plus_phone_prompt_line_call_ver';
  var TWITTER_PROMPT_VER = 6;
  var TWITTER_PROMPT_VER_KEY = 'tq_plus_phone_prompt_twitter_ver';
  var AGENCY_PROMPT_VER = 9;
  var AGENCY_PROMPT_VER_KEY = 'tq_plus_phone_prompt_agency_ver';
  var TWITCH_PROMPT_VER = 4;
  var TWITCH_PROMPT_VER_KEY = 'tq_plus_phone_prompt_twitch_ver';

  var DEFAULT_PROMPTS = {
    line: "[ LINE 私聊回复]\n你现在是天青，在 LINE 上回复制作人（{{user}}）的私聊。天青是透明直球、心口如一的偶像，喜欢直接表达。\n\n[ 回复格式 ]文字、表情包和照片可以混合使用，但一行只允许存在一种形式：\n  - 文字：直接写出口语化的短信内容（不要动作/旁白/括号/markdown），但注意不可过于繁琐和过于跳跃性的在多个话题来回跳跃\n  - 表情包：在单独一行启用，包含以下字段: 不知道、不行、举白旗、从墙边探头、从纸箱里探头、低落、叹气、害怕或哭泣、少女祈祷中、开心、得意、思考、点赞、生气、疑问\n  - 照片：<line_photo|天青|比例|英文自然语言绘画提示词|小时:分钟>（按剧情自然发送自拍、日常随手拍、排练/美食/街景打卡或被抓拍瞬间，不必每轮都发，比例常用 3:4 / 4:3 / 1:1；英文提示词须为连贯自然语言场景描述，严禁堆叠逗号 tag 串、质量词、权重语法或否定句，把天青的外貌与衣着有机融入动作、光线与手机镜头视角中，涉及拍立得/票根/饮料杯文字等可用引号写出精确字符）\n  - 格式统一为：<天青|回复|小时:分钟>\n  - 表情为慎重使用的文化符号，切勿隔一行使用一个，正常一段对话只可使用1-2次\n  - 控制每次回复的信息为6句以内（不含表情与照片）\n  - 通话<line_calling>，使用此标签触发通话的生成，注意禁止在line对话中生成视频通话的部分，只可以生成使用lineAPP的手机聊天部分\n\n  example:\n    <line_message>\n        <天青|普~罗~丢~色~|17:20>\n        <line_photo|天青|3:4|A candid smartphone selfie taken by an 18-year-old East Asian girl in a brightly lit vocal practice studio, holding up a chilled paper cup of iced cocoa near her cheek with a playful lopsided grin. Her waist-length black hair fading into pale sky-blue tips falls loosely over one shoulder of her oversized cream cardigan, a small black ribbon bow catching the overhead fluorescent light, while a cluttered music stand and acoustic guitar rest softly out of focus behind her. Natural handheld slightly high-angle phone framing with crisp skin texture and authentic everyday lighting.|17:20>\n        <天青|生气|17:20> #此处的生气调用生气表情包\n        <天青|为什么不回我！|17:21>\n        <line_calling> #此处代表不耐烦的天青向{{user}}直接打电话\n    </line_message>\n\n[最近的对话]\n{{line_recent_message}}\n\n直接输出天青的回复：",
    call: "[ LINE 语音通话 ]\n此为{{user}}和天青的视频通话，其对话形式为二人通过手机面谈，注意以短平快的输出为主，模仿人在对话时的语言习惯，切勿过于书面化。\n\n[ 输出格式 ]\n只输出 <line_call>包裹的对话格式，请勿输出其他任何形式的文本，参考如下\n\n  <line_call>\n      <天青|表情|台词>\n  </line_call>\n\n规则：\n- 对白角色只有「天青」，需要为根据上下文的天青回复\n- 像打电话：每句尽量短，总句数约 10 句以内\n- 内容承接最近的对话，不要无故换题\n- 不要输出 <line_message>\n\nexample:\n  <line_call>\n      <天青|疑问|喂？普罗丢瑟？>\n      <天青|思考|我刚才突然想到副歌那里……你现在方便说两句吗？>\n      <天青|不满|就是啦啦啦啦啦这一段，你不觉得太随便了吗，总得填点东西吧>\n      <天青|撒娇|帮我想一想嘛，呐普罗丢瑟？>\n  </line_call>\n\n[最近的对话]\n{{line_recent_message}}\n\n直接输出 <line_call>：",
    twitter: "[ Twitter / X 动态生成]\n根据本回合钩子，生成与天青（Larimar）相关的 Twitter/X 内容，风格贴近真实社交平台。\n当前 Larimar 粉丝约 {{twitter}}，互动必须匹配这个数字。\n可同时输出多个账号发帖（官方、粉丝、路人等），评论只保留最精华的几条（每帖不超过 5 条）。\n回复人数须 ≥ 列出的评论条数。tag 数量与措辞贴合发帖者性格。\n趋势允许使用同一名称作为热度追加。\n若某条推文适合附带配图（如天青自拍、后台日常随手拍、演出抓拍、粉丝返图、路人偶遇偷拍、Live 海报/周边等），可在该 <twitter_account> 块内加入一行 <twitter_photo|比例|英文自然语言绘画提示词>（比例常用 4:3 / 3:4 / 16:9 / 1:1）。英文提示词须采用流畅连贯的自然语言电影/摄影场景描述：明确主体动作、空间层次、真实光线、材质与镜头行为（手机自拍、舞台长焦抓拍、街拍偷拍、拍立得/海报等载体特征），严禁堆叠逗号 tag 串、质量词、权重语法或否定句；天青出镜时把其黑蓝渐变齐腰长发、黑色丝带蝴蝶结与浅蓝眼眸自然融入动作与光线里，不可见的部位不写。\n\n[ 输出格式 ]\n<twitter_message>\n    <twitter_account>\n        账号名称|账号ID|小时:分钟|查看人数\n        <twitter_context>正文</twitter_context>\n        <twitter_photo|比例|英文自然语言绘画提示词（可选）>\n        <twitter_tag>#tag |转推人数|喜欢人数|回复人数</twitter_tag>\n        评论账号|评论账号ID|评论\n    </twitter_account>\n    <trends>\n        <趋势名|趋势贴文>\n    </trends>\n</twitter_message>\n\nexample:\n<twitter_message>\n    <twitter_account>\n        Larimar|larimar_official|16:20|280\n        <twitter_context>排练结束～嗓子有点哑，但今天副歌那段抓到感觉了！制作人听了会不会夸我？ 💙</twitter_context>\n        <twitter_photo|3:4|A relaxed mirror selfie snapped on a smartphone inside a small rehearsal room after vocal practice. An 18-year-old East Asian girl tilts her head with a tired yet bright smile, resting one hand on the wooden neck of an acoustic guitar while her waist-length black hair fading into pale sky-blue tips spills across her light knit sweater and black ribbon bow. Warm late-afternoon sunbeams slant across the scuffed studio mirror, picking up faint smudges on the glass and illuminating crumpled lyric sheets scattered on an amplifier behind her. Casual authentic phone snapshot with shallow natural depth and warm domestic atmosphere.>\n        <twitter_tag>#排练日常 #新曲制作中 |6|28|5</twitter_tag>\n        海纹石收藏家|larimar_fan01|夸！！副歌那段真的会单曲循环！\n        小夏|natsu_live|天青老师请收下我的膝盖（不是\n    </twitter_account>\n    <trends>\n        <#海纹石蓝|0.02>\n        <#今晚livehouse|0.05>\n    </trends>\n</twitter_message>\n\n[本回合钩子]\n{{hook}}\n\n直接输出 <twitter_message>：",
    agency: "[ HOOK · 主线钩子]\n思考本次生成的手机APP内容会不会导致其他手机APP的更新，慎重思考并权衡利弊后再输出，此为非常重要事项，切勿多次生成和输出。\n\n[ 输出格式 ]\n<summernight_hook>\n    <APP名称|本回合该 App 要生成什么的简略描写>\n</summernight_hook>\n\n规则：\n- 一条钩子一行：<line|…> / <twitter|…> / <twitch|…> <line_call|…>\n- 本回合不需要手机动静时，可留空 <summernight_hook></summernight_hook>\n- 同一块里可并写多条，系统会按顺序分别生成\n\nexample:\n① 天青正在Twitter发牢骚，结果不小心用官方号发出去了，立刻Line夺命连环call给{{user}}求求解决办法。\n<summernight_hook>\n    <line|天青信息轰炸{{user}}，让他看twitter并且求他想想办法。>\n</summernight_hook>\n\n② 天青和{{user}}在line聊天，被提醒是不是今天忘记开播了，立刻火急火燎的在twitter发致歉声明，同时Twitch潦草开播。\n<summernight_hook>\n    <twitter|天青发送略微推迟的正式开播通知>\n    <twitch|天青慌慌张张的打开摄像头>\n</summernight_hook>",
    twitch: "[ Twitch 直播片段生成]\n根据本回合钩子，生成天青（Larimar）的一场短直播切片。风格贴近真实弹幕直播：观众吐槽、天青直球回应、偶尔 SC。\n当前 Larimar 粉丝约 {{twitter}}，同接约 {{同接}}，弹幕热度和 SC 规格须匹配这个体量。\n形式通常为「杂谈」或「唱歌」；背景优先「宿舍」或「录音室」。\n天青表情名必须来自立绘表（如 微笑/得意/俏皮/星星眼/卖萌/不满/害羞…）。\n\n[ 输出格式 ]\n<twitch_message>\n    <live|形式|背景|标题>\n    <dm|观众ID|弹幕内容>\n    <天青|表情|「台词」>\n    <旁白|镜头旁白（可选）>\n    <sc|观众ID|金额|醒目留言>\n</twitch_message>\n\n规则：\n- 只输出 <twitch_message>，不要解释\n- 总模块约 50 条以下；弹幕与天青台词交错，弹幕可连发数条再接一句天青\n- 观众 ID 像真实网名；弹幕口语、短句\n- SC 金额只用 30/50/100/500/1000/2000\n- 内容紧扣钩子，不要喧宾夺主\n\nexample:\n<twitch_message>\n    <live|杂谈|宿舍|深夜小电台>\n    <dm|柠檬汽水不加冰|p桑浓度预警>\n    <dm|第一排的位置是我的|她每次提到制作人表情都不一样>\n    <天青|微笑|「他真的很厉害的。」>\n    <dm|困困困|稍微>\n    <dm|柠檬汽水不加冰|以天青的性格，稍微=吹了半小时>\n    <天青|得意|「你们不要笑啦，我说真的！」>\n    <sc|海纹石收藏家|100|加油 Larimar！>\n</twitch_message>\n\n[本回合钩子]\n{{hook}}\n\n直接输出 <twitch_message>：",
  };

  var store = { prompts: {} };
  var activeAppId = 'line';

  function $(id) {
    return document.getElementById(id);
  }

  function defaultStore() {
    return {
      prompts: {
        line: DEFAULT_PROMPTS.line,
        call: DEFAULT_PROMPTS.call,
        twitter: DEFAULT_PROMPTS.twitter,
        agency: DEFAULT_PROMPTS.agency,
        twitch: DEFAULT_PROMPTS.twitch,
      },
    };
  }

  function migrateLinePrompt(data) {
    try {
      var ver = parseInt(localStorage.getItem(LINE_PROMPT_VER_KEY) || '0', 10);
      if (ver >= LINE_PROMPT_VER) return false;
      if (!data.prompts) data.prompts = {};
      data.prompts.line = DEFAULT_PROMPTS.line;
      localStorage.setItem(LINE_PROMPT_VER_KEY, String(LINE_PROMPT_VER));
      return true;
    } catch (e) {
      return false;
    }
  }

  function migrateLineCallPrompt(data) {
    if (!data.prompts) data.prompts = {};
    if (data.prompts.call == null && data.prompts.line_call != null) {
      data.prompts.call = data.prompts.line_call;
    }
    delete data.prompts.line_call;
    try {
      var ver = parseInt(localStorage.getItem(LINE_CALL_PROMPT_VER_KEY) || '0', 10);
      if (ver >= LINE_CALL_PROMPT_VER && data.prompts.call != null) return false;
      data.prompts.call = DEFAULT_PROMPTS.call;
      localStorage.setItem(LINE_CALL_PROMPT_VER_KEY, String(LINE_CALL_PROMPT_VER));
      return true;
    } catch (e) {
      if (data.prompts.call == null) data.prompts.call = DEFAULT_PROMPTS.call;
      return false;
    }
  }

  function migrateTwitterPrompt(data) {
    try {
      var ver = parseInt(localStorage.getItem(TWITTER_PROMPT_VER_KEY) || '0', 10);
      if (ver >= TWITTER_PROMPT_VER) return false;
      if (!data.prompts) data.prompts = {};
      data.prompts.twitter = DEFAULT_PROMPTS.twitter;
      localStorage.setItem(TWITTER_PROMPT_VER_KEY, String(TWITTER_PROMPT_VER));
      return true;
    } catch (e) {
      return false;
    }
  }

  function migrateAgencyPrompt(data) {
    try {
      var ver = parseInt(localStorage.getItem(AGENCY_PROMPT_VER_KEY) || '0', 10);
      if (ver >= AGENCY_PROMPT_VER) return false;
      if (!data.prompts) data.prompts = {};
      data.prompts.agency = DEFAULT_PROMPTS.agency;
      localStorage.setItem(AGENCY_PROMPT_VER_KEY, String(AGENCY_PROMPT_VER));
      return true;
    } catch (e) {
      return false;
    }
  }

  function migrateTwitchPrompt(data) {
    try {
      var ver = parseInt(localStorage.getItem(TWITCH_PROMPT_VER_KEY) || '0', 10);
      if (ver >= TWITCH_PROMPT_VER) return false;
      if (!data.prompts) data.prompts = {};
      data.prompts.twitch = DEFAULT_PROMPTS.twitch;
      localStorage.setItem(TWITCH_PROMPT_VER_KEY, String(TWITCH_PROMPT_VER));
      return true;
    } catch (e) {
      return false;
    }
  }

  function normalizeStore(o) {
    if (!o || typeof o !== 'object') return defaultStore();
    if (!o.prompts || typeof o.prompts !== 'object') o.prompts = {};
    /* 丢弃旧版总提示词 / 总时间 / 空闲秒数字段 */
    delete o.globalPrompt;
    delete o.timePrompt;
    delete o.replyIdleSec;
    migrateLinePrompt(o);
    migrateLineCallPrompt(o);
    migrateTwitterPrompt(o);
    migrateAgencyPrompt(o);
    migrateTwitchPrompt(o);
    return o;
  }

  function addRoleMemoryRule(data) {
    if (data.roleMemoryRuleAdded && data.linePrivacyRuleAdded) return data;
    var rule = '统一记忆，区分角色知情权限，而不是区分 APP';
    var privacy = '思考区分公开消息和私密消息，额外思考LINE消息的保密程度，确保私密消息不会被透露给观众和粉丝';
    ['twitter', 'twitch'].forEach(function (id) {
      var text = data.prompts[id] ?? DEFAULT_PROMPTS[id];
      if (!text) return;
      if (!data.roleMemoryRuleAdded && !text.includes(rule)) text += '\n\n' + rule;
      if (!data.linePrivacyRuleAdded && !text.includes(privacy)) text += '\n\n' + privacy;
      data.prompts[id] = text;
    });
    data.roleMemoryRuleAdded = true;
    data.linePrivacyRuleAdded = true;
    return data;
  }

  function loadStore() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) {
        var fresh = addRoleMemoryRule(defaultStore());
        try {
          localStorage.setItem(KEY, JSON.stringify(fresh));
          localStorage.setItem(LINE_PROMPT_VER_KEY, String(LINE_PROMPT_VER));
          localStorage.setItem(LINE_CALL_PROMPT_VER_KEY, String(LINE_CALL_PROMPT_VER));
          localStorage.setItem(TWITTER_PROMPT_VER_KEY, String(TWITTER_PROMPT_VER));
          localStorage.setItem(AGENCY_PROMPT_VER_KEY, String(AGENCY_PROMPT_VER));
          localStorage.setItem(TWITCH_PROMPT_VER_KEY, String(TWITCH_PROMPT_VER));
        } catch (e) {}
        return fresh;
      }
      var data = addRoleMemoryRule(normalizeStore(JSON.parse(raw)));
      try {
        localStorage.setItem(KEY, JSON.stringify(data));
      } catch (e) {}
      return data;
    } catch (e) {
      return addRoleMemoryRule(defaultStore());
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
    } catch (e) {}
  }

  function ensureDefaults() {
    if (!store.prompts || typeof store.prompts !== 'object') store.prompts = {};
    var changed = false;
    APPS.forEach(function (app) {
      if (store.prompts[app.id] == null) {
        store.prompts[app.id] = DEFAULT_PROMPTS[app.id] || '';
        changed = true;
      }
    });
    if (store.globalPrompt != null || store.timePrompt != null || store.replyIdleSec != null) {
      delete store.globalPrompt;
      delete store.timePrompt;
      delete store.replyIdleSec;
      changed = true;
    }
    if (changed) saveStore();
  }

  function approxTokens(text) {
    return Math.max(0, Math.ceil(String(text || '').length / 1.7));
  }

  function activeApp() {
    for (var i = 0; i < APPS.length; i++) {
      if (APPS[i].id === activeAppId) return APPS[i];
    }
    return APPS[0];
  }

  function syncActiveEditor() {
    var editor = $('phone-prompt-editor');
    if (!editor) return;
    var ta = editor.querySelector('[data-field="content"]');
    if (!ta) return;
    var next = String(ta.value || '');
    if (String(store.prompts[activeAppId] || '') === next) return;
    store.prompts[activeAppId] = next;
    saveStore();
    var meta = editor.querySelector('.char-wb-meta');
    if (meta) meta.textContent = '(词符: ' + approxTokens(next) + ')';
  }

  function renderTabs() {
    var nav = $('phone-app-tabs');
    if (!nav) return;
    nav.innerHTML = APPS.map(function (app) {
      var active = app.id === activeAppId;
      return (
        '<button type="button" class="settings-tab phone-app-tab' +
        (active ? ' active' : '') +
        '" data-phone-app="' +
        app.id +
        '"' +
        (active ? ' aria-current="page"' : '') +
        '>' +
        '<span class="tab-inner"><span class="tab-label">' +
        app.label +
        '</span></span></button>'
      );
    }).join('');
  }

  function renderEditor() {
    var editor = $('phone-prompt-editor');
    if (!editor) return;
    ensureDefaults();
    var app = activeApp();
    var content = store.prompts[app.id] || '';
    editor.dataset.id = app.id;
    editor.innerHTML =
      '<div class="phone-prompt-editor__head">' +
      '<span class="regex-place is-constant">提示词</span>' +
      '<span class="char-wb-meta">(词符: ' +
      approxTokens(content) +
      ')</span></div>' +
      '<div class="preset-field phone-prompt-editor__body">' +
      '<div class="char-wb-content-head">' +
      '<div class="char-wb-content-label">' +
      '<span class="preset-field-label">内容</span>' +
      '<button type="button" class="preset-icon-btn char-wb-expand-btn" data-act="expand-content" title="扩展到全屏" aria-label="扩展到全屏">' +
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<polyline points="15 3 21 3 21 9"/>' +
      '<polyline points="9 21 3 21 3 15"/>' +
      '<line x1="21" y1="3" x2="14" y2="10"/>' +
      '<line x1="3" y1="21" x2="10" y2="14"/>' +
      '</svg></button></div></div>' +
      '<textarea class="tq-input regex-code char-wb-content-ta phone-prompt-editor__ta" data-field="content" rows="12" spellcheck="false"></textarea>' +
      '</div>';
    var ta = editor.querySelector('[data-field="content"]');
    if (ta) ta.value = content;
  }

  function setActiveApp(id) {
    if (!id || id === activeAppId) return;
    var found = false;
    APPS.forEach(function (app) {
      if (app.id === id) found = true;
    });
    if (!found) return;
    syncActiveEditor();
    activeAppId = id;
    renderTabs();
    renderEditor();
  }

  function renderList() {
    ensureDefaults();
    renderTabs();
    renderEditor();
  }

  function onEditorClick(e) {
    var editor = $('phone-prompt-editor');
    if (!editor || !editor.contains(e.target)) return;
    var actBtn = e.target.closest('[data-act]');
    if (!actBtn) return;
    if (actBtn.getAttribute('data-act') !== 'expand-content') return;
    e.preventDefault();
    e.stopPropagation();
    var charEditor = window.天青_settings_character;
    if (charEditor && charEditor.openContentEditor) {
      charEditor.openContentEditor(editor, function () {
        syncActiveEditor();
      });
    }
  }

  function onEditorChange(e) {
    var editor = $('phone-prompt-editor');
    if (!editor || !editor.contains(e.target)) return;
    if (!e.target.getAttribute || !e.target.getAttribute('data-field')) return;
    syncActiveEditor();
  }

  function bind() {
    store = loadStore();
    ensureDefaults();
    renderList();

    var nav = $('phone-app-tabs');
    var editor = $('phone-prompt-editor');
    if (nav && !nav.dataset.phoneAppTabsBound) {
      nav.dataset.phoneAppTabsBound = '1';
      nav.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-phone-app]');
        if (!btn) return;
        e.preventDefault();
        setActiveApp(btn.getAttribute('data-phone-app') || 'line');
      });
    }

    if (editor && !editor.dataset.phoneEditorBound) {
      editor.dataset.phoneEditorBound = '1';
      editor.addEventListener('click', onEditorClick);
      editor.addEventListener('input', onEditorChange);
      editor.addEventListener('change', onEditorChange);
      editor.addEventListener('blur', onEditorChange, true);
      editor.addEventListener('keydown', function (e) {
        if (e.key !== 'Tab') return;
        var ta = e.target;
        if (!ta || !ta.getAttribute || ta.getAttribute('data-field') !== 'content') return;
        e.preventDefault();
        var start = ta.selectionStart;
        var end = ta.selectionEnd;
        var val = ta.value;
        ta.value = val.slice(0, start) + '\t' + val.slice(end);
        ta.selectionStart = ta.selectionEnd = start + 1;
        syncActiveEditor();
      });
    }
  }

  function getPrompt(id) {
    if (!store.prompts || !Object.keys(store.prompts).length) {
      store = loadStore();
    }
    ensureDefaults();
    return String((store.prompts && store.prompts[id]) || '');
  }

  /* 脚本加载即迁移，不等打开设置页 */
  store = loadStore();

  window.天青_settings_phone_sys = {
    bind: bind,
    renderList: renderList,
    getPrompt: getPrompt,
    getStore: function () {
      return store;
    },
  };
})();
