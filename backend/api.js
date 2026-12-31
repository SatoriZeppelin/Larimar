/**
 * Chat API 客户端（OpenAI / Claude / Gemini）
 *
 * 仅支持浏览器直连 API（需填写密钥）。
 * protocol：
 * - openai：Chat Completions（…/chat/completions）
 * - openai-responses：Responses（…/v1/responses）
 * - claude：Anthropic Messages（…/v1/messages）
 * - gemini：Google generateContent（…/models/{id}:generateContent）
 * OpenAI 根地址探测：有 /v1 则只拼子路径；无 /v1 则依次试 /v1/… 与裸路径。
 *
 * 对外：window.天青_api
 */
(function () {
  var KEY = 'tq_plus_api';
  var ROUTE_KEYS = ['main', 'line', 'twitter', 'twitch'];
  /* 与 resource/seed.json 的 api 对齐（不含密钥/模型） */
  var DEFAULTS = {
    mode: 'direct',
    proxyMode: 'direct',
    proxyUrl: 'http://127.0.0.1:8787',
    /** openai | openai-responses | claude | gemini */
    protocol: 'openai',
    baseUrl: '',
    apiKey: '',
    model: 'gpt-4o-mini',
    temperature: 1,
    maxTokens: 4096,
    contextLength: 1999872,
    frequencyPenalty: 0,
    presencePenalty: 0,
    topP: 0.99,
    /** auto | minimal | low | medium | high | xhigh */
    reasoningEffort: 'xhigh',
    chatPath: '',
    modelsPath: '',
    resolvedMode: 'direct',
    stream: false,
    /** 流式收包时是否边收边演（完整句上台） */
    streamDisplay: false,
    /** 启动时自动连接上次保存的 URL */
    autoConnect: true,
  };

  function newId() {
    return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function emptyRoutes() {
    return { main: '', line: '', twitter: '', twitch: '' };
  }

  function createProfile(partial) {
    var p = Object.assign({}, DEFAULTS, partial || {});
    if (!p.id) p.id = newId();
    p.name = String(p.name != null ? p.name : '新接口').trim() || '新接口';
    p.enabled = p.enabled !== false;
    return p;
  }

  function isLegacyFlatConfig(parsed) {
    if (!parsed || typeof parsed !== 'object') return false;
    if (Array.isArray(parsed.profiles)) return false;
    return parsed.baseUrl != null || parsed.apiKey != null || parsed.model != null || parsed.protocol != null;
  }

  function findProfileIndex(store, id) {
    id = String(id || '');
    if (!id || !store || !store.profiles) return -1;
    for (var i = 0; i < store.profiles.length; i++) {
      if (store.profiles[i] && store.profiles[i].id === id) return i;
    }
    return -1;
  }

  function findProfile(store, id) {
    var i = findProfileIndex(store, id);
    return i >= 0 ? store.profiles[i] : null;
  }

  function normalizeRoutes(routes) {
    var out = emptyRoutes();
    var src = routes && typeof routes === 'object' ? routes : {};
    ROUTE_KEYS.forEach(function (k) {
      out[k] = String(src[k] || '').trim();
    });
    return out;
  }

  function normalizeStore(raw) {
    var store = raw && typeof raw === 'object' ? raw : {};
    var profiles = [];
    if (Array.isArray(store.profiles) && store.profiles.length) {
      store.profiles.forEach(function (p) {
        profiles.push(normalizeConfig(createProfile(p)));
      });
    } else {
      /* 首次保存前，渲染和保存会分别读取配置，必须指向同一张卡片。 */
      profiles.push(normalizeConfig(createProfile({ id: 'p_default', name: '默认' })));
    }
    var activeProfileId = String(store.activeProfileId || '').trim();
    var defaultProfileId = String(store.defaultProfileId || '').trim();
    if (!findProfile({ profiles: profiles }, activeProfileId)) {
      activeProfileId = profiles[0].id;
    }
    if (!findProfile({ profiles: profiles }, defaultProfileId)) {
      defaultProfileId = profiles[0].id;
    }
    var routes = normalizeRoutes(store.routes);
    ROUTE_KEYS.forEach(function (k) {
      if (routes[k] && !findProfile({ profiles: profiles }, routes[k])) routes[k] = '';
    });
    return {
      profiles: profiles,
      activeProfileId: activeProfileId,
      defaultProfileId: defaultProfileId,
      routes: routes,
    };
  }

  function migrateToStore(parsed) {
    if (isLegacyFlatConfig(parsed)) {
      var legacy = Object.assign({}, DEFAULTS, parsed);
      delete legacy.profiles;
      delete legacy.activeProfileId;
      delete legacy.defaultProfileId;
      delete legacy.routes;
      var profile = normalizeConfig(createProfile(Object.assign({}, legacy, { name: '默认', enabled: true })));
      return {
        profiles: [profile],
        activeProfileId: profile.id,
        defaultProfileId: profile.id,
        routes: emptyRoutes(),
      };
    }
    return normalizeStore(parsed);
  }

  function loadStore() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return normalizeStore(null);
      var parsed = JSON.parse(raw);
      var store = migrateToStore(parsed);
      /* 一次性写回新结构 */
      if (isLegacyFlatConfig(parsed)) {
        try {
          localStorage.setItem(KEY, JSON.stringify(store));
        } catch (e) {}
      }
      return store;
    } catch (e) {
      return normalizeStore(null);
    }
  }

  function saveStore(store) {
    try {
      localStorage.setItem(KEY, JSON.stringify(normalizeStore(store)));
    } catch (e) {}
  }

  /** 兼容：读写当前 active profile 的字段 */
  function loadConfig() {
    var store = loadStore();
    var p = findProfile(store, store.activeProfileId) || store.profiles[0];
    return normalizeConfig(p || createProfile({ name: '默认' }));
  }

  function saveConfig(cfg) {
    var store = loadStore();
    var id = (cfg && cfg.id) || store.activeProfileId;
    var idx = findProfileIndex(store, id);
    if (idx < 0) idx = 0;
    var prev = store.profiles[idx] || createProfile({ name: '默认' });
    var next = normalizeConfig(
      Object.assign({}, prev, cfg || {}, {
        id: prev.id,
        name: cfg && cfg.name != null ? cfg.name : prev.name,
        enabled: cfg && cfg.enabled != null ? cfg.enabled !== false : prev.enabled !== false,
      }),
    );
    store.profiles[idx] = next;
    store.activeProfileId = next.id;
    saveStore(store);
  }

  function listProfiles() {
    return loadStore().profiles.slice();
  }

  function setActiveProfile(id) {
    var store = loadStore();
    if (findProfile(store, id)) {
      store.activeProfileId = id;
      saveStore(store);
    }
    return loadConfig();
  }

  function setDefaultProfile(id) {
    var store = loadStore();
    if (findProfile(store, id)) {
      store.defaultProfileId = id;
      saveStore(store);
    }
    return loadStore();
  }

  function setRoute(route, profileId) {
    var store = loadStore();
    if (ROUTE_KEYS.indexOf(route) < 0) return store;
    var pid = String(profileId || '').trim();
    if (pid && !findProfile(store, pid)) pid = '';
    store.routes[route] = pid;
    saveStore(store);
    return loadStore();
  }

  function addProfile(partial) {
    var store = loadStore();
    var p = normalizeConfig(createProfile(partial || { name: '新接口' }));
    store.profiles.push(p);
    store.activeProfileId = p.id;
    saveStore(store);
    return p;
  }

  function duplicateProfile(id) {
    var store = loadStore();
    var src = findProfile(store, id);
    if (!src) return null;
    var copy = normalizeConfig(
      createProfile(
        Object.assign({}, src, {
          id: newId(),
          name: String(src.name || '接口') + ' 副本',
        }),
      ),
    );
    var idx = findProfileIndex(store, id);
    store.profiles.splice(idx + 1, 0, copy);
    store.activeProfileId = copy.id;
    saveStore(store);
    return copy;
  }

  function removeProfile(id) {
    var store = loadStore();
    if (store.profiles.length <= 1) return store;
    var idx = findProfileIndex(store, id);
    if (idx < 0) return store;
    store.profiles.splice(idx, 1);
    if (store.activeProfileId === id) store.activeProfileId = store.profiles[0].id;
    if (store.defaultProfileId === id) store.defaultProfileId = store.profiles[0].id;
    ROUTE_KEYS.forEach(function (k) {
      if (store.routes[k] === id) store.routes[k] = '';
    });
    saveStore(store);
    return loadStore();
  }

  function moveProfile(id, delta) {
    var store = loadStore();
    var idx = findProfileIndex(store, id);
    if (idx < 0) return store;
    var j = idx + (delta > 0 ? 1 : -1);
    if (j < 0 || j >= store.profiles.length) return store;
    var tmp = store.profiles[idx];
    store.profiles[idx] = store.profiles[j];
    store.profiles[j] = tmp;
    saveStore(store);
    return loadStore();
  }

  /**
   * 按路由或 profileId 解析实际使用的配置
   * @param {string} [route]
   * @param {string} [profileId]
   */
  function resolveConfig(route, profileId) {
    var store = loadStore();
    function usable(p) {
      return p && p.enabled !== false;
    }
    if (profileId) {
      var byId = findProfile(store, profileId);
      if (byId) return normalizeConfig(byId);
    }
    var r = String(route || '').trim();
    if (r && store.routes && store.routes[r]) {
      var bound = findProfile(store, store.routes[r]);
      if (usable(bound)) return normalizeConfig(bound);
    }
    var def = findProfile(store, store.defaultProfileId);
    if (usable(def)) return normalizeConfig(def);
    for (var i = 0; i < store.profiles.length; i++) {
      if (usable(store.profiles[i])) return normalizeConfig(store.profiles[i]);
    }
    return normalizeConfig(store.profiles[0] || createProfile({ name: '默认' }));
  }

  function normalizeBase(url) {
    return String(url || '')
      .trim()
      .replace(/\/+$/, '');
  }

  /** 去掉末尾重复的 /v1（…/v1/v1 → …/v1） */
  function collapseTrailingV1(url) {
    return normalizeBase(url).replace(/(\/v1)+$/i, '/v1');
  }

  /** 去掉 chat/models/messages/generateContent 后缀，并折叠末尾 /v1 */
  function stripApiEndpoint(url) {
    return normalizeBase(url)
      .replace(/\?.*$/, '')
      .replace(/(\/v1)+\/chat\/completions$/i, '')
      .replace(/\/chat\/completions$/i, '')
      .replace(/\/responses$/i, '')
      .replace(/(\/v1)+\/messages$/i, '')
      .replace(/\/messages$/i, '')
      .replace(/\/v1beta\/models\/[^/:]+(?::[\w]+)?$/i, '')
      .replace(/\/models\/[^/:]+(?::(?:generateContent|streamGenerateContent))$/i, '')
      .replace(/(\/v1beta)+\/models$/i, '')
      .replace(/(\/v1)+\/models$/i, '')
      .replace(/\/models$/i, '')
      .replace(/(\/v1beta)+$/i, '')
      .replace(/(\/v1)+$/i, '');
  }

  /** 修正已保存的错误路径 …/v1/v1/chat/completions */
  function sanitizeEndpointUrl(url) {
    var u = normalizeBase(url);
    if (!u) return '';
    var q = '';
    var qi = u.indexOf('?');
    if (qi >= 0) {
      q = u.slice(qi);
      u = u.slice(0, qi);
    }
    u = u.replace(/\/v1\/v1beta(\/|$)/i, '/v1beta$1');
    u = u.replace(/(\/v1beta)+(\/models)/i, '/v1beta$2');
    u = u.replace(/(\/v1)+(\/chat\/completions)$/i, '/v1$2');
    u = u.replace(/(\/v1)+(\/messages)$/i, '/v1$2');
    u = u.replace(/(\/v1)+(\/models)$/i, '/v1$2');
    u = u.replace(/(\/v1)+(\/responses)$/i, '/v1$2');
    u = u.replace(/(\/v1beta)+$/i, '/v1beta');
    u = collapseTrailingV1(u);
    return u + q;
  }

  function pushUnique(arr, item) {
    item = normalizeBase(item);
    if (item && arr.indexOf(item) < 0) arr.push(item);
  }

  /**
   * 解析用户填写的 API 根（去掉完整 endpoint 后缀，保留 /v1 若原本就有）：
   * - …/v1/chat/completions → …/v1
   * - …/chat/completions → …（代理根，如 …/proxy/openai）
   * - …/v1 → …/v1
   */
  function resolveApiRoot(input) {
    var b = sanitizeEndpointUrl(input);
    if (!b) return '';
    b = b.replace(/\?.*$/, '');
    if (/\/responses$/i.test(b)) return b.replace(/\/responses$/i, '');
    if (/\/v1\/chat\/completions$/i.test(b)) return b.replace(/\/chat\/completions$/i, '');
    if (/\/chat\/completions$/i.test(b)) return b.replace(/\/chat\/completions$/i, '');
    if (/\/v1\/messages$/i.test(b)) return b.replace(/\/messages$/i, '');
    if (/\/messages$/i.test(b)) return b.replace(/\/messages$/i, '');
    if (/\/v1beta\/models\/[^/:]+(?::[\w]+)?$/i.test(b)) {
      return b.replace(/\/v1beta\/models\/[^/:]+(?::[\w]+)?$/i, '');
    }
    if (/\/models\/[^/:]+(?::(?:generateContent|streamGenerateContent))$/i.test(b)) {
      return b.replace(/\/models\/[^/:]+(?::(?:generateContent|streamGenerateContent))$/i, '');
    }
    if (/\/v1beta\/models$/i.test(b)) return b.replace(/\/v1beta\/models$/i, '');
    if (/\/v1\/models$/i.test(b)) return b.replace(/\/models$/i, '');
    if (/\/models$/i.test(b)) return b.replace(/\/models$/i, '');
    if (/\/v1beta$/i.test(b)) return b;
    if (/\/v1$/i.test(b)) return b;
    return b;
  }

  /** 根是否已是 OpenAI 风格的 …/v1 */
  function rootEndsWithV1(root) {
    return /\/v1$/i.test(root || '');
  }

  function normalizeProtocol(p) {
    p = String(p || '')
      .trim()
      .toLowerCase();
    if (p === 'openai-responses') return p;
    if (p === 'claude' || p === 'anthropic') return 'claude';
    if (p === 'gemini' || p === 'google') return 'gemini';
    return 'openai';
  }

  function getProtocol(cfg) {
    return normalizeProtocol(cfg && cfg.protocol);
  }

  /** Gemini 模型 id：去掉 models/ 前缀 */
  function geminiModelId(model) {
    return String(model || '')
      .trim()
      .replace(/^models\//i, '');
  }

  /**
   * models 候选（按协议）
   */
  function modelsUrlCandidates(cfg) {
    var urls = [];
    var protocol = getProtocol(cfg);
    if (cfg.modelsPath) {
      pushUnique(urls, sanitizeEndpointUrl(cfg.modelsPath));
    }
    var root = resolveApiRoot(cfg.baseUrl);
    if (!root) return urls;

    if (protocol === 'claude') {
      if (/\/models$/i.test(root)) {
        pushUnique(urls, root);
        return urls;
      }
      if (rootEndsWithV1(root)) {
        pushUnique(urls, root + '/models');
        return urls;
      }
      pushUnique(urls, root + '/v1/models');
      pushUnique(urls, root + '/models');
      return urls;
    }

    if (protocol === 'gemini') {
      if (/\/models$/i.test(root)) {
        pushUnique(urls, root);
        return urls;
      }
      if (/\/v1beta$/i.test(root)) {
        pushUnique(urls, root + '/models');
        return urls;
      }
      if (rootEndsWithV1(root)) {
        var noV1 = root.replace(/\/v1$/i, '');
        if (noV1) pushUnique(urls, noV1 + '/v1beta/models');
        pushUnique(urls, root + '/models');
        if (noV1) pushUnique(urls, noV1 + '/models');
        return urls;
      }
      pushUnique(urls, root + '/v1beta/models');
      pushUnique(urls, root + '/models');
      return urls;
    }

    if (/\/models$/i.test(root)) {
      pushUnique(urls, root);
      return urls;
    }
    if (rootEndsWithV1(root)) {
      pushUnique(urls, root + '/models');
      return urls;
    }
    pushUnique(urls, root + '/v1/models');
    pushUnique(urls, root + '/models');
    return urls;
  }

  /**
   * chat 候选（按协议）
   */
  function chatUrlCandidates(cfg) {
    var urls = [];
    var protocol = getProtocol(cfg);
    var root = resolveApiRoot(cfg.baseUrl);
    var model = String((cfg && cfg.model) || '').trim();

    if (protocol === 'openai-responses') {
      if (cfg.chatPath && /\/responses$/i.test(cfg.chatPath)) pushUnique(urls, sanitizeEndpointUrl(cfg.chatPath));
      var endpoint = sanitizeEndpointUrl(cfg.baseUrl);
      if (/\/responses$/i.test(endpoint)) {
        pushUnique(urls, endpoint);
        return urls;
      }
      if (root) pushUnique(urls, root + (rootEndsWithV1(root) ? '/responses' : '/v1/responses'));
      return urls;
    }

    if (protocol === 'gemini') {
      var mid = geminiModelId(model) || 'gemini-2.0-flash';
      var enc = encodeURIComponent(mid);
      var suffix = cfg.stream
        ? '/models/' + enc + ':streamGenerateContent?alt=sse'
        : '/models/' + enc + ':generateContent';
      if (cfg.chatPath && String(cfg.chatPath).indexOf(mid) >= 0) {
        var isStreamPath = /streamGenerateContent/i.test(cfg.chatPath);
        if (!!cfg.stream === isStreamPath) {
          pushUnique(urls, sanitizeEndpointUrl(cfg.chatPath));
        }
      }
      if (!root) return urls;
      if (/\/v1beta$/i.test(root)) {
        pushUnique(urls, root + suffix);
      } else if (rootEndsWithV1(root)) {
        var baseNoV1 = root.replace(/\/v1$/i, '');
        if (baseNoV1) pushUnique(urls, baseNoV1 + '/v1beta' + suffix);
        pushUnique(urls, root + suffix);
        if (baseNoV1) pushUnique(urls, baseNoV1 + suffix);
      } else {
        pushUnique(urls, root + '/v1beta' + suffix);
        pushUnique(urls, root + suffix);
      }
      return urls;
    }

    if (protocol === 'claude') {
      if (cfg.chatPath && /\/messages$/i.test(cfg.chatPath)) {
        pushUnique(urls, sanitizeEndpointUrl(cfg.chatPath));
      }
      if (!root) return urls;
      if (/\/messages$/i.test(root)) {
        pushUnique(urls, root);
        return urls;
      }
      if (rootEndsWithV1(root)) {
        pushUnique(urls, root + '/messages');
        return urls;
      }
      pushUnique(urls, root + '/v1/messages');
      pushUnique(urls, root + '/messages');
      return urls;
    }

    if (cfg.chatPath) {
      pushUnique(urls, sanitizeEndpointUrl(cfg.chatPath));
    }
    if (!root) return urls;
    if (/\/chat\/completions$/i.test(root)) {
      pushUnique(urls, root);
      return urls;
    }
    if (rootEndsWithV1(root)) {
      pushUnique(urls, root + '/chat/completions');
      return urls;
    }
    pushUnique(urls, root + '/v1/chat/completions');
    pushUnique(urls, root + '/chat/completions');
    return urls;
  }

  function inferBaseFromModelsUrl(url) {
    var u = sanitizeEndpointUrl(url).replace(/\?.*$/, '');
    if (/\/v1beta\/models$/i.test(u)) return u.replace(/\/v1beta\/models$/i, '');
    if (/\/v1\/models$/i.test(u)) return u.replace(/\/models$/i, '');
    if (/\/models$/i.test(u)) return u.replace(/\/models$/i, '');
    return rootEndsWithV1(u) ? u : normalizeBase(u);
  }

  function inferBaseFromChatUrl(url) {
    var u = sanitizeEndpointUrl(url).replace(/\?.*$/, '');
    if (/\/responses$/i.test(u)) return u.replace(/\/responses$/i, '');
    if (/\/v1\/chat\/completions$/i.test(u)) return u.replace(/\/chat\/completions$/i, '');
    if (/\/chat\/completions$/i.test(u)) return u.replace(/\/chat\/completions$/i, '');
    if (/\/v1\/messages$/i.test(u)) return u.replace(/\/messages$/i, '');
    if (/\/messages$/i.test(u)) return u.replace(/\/messages$/i, '');
    if (/\/v1beta\/models\/[^/:]+(?::[\w]+)?$/i.test(u)) {
      return u.replace(/\/v1beta\/models\/[^/:]+(?::[\w]+)?$/i, '');
    }
    if (/\/models\/[^/:]+(?::(?:generateContent|streamGenerateContent))$/i.test(u)) {
      return u.replace(/\/models\/[^/:]+(?::(?:generateContent|streamGenerateContent))$/i, '');
    }
    return rootEndsWithV1(u) ? u : normalizeBase(u);
  }

  function clampNum(n, min, max, fallback) {
    n = Number(n);
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function openaiReasoningEffort(ui) {
    var v = String(ui || '')
      .trim()
      .toLowerCase();
    if (!v || v === 'auto') return '';
    if (v === 'minimal' || v === 'low' || v === '极低' || v === '低') return 'low';
    if (v === 'medium' || v === '中') return 'medium';
    if (v === 'high' || v === 'xhigh' || v === '高' || v === '极高') return 'high';
    return '';
  }

  /** 部分新模型（o1/o3/gpt-5 等）仅允许默认 temperature=1，自定义采样会 400 */
  function modelSkipsSamplingParams(model) {
    var m = String(model || '').toLowerCase();
    if (!m) return false;
    if (/^o[1-9]/.test(m)) return true;
    if (m.indexOf('o1') === 0 || m.indexOf('o3') === 0 || m.indexOf('o4') === 0) return true;
    if (m.indexOf('gpt-5') === 0) return true;
    if (/\b(reasoning|think)\b/.test(m)) return true;
    return false;
  }

  function applySamplingParams(body, trial) {
    body.temperature = trial.temperature;
    if (trial.frequencyPenalty !== 0) body.frequency_penalty = trial.frequencyPenalty;
    body.presence_penalty = trial.presencePenalty;
    body.top_p = trial.topP;
  }

  function stripSamplingParams(body) {
    delete body.temperature;
    delete body.frequency_penalty;
    delete body.presence_penalty;
    delete body.top_p;
  }

  function isSamplingRejectedError(status, text) {
    if (status !== 400) return false;
    var s = String(text || '').toLowerCase();
    return (
      s.indexOf('temperature') >= 0 ||
      s.indexOf('top_p') >= 0 ||
      s.indexOf('frequency_penalty') >= 0 ||
      s.indexOf('presence_penalty') >= 0 ||
      s.indexOf('unsupported_value') >= 0 ||
      s.indexOf('does not support') >= 0
    );
  }

  function diagnosticUrl(url) {
    return String(url || '').replace(/([?&](?:key|api_key|token|access_token)=)[^&]*/gi, '$1[已隐藏]');
  }

  function wrapEndpointProxy(targetUrl, profile) {
    var target = new URL(targetUrl);
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) throw new TypeError('API 地址必须为 HTTP(S)，且不得包含账号密码');
    var mode = profile?.proxyMode || 'direct';
    if (!['direct', 'local', 'custom'].includes(mode)) throw new TypeError('无效代理模式');
    if (mode === 'direct' || (mode === 'local' && ['127.0.0.1','localhost','[::1]'].includes(target.hostname))) return targetUrl;
    var prefix = mode === 'local' ? DEFAULTS.proxyUrl : String(profile.proxyUrl || '').trim();
    var parsed;
    try { parsed = new URL(prefix.replaceAll('{url}', 'target')); }
    catch (error) { throw new TypeError('自定义可信代理地址必须为合法 HTTP(S) URL'); }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.hash || (parsed.search && !prefix.includes('{url}'))) throw new TypeError('自定义可信代理地址必须为合法 HTTP(S) 前缀或 {url} 模板');
    return prefix.includes('{url}') ? prefix.replaceAll('{url}', encodeURIComponent(targetUrl)) : prefix.replace(/\/+$/, '') + '/' + targetUrl;
  }

  function makeNetworkError(error, profile, url) {
    var proxied = (profile?.proxyMode || 'direct') !== 'direct';
    var title = proxied ? '可信代理连接失败' : '网络连接失败（疑似 CORS 跨域拦截或地址不可达）';
    var advice = proxied ? '检查本地 node proxy/server.js 是否运行（http://127.0.0.1:8787/health），或自定义代理地址、证书及 CORS 设置。' :
      '1) 浏览器直连第三方反代常被 CORS 跨域策略拦截，请将当前端点的「代理模式」切换为「本地代理 (127.0.0.1:8787)」重试；2) 检查 API 地址拼写、HTTPS 证书或系统代理状态。';
    var err = new Error(title + '。' + advice + ' 原因：' + String(error?.message || error));
    err.name = 'NetworkError'; err.status = 0; err.codeLabel = title;
    err.body = advice + '\n请求：' + diagnosticUrl(url); err.cause = error;
    return err;
  }

  async function fetchEndpoint(url, init, profile, fetcher) {
    var requestUrl = wrapEndpointProxy(url, profile);
    var actualProfile = requestUrl === url ? Object.assign({}, profile, {proxyMode:'direct'}) : profile;
    try { return await (fetcher || window.fetch).call(window, requestUrl, init); }
    catch (error) {
      if (isAbortError(error) || init?.signal?.aborted) throw error;
      if (error?.name === 'TypeError' || /Failed to fetch|Load failed|NetworkError|network request failed/i.test(String(error?.message || error))) throw makeNetworkError(error, actualProfile, url);
      throw error;
    }
  }

  function makeApiError(status, bodyText, statusText, url) {
    var full = String(bodyText || '').trim(), pretty = full, shortMsg = '';
    if (full) {
      try {
        var parsed = JSON.parse(full), upstream = parsed?.error || parsed?.response?.error;
        shortMsg = typeof upstream === 'string' ? upstream : String(upstream?.message || upstream?.code || parsed?.message || '');
        pretty = JSON.stringify(parsed, null, 2);
      } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    }
    var titles = {401:'密钥无效或鉴权失败',402:'余额不足',403:'无访问权限或余额不足',404:'接口或模型未找到',405:'请求方法被拒绝',429:'并发或速率限流',502:'上游反代网关异常',503:'上游服务拥塞或不可用',504:'上游网关超时'};
    var advice = status === 405 ? '常见原因：1) 把服务商前端网页地址填成了 API 地址；2) 地址末尾漏了 /v1（或多了错误后缀）；3) 该端点仅支持 /v1/responses 或 Claude/Gemini 协议，请核对「接口协议」选项。' :
      status === 404 ? '检查是否漏写 /v1、模型名不存在或选错协议（Chat / Responses / Gemini v1beta）。请求路径：' + diagnosticUrl(url) :
      [401,402,403].includes(status) ? '请检查 API Key、模型访问权限与账户余额。' :
      status === 429 ? '请降低并发与请求频率，等待限流恢复。' :
      [502,503,504].includes(status) ? '请检查上游反代状态、网关超时及模型节点拥塞。' : '';
    var html = /^</.test(full), invalidJson = /非 JSON/.test(String(statusText || ''));
    var kind = html ? '上游返回了 HTML 网页而非 API JSON 数据（常见于填错后台网页地址、网关 502 页面或触发 Cloudflare 质询盾）' :
      invalidJson ? '上游返回非 JSON 数据，无法解析（请检查 API 路径和网关响应）' : '';
    var title = (status && (status >= 400 || !kind) ? 'HTTP ' + status + (titles[status] ? ' ' + titles[status] : '') : '') || kind || 'API 请求失败';
    var err = new Error([title,kind !== title ? kind : '',advice,shortMsg || (!html && !invalidJson ? full || statusText : '')].filter(Boolean).join(' · '));
    err.name = 'ApiError'; err.status = status || 0; err.codeLabel = title;
    err.body = [advice,url ? '请求：' + diagnosticUrl(url) : '',pretty || statusText].filter(Boolean).join('\n');
    return err;
  }

  function finishReason(data) {
    var values = [data?.promptFeedback?.blockReason,data?.blockReason,data?.finishReason,data?.stop_reason,
      data?.delta?.stop_reason,data?.message?.stop_reason,data?.choices?.[0]?.finish_reason,
      data?.candidates?.[0]?.finishReason,data?.incomplete_details?.reason,data?.response?.incomplete_details?.reason];
    return values.find(value => /^(content_filter|SAFETY|PROHIBITED_CONTENT|BLOCKLIST|SPII|length|max_tokens|max_output_tokens)$/i.test(String(value || ''))) || values.find(Boolean) || '';
  }

  function makeEmptyError(reason, body) {
    var detail = /^(content_filter|SAFETY|PROHIBITED_CONTENT|BLOCKLIST|SPII)$/i.test(reason) ? '触发上游安全审查拦截：' + reason :
      /^(length|max_tokens|max_output_tokens)$/i.test(reason) ? '思考/推理耗尽 max_tokens，请调大最大回复 Token 数' :
      'HTTP 200 但未输出文本，请检查预设预填/停用词或反代流式兼容性';
    var err = new Error('API 返回空正文（' + detail + '）');
    err.name = 'EmptyResponseError'; err.status = 200; err.codeLabel = 'API 返回空正文'; err.body = String(body || detail); err.finishReason = reason || '';
    return err;
  }

  function makeFormatError(scope, expected, raw) {
    var body = String(raw ?? '');
    if (!body.trim()) return makeEmptyError('', '');
    var tag = String(expected || '约定标签');
    var err = new Error(String(scope || 'API') + '：模型已返回文本，但未包含可解析的舞台标签（请检查预设格式要求或打开右上角酒馆面板查看原文）；期望：' + tag);
    err.name = 'FormatError'; err.status = 0; err.codeLabel = '格式错误'; err.expected = tag; err.body = body;
    return err;
  }

  /**
   * 尖括号兼容模式：部分通道会吞掉原生 <>，改用
   *   < → <兼容
   *   > → 兼容>
   * 例：<summernight> ⇔ <兼容summernight兼容>
   */
  var COMPAT_LT = '<兼容';
  var COMPAT_GT = '兼容>';

  function isCompatAngleMode() {
    try {
      var raw = localStorage.getItem('tq_plus_ui');
      if (!raw) return false;
      var ui = JSON.parse(raw);
      return !!(ui && ui.compatAngleBrackets);
    } catch (e) {
      return false;
    }
  }

  function decodeCompatAngles(text) {
    var s = String(text == null ? '' : text);
    if (s.indexOf(COMPAT_LT) < 0 && s.indexOf(COMPAT_GT) < 0) return s;
    return s.split(COMPAT_LT).join('<').split(COMPAT_GT).join('>');
  }

  function encodeCompatAngles(text) {
    var s = decodeCompatAngles(text);
    return s.split('<').join(COMPAT_LT).split('>').join(COMPAT_GT);
  }

  function wrapCompatChatOpts(opts) {
    opts = opts || {};
    var next = Object.assign({}, opts);
    next.messages = (opts.messages || []).map(function (m) {
      if (!m) return m;
      return Object.assign({}, m, { content: encodeCompatAngles(m.content) });
    });
    var userDelta = opts.onDelta;
    if (typeof userDelta === 'function') {
      next.onDelta = function (acc, delta) {
        var decoded = decodeCompatAngles(acc);
        if (userDelta.length >= 2) userDelta(decoded, delta);
        else userDelta(decoded);
      };
    }
    return next;
  }

  /** 是否同时包含开闭标签（忽略属性） */
  function hasXmlPair(raw, tagName) {
    var name = String(tagName || '').trim();
    if (!name) return false;
    var text = decodeCompatAngles(raw);
    var open = new RegExp('<' + name + '\\b[^>]*>', 'i');
    var close = new RegExp('<\\/' + name + '\\s*>', 'i');
    return open.test(text) && close.test(text);
  }

  /**
   * 弹出格式错误框；返回 Error 对象便于调用方 throw / return。
   */
  function reportFormatError(scope, expected, raw) {
    var err = makeFormatError(scope, expected, raw);
    if (window.天青_settings && typeof window.天青_settings.showError === 'function') {
      window.天青_settings.showError(err);
    }
    return err;
  }

  /**
   * 部分反向代理在 HTTP 200 下把错误写成「助手正文」
   * （如 ### Proxy error (HTTP 402 No Keys Available)）
   */
  function looksLikeUpstreamErrorContent(text) {
    var s = String(text || '').trim();
    if (!s) return false;
    var head = s.slice(0, 400);
    var low = head.toLowerCase();
    if (/proxy\s*error/.test(low)) return true;
    if (/no\s+keys?\s+avai/.test(low)) return true;
    if (/http\s*40[123]/.test(low) && /(key|quota|credit|balance|billing|unauthorized|payment)/.test(low)) {
      return true;
    }
    if (/insufficient\s+(quota|credits|balance)/.test(low)) return true;
    if (/invalid\s+api\s*key|authentication\s*(failed|error)/.test(low)) return true;
    if (/^#{1,6}\s*\*{0,2}\s*proxy\s*error/i.test(s)) return true;
    return false;
  }

  function extractHttpStatusFromText(text) {
    var m = String(text || '').match(/HTTP\s*(\d{3})/i);
    if (!m) return 0;
    return parseInt(m[1], 10) || 0;
  }

  function rejectIfUpstreamErrorContent(content, httpStatus) {
    if (!looksLikeUpstreamErrorContent(content)) return;
    var status = httpStatus || extractHttpStatusFromText(content) || 0;
    var err = makeApiError(status, content, '上游返回错误内容');
    err.message =
      '连接失败：' +
      String(content || '')
        .replace(/\s+/g, ' ')
        .trim();
    throw err;
  }

  function normalizeConfig(cfg) {
    var src = cfg || {};
    var c = Object.assign({}, DEFAULTS, src);
    c.proxyMode = c.proxyMode || 'direct';
    if (!['direct', 'local', 'custom'].includes(c.proxyMode)) throw new TypeError('无效代理模式');
    c.proxyUrl = String(c.proxyUrl ?? DEFAULTS.proxyUrl).trim();
    c.mode = 'direct';
    c.resolvedMode = 'direct';
    c.protocol = normalizeProtocol(c.protocol);
    c.baseUrl = sanitizeEndpointUrl(c.baseUrl);
    c.apiKey = String(c.apiKey || '').trim();
    c.chatPath = sanitizeEndpointUrl(c.chatPath || '');
    c.modelsPath = sanitizeEndpointUrl(c.modelsPath || '');
    c.autoConnect = !!c.autoConnect;
    c.stream = !!c.stream;
    c.streamDisplay = c.streamDisplay !== false;
    c.temperature = round2(clampNum(c.temperature, 0, 2, DEFAULTS.temperature));
    c.frequencyPenalty = round2(clampNum(c.frequencyPenalty, -2, 2, DEFAULTS.frequencyPenalty));
    c.presencePenalty = round2(clampNum(c.presencePenalty, -2, 2, DEFAULTS.presencePenalty));
    c.topP = round2(clampNum(c.topP, 0, 1, DEFAULTS.topP));
    c.maxTokens = Math.round(clampNum(c.maxTokens, 1, 2000000, DEFAULTS.maxTokens));
    c.contextLength = Math.round(clampNum(c.contextLength, 1024, 2000000, DEFAULTS.contextLength));
    var effort = String(c.reasoningEffort || DEFAULTS.reasoningEffort)
      .trim()
      .toLowerCase();
    var allowed = { auto: 1, minimal: 1, low: 1, medium: 1, high: 1, xhigh: 1 };
    c.reasoningEffort = allowed[effort] ? effort : DEFAULTS.reasoningEffort;
    c.id = String(src.id || c.id || '').trim() || newId();
    c.name = String(src.name != null ? src.name : c.name != null ? c.name : '新接口').trim() || '新接口';
    c.enabled = src.enabled !== false && c.enabled !== false;
    delete c.preferCorsProxy;
    delete c.profiles;
    delete c.activeProfileId;
    delete c.defaultProfileId;
    delete c.routes;
    return c;
  }

  /** OpenAI messages → Claude（system 顶层；仅 user/assistant） */
  function toClaudeMessages(messages) {
    var systemParts = [];
    var out = [];
    (messages || []).forEach(function (m) {
      if (!m) return;
      var role = String(m.role || '');
      var content = m.content == null ? '' : String(m.content);
      if (role === 'system') {
        if (content) systemParts.push(content);
        return;
      }
      if (role !== 'user' && role !== 'assistant') return;
      if (out.length && out[out.length - 1].role === role) {
        out[out.length - 1].content += '\n\n' + content;
      } else {
        out.push({ role: role, content: content });
      }
    });
    if (!out.length) out.push({ role: 'user', content: '(empty)' });
    if (out[0].role !== 'user') out.unshift({ role: 'user', content: '(continue)' });
    return {
      system: systemParts.length ? systemParts.join('\n\n') : '',
      messages: out,
    };
  }

  /** OpenAI messages → Gemini contents + systemInstruction */
  function toGeminiContents(messages) {
    var systemParts = [];
    var contents = [];
    (messages || []).forEach(function (m) {
      if (!m) return;
      var role = String(m.role || '');
      var content = m.content == null ? '' : String(m.content);
      if (role === 'system') {
        if (content) systemParts.push(content);
        return;
      }
      var gRole = role === 'assistant' ? 'model' : 'user';
      if (contents.length && contents[contents.length - 1].role === gRole) {
        contents[contents.length - 1].parts[0].text += '\n\n' + content;
      } else {
        contents.push({ role: gRole, parts: [{ text: content }] });
      }
    });
    if (!contents.length) contents.push({ role: 'user', parts: [{ text: '(empty)' }] });
    if (contents[0].role !== 'user') {
      contents.unshift({ role: 'user', parts: [{ text: '(continue)' }] });
    }
    return {
      systemInstruction: systemParts.length
        ? { parts: [{ text: systemParts.join('\n\n') }] }
        : null,
      contents: contents,
    };
  }

  function responsesText(content) {
    if (content == null) return '';
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) throw new TypeError('Responses 消息 content 必须是字符串或数组');
    return content.map(function (part) {
      if (!part || !['text', 'input_text', 'output_text'].includes(part.type) || typeof part.text !== 'string') {
        throw new TypeError('Responses 文本消息包含无效内容块');
      }
      return part.text;
    }).join('');
  }

  function toResponsesBody(chat, opts) {
    var input = [];
    var leading = [];
    var atStart = true;
    if (!Array.isArray(chat.messages)) throw new TypeError('Responses messages 必须是数组');
    chat.messages.forEach(function (msg) {
      if (!msg || typeof msg.role !== 'string') throw new TypeError('Responses 消息缺少 role');
      var instruction = msg.role === 'system' || msg.role === 'developer';
      if (atStart && instruction) { leading.push(responsesText(msg.content)); return; }
      atStart = false;
      if (msg.role === 'tool') {
        if (!msg.tool_call_id) throw new TypeError('Responses tool 消息缺少 tool_call_id');
        input.push({ type: 'function_call_output', call_id: msg.tool_call_id, output: String(msg.content ?? '') });
        return;
      }
      var role = instruction ? 'developer' : msg.role;
      if (!['developer', 'user', 'assistant'].includes(role)) throw new TypeError('Responses 不支持的消息角色：' + role);
      var content;
      if (role === 'user' && Array.isArray(msg.content)) {
        content = msg.content.map(function (part) {
          if (part?.type === 'text' && typeof part.text === 'string') return { type: 'input_text', text: part.text };
          if (part?.type === 'image_url') {
            var url = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url;
            if (typeof url !== 'string' || !url) throw new TypeError('Responses 图片缺少 image_url');
            return { type: 'input_image', image_url: url };
          }
          throw new TypeError('Responses user 消息包含无效内容块');
        });
      } else {
        content = [{ type: role === 'assistant' ? 'output_text' : 'input_text', text: responsesText(msg.content) }];
      }
      if (msg.tool_calls != null && !Array.isArray(msg.tool_calls)) throw new TypeError('Responses tool_calls 必须是数组');
      if (role !== 'assistant' || content.some(p => p.text) || !msg.tool_calls?.length) {
        input.push({ type: 'message', role: role, content: content });
      }
      (msg.tool_calls || []).forEach(function (tc) {
        var name = tc.function?.name || tc.name;
        if (!tc.id || !name) throw new TypeError('Responses function_call 缺少 id 或 name');
        var args = tc.function?.arguments ?? tc.arguments ?? {};
        input.push({ type: 'function_call', call_id: tc.id, name: name, arguments: typeof args === 'string' ? args : JSON.stringify(args) });
      });
    });
    if (!input.length) input.push({ type: 'message', role: 'user', content: [{ type: 'input_text', text: '(empty)' }] });
    var body = { model: chat.model, stream: chat.stream, store: false, input: input };
    if (leading.length) body.instructions = leading.join('\n\n');
    var max = opts.max_completion_tokens ?? opts.max_tokens ?? chat.max_tokens;
    if (Number.isInteger(max) && max > 0) body.max_output_tokens = max;
    if (chat.temperature !== undefined) body.temperature = chat.temperature;
    if (chat.top_p !== undefined) body.top_p = chat.top_p;
    var effort = opts.reasoning_effort ?? chat.reasoning_effort;
    if (effort) body.reasoning = { effort: effort };
    if (opts.tools != null) {
      if (!Array.isArray(opts.tools)) throw new TypeError('Responses tools 必须是数组');
      body.tools = opts.tools.map(function (tool) {
        if (tool.type !== 'function' || !tool.function) return tool;
        var fn = tool.function;
        if (!fn.name) throw new TypeError('Responses 工具缺少 function.name');
        return { type: 'function', name: fn.name, description: fn.description, parameters: fn.parameters,
          ...(fn.strict !== undefined ? { strict: fn.strict } : {}) };
      });
    }
    if (opts.tool_choice !== undefined) {
      var choice = opts.tool_choice;
      if (choice?.type === 'function' && choice.function) {
        if (!choice.function.name) throw new TypeError('Responses tool_choice 缺少 function.name');
        choice = { type: 'function', name: choice.function.name };
      }
      body.tool_choice = choice;
    }
    return body;
  }

  function buildChatBody(trial, opts) {
    opts = opts || {};
    var protocol = getProtocol(trial);
    var messages = opts.messages || [];
    var stream = !!trial.stream;

    if (protocol === 'claude') {
      var cl = toClaudeMessages(messages);
      var bodyC = {
        model: trial.model,
        max_tokens: trial.maxTokens,
        messages: cl.messages,
      };
      if (cl.system) bodyC.system = cl.system;
      if (stream) bodyC.stream = true;
      if (!modelSkipsSamplingParams(trial.model)) {
        bodyC.temperature = trial.temperature;
        bodyC.top_p = trial.topP;
      }
      return bodyC;
    }

    if (protocol === 'gemini') {
      var ge = toGeminiContents(messages);
      var bodyG = {
        contents: ge.contents,
        generationConfig: {
          maxOutputTokens: trial.maxTokens,
        },
      };
      if (!modelSkipsSamplingParams(trial.model)) {
        bodyG.generationConfig.temperature = trial.temperature;
        bodyG.generationConfig.topP = trial.topP;
      }
      if (ge.systemInstruction) bodyG.systemInstruction = ge.systemInstruction;
      return bodyG;
    }

    var body = {
      model: trial.model,
      messages: messages,
      max_tokens: trial.maxTokens,
      stream: stream,
    };
    if (!modelSkipsSamplingParams(trial.model)) {
      applySamplingParams(body, trial);
    }
    var effort = openaiReasoningEffort(trial.reasoningEffort);
    if (effort) body.reasoning_effort = effort;
    return protocol === 'openai-responses' ? toResponsesBody(body, opts) : body;
  }

  function authHeaders(cfg, opts) {
    var headers = {};
    if (!opts || opts.json !== false) {
      headers['Content-Type'] = 'application/json';
    }
    var key = String((cfg && cfg.apiKey) || '').trim();
    if (!key) return headers;
    var protocol = getProtocol(cfg);
    if (protocol === 'claude') {
      headers['x-api-key'] = key;
      headers['anthropic-version'] = '2023-06-01';
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
    } else if (protocol === 'gemini') {
      headers['x-goog-api-key'] = key;
    } else {
      headers.Authorization = 'Bearer ' + key;
    }
    return headers;
  }

  function withGeminiKeyQuery(url, cfg) {
    if (getProtocol(cfg) !== 'gemini') return url;
    var key = String((cfg && cfg.apiKey) || '').trim();
    if (!key) return url;
    if (/[?&]key=/i.test(url)) return url;
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'key=' + encodeURIComponent(key);
  }

  /** 从各协议 JSON 响应取出文本 */
  function extractAssistantText(data) {
    if (!data || typeof data !== 'object') return '';
    if (Array.isArray(data.output)) {
      var outputText = data.output.filter(item => item.type === 'message')
        .flatMap(item => item.content || []).filter(part => part.type === 'output_text')
        .map(part => part.text || '').join('');
      return outputText || (typeof data.output_text === 'string' ? data.output_text : '');
    }
    if (typeof data.output_text === 'string') return data.output_text;
    if (data.choices && data.choices[0]) {
      var ch = data.choices[0];
      if (ch.message && ch.message.content != null) return String(ch.message.content);
      if (ch.text != null) return String(ch.text);
      if (ch.delta && ch.delta.content != null) return String(ch.delta.content);
    }
    if (Array.isArray(data.content)) {
      return data.content
        .map(function (block) {
          if (!block) return '';
          if (typeof block === 'string') return block;
          if (block.type === 'text' && block.text != null) return String(block.text);
          if (block.text != null) return String(block.text);
          return '';
        })
        .join('');
    }
    if (data.responseContent?.parts || data.candidates?.[0]) {
      var parts = data.responseContent?.parts || data.candidates[0].content?.parts || [];
      return parts
        .map(function (p) {
          return p && p.text != null ? String(p.text) : '';
        })
        .join('');
    }
    return '';
  }

  /** 流式 SSE data JSON → 增量文本 */
  function extractStreamDelta(data, protocol) {
    if (!data || typeof data !== 'object') return '';
    if (protocol === 'openai-responses') return data.type === 'response.output_text.delta' ? String(data.delta || '') : '';
    if (protocol === 'claude') {
      if (data.type === 'content_block_delta' && data.delta && data.delta.text) {
        return String(data.delta.text);
      }
      if (data.type === 'content_block_start' && data.content_block && data.content_block.text) {
        return String(data.content_block.text);
      }
      return '';
    }
    return extractAssistantText(data);
  }

  /** 仅直连 */
  function modeProbeOrder() {
    return ['direct'];
  }

  /** 上游明确拒绝时不要继续换 URL / 模式狂打 */
  function isAbortError(err) {
    if (!err) return false;
    if (err.name === 'AbortError') return true;
    if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') {
      return true;
    }
    return /aborted|The user aborted a request/i.test(String((err && err.message) || err || ''));
  }

  function isDefinitiveUpstreamError(err) {
    var status = err && err.status;
    if (status === 401 || status === 402 || status === 403 || status === 429) return true;
    var msg = String((err && err.message) || err || '');
    if (/HTTP\s*40[123]\b/i.test(msg)) return true;
    if (/HTTP\s*429\b|Too Many Requests/i.test(msg)) return true;
    if (/No Keys Available|Proxy error/i.test(msg)) return true;
    if (/upstream_server_error|上游服务未能完成请求/i.test(msg)) return true;
    return false;
  }

  function assertConfig(cfg) {
    cfg = normalizeConfig(cfg);
    if (!cfg.baseUrl) {
      throw new Error('请先填写 URL');
    }
    if (!cfg.apiKey) {
      throw new Error('请填写密钥');
    }
    return cfg;
  }

  function parseModelIds(data) {
    var list = [];
    if (data && Array.isArray(data.models)) list = data.models;
    else if (data && Array.isArray(data.data)) list = data.data;
    else if (Array.isArray(data)) list = data;
    var ids = list
      .map(function (m) {
        var id = (m && (m.id || m.name || m.model)) || '';
        return String(id).replace(/^models\//i, '');
      })
      .filter(Boolean);
    ids.sort(function (a, b) {
      return String(a).localeCompare(String(b));
    });
    return ids;
  }

  async function fetchText(url, init, profile) {
    var res = await fetchEndpoint(url, init, profile);
    return { res: res, text: await res.text() };
  }

  async function tryUrls(urls, runOne) {
    var lastError;
    for (var i = 0; i < urls.length; i++) {
      try { return await runOne(urls[i]); }
      catch (error) {
        lastError = error;
        if (isAbortError(error) || isDefinitiveUpstreamError(error) || error.name === 'NetworkError' ||
            error instanceof TypeError || error.name === 'EmptyResponseError' || (error.status >= 200 && error.status < 300)) throw error;
      }
    }
    throw lastError || new Error('所有候选地址均失败');
  }

  function buildTrialConfig(cfg, mode) {
    return normalizeConfig(
      Object.assign({}, cfg, {
        mode: mode,
        resolvedMode: mode,
        chatPath: mode === cfg.resolvedMode ? cfg.chatPath : '',
        modelsPath: mode === cfg.resolvedMode ? cfg.modelsPath : '',
      }),
    );
  }

  async function listModelsOnce(trial, signal) {
    var urls = modelsUrlCandidates(trial);
    return tryUrls(urls, async function (url) {
      var headers = authHeaders(Object.assign({}, trial, { mode: trial.mode, resolvedMode: trial.mode }), {
        json: false,
      });
      var got = await fetchText(withGeminiKeyQuery(url, trial), {
        method: 'GET',
        headers: headers,
        signal: signal,
      }, trial);
      if (!got.res.ok) {
        throw makeApiError(got.res.status, got.text, got.res.statusText, url);
      }
      var data;
      try {
        data = JSON.parse(got.text);
      } catch (e) {
        throw makeApiError(got.res.status, got.text, '返回非 JSON', url);
      }
      var ids = parseModelIds(data);
      if (!ids.length) throw new Error('模型列表为空');
      return { url: url, ids: ids, trial: trial };
    });
  }

  var gatewayContextMap = new Map();
  var requestSequence = 0;
  var registeredHelper;
  function ensureGatewayRegistered() {
    var helper = window.天青_tavernHelper;
    if (!helper || registeredHelper === helper) return;
    helper.registerBackendGenerateHandler(gatewayHandler);
    registeredHelper = helper;
  }
  ensureGatewayRegistered();

  async function gatewayHandler(url, init, nativeFetch) {
    var id = new URL(url, 'http://localhost/').searchParams.get('tq_req');
    var ctx = gatewayContextMap.get(id);
    if (id !== null && !ctx) throw new Error('无效的酒馆请求 ID');
    var payload = JSON.parse(init.body);
    if (!Array.isArray(payload?.messages)) throw new TypeError('酒馆请求缺少 messages 数组');
    if (payload.tools != null && !Array.isArray(payload.tools)) throw new TypeError('tools 必须是数组');
    if (ctx && payload.tools?.length) restoreUserMarkers(payload.tools, ctx.opts.messages);
    var trial = buildTrialConfig(ctx?.cfg || assertConfig(resolveConfig('main')), 'direct');
    trial.stream = !!payload.stream;
    return chatOnce(trial, { ...payload, signal: ctx?.signal || init.signal }, nativeFetch);
  }

  // 防截断脚本把用户输入移到工具描述时会移除楼层标记。按时间顺序匹配完整预览行。
  function restoreUserMarkers(tools, messages) {
    for (var tool of tools) {
      var fn = tool.function;
      if (!fn?.parameters?.properties?.display_stream || typeof fn.description !== 'string') continue;
      var cursor = 0;
      for (var msg of messages) {
        if (msg.role !== 'user') continue;
        var match = /^(【(?:LAST|HISTORICAL)_USER_INPUT】)([\s\S]+)$/.exec(msg.content);
        if (!match) continue;
        var line = '\n' + match[2].trim() + '\n';
        var at = fn.description.indexOf(line, cursor);
        if (at < 0) continue;
        fn.description = fn.description.slice(0, at + 1) + match[1] + fn.description.slice(at + 1);
        cursor = at + line.length + match[1].length - 1;
      }
    }
  }

  function bridgeTools(body, payload, protocol) {
    if (protocol === 'openai-responses') return;
    if (protocol !== 'gemini' && protocol !== 'claude') {
      for (var key of ['tools', 'tool_choice', 'stop']) {
        if (payload[key] !== undefined) body[key] = payload[key];
      }
      return;
    }
    if (!payload.tools?.length) return;
    var gemini = protocol === 'gemini';
    var declarations = payload.tools.map(function (tool) {
      var fn = tool.function;
      if (!fn?.name) throw new TypeError('工具缺少 function.name');
      return {
        name: fn.name, description: fn.description || '',
        [gemini ? 'parameters' : 'input_schema']: fn.parameters || { type: gemini ? 'OBJECT' : 'object', properties: {} },
      };
    });
    body.tools = gemini ? [{ functionDeclarations: declarations }] : declarations;
    if (gemini && payload.tool_choice === 'auto') body.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
  }

  function claudeCall(block, args) {
    return { id: block.id, type: 'function', function: { name: block.name, arguments: args } };
  }

  function claudeStream(body) {
    var buffer = '';
    var indexes = new Map();
    function emit(line, controller) {
      if (!line.startsWith('data:')) return;
      var event = JSON.parse(line.slice(5));
      var block = event.content_block;
      var delta;
      if (event.type === 'error') throw new Error(event.error.message);
      if (event.type === 'message_stop') {
        controller.enqueue('data: [DONE]\n\n');
        return;
      }
      if (block?.type === 'tool_use') {
        indexes.set(event.index, indexes.size);
        delta = { tool_calls: [{ index: indexes.get(event.index), ...claudeCall(block, '') }] };
      } else if (event.delta?.type === 'input_json_delta') {
        if (!indexes.has(event.index)) throw new Error('Claude 工具增量缺少起始块');
        delta = { tool_calls: [{ index: indexes.get(event.index), function: { arguments: event.delta.partial_json } }] };
      } else {
        var content = extractStreamDelta(event, 'claude');
        if (!content) return;
        delta = { content };
      }
      controller.enqueue('data: ' + JSON.stringify({ choices: [{ index: 0, delta }] }) + '\n\n');
    }
    return body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream({
      transform(chunk, controller) {
        var lines = (buffer + chunk).split('\n');
        buffer = lines.pop();
        for (var line of lines) emit(line, controller);
      },
      flush(controller) { if (buffer) emit(buffer, controller); },
    })).pipeThrough(new TextEncoderStream());
  }

  function responsesCall(item) {
    if (!(item.call_id || item.id) || !item.name) throw new TypeError('Responses function_call 缺少 call_id 或 name');
    return { id: item.call_id || item.id, type: 'function', function: { name: item.name, arguments: item.arguments || '' } };
  }

  function assertResponsesSuccess(data) {
    if (data.type === 'error' || data.type === 'response.failed' || data.error || data.status === 'failed') {
      throw new Error(data.error?.message || data.response?.error?.message || data.message || 'Responses API 请求失败');
    }
  }

  function responsesStream(body) {
    var buffer = '';
    var slots = [];
    var byIndex = new Map();
    var byId = new Map();
    var sawTextDelta = false;
    var completedMessages = new Map();
    var finished = false;
    function chunk(controller, delta, finish) {
      controller.enqueue('data: ' + JSON.stringify({ choices: [{ index: 0, delta: delta, finish_reason: finish ?? null }] }) + '\n\n');
    }
    function slotFor(item, outputIndex, itemId, controller) {
      var slot = byId.get(itemId || item?.id) || byIndex.get(outputIndex);
      if (!slot) {
        if (!item || item.type !== 'function_call') throw new Error('Responses 工具参数增量缺少 function_call 起始项');
        var call = responsesCall(item);
        slot = { index: slots.length, streamed: false, sentArguments: false };
        slots.push(slot);
        chunk(controller, { tool_calls: [{ index: slot.index, ...call, function: { name: call.function.name, arguments: '' } }] });
      }
      if (outputIndex != null) byIndex.set(outputIndex, slot);
      if (itemId || item?.id) byId.set(itemId || item.id, slot);
      return slot;
    }
    function finishItem(item, index, controller) {
      if (item?.type === 'message') completedMessages.set(item.id ?? index, extractAssistantText({ output: [item] }));
      if (item?.type !== 'function_call') return;
      var slot = slotFor(item, index, item.id, controller);
      if (!slot.streamed && !slot.sentArguments && item.arguments) {
        chunk(controller, { tool_calls: [{ index: slot.index, function: { arguments: item.arguments } }] });
        slot.sentArguments = true;
      }
    }
    function finish(controller, response) {
      if (finished) return;
      if (response) {
        assertResponsesSuccess(response);
        (response.output || []).forEach(function (item, i) { finishItem(item, i, controller); });
      }
      if (!sawTextDelta) {
        var completedText = [...completedMessages.values()].join('');
        var text = response ? extractAssistantText(response) || completedText : completedText;
        if (text) chunk(controller, { content: text });
      }
      chunk(controller, {}, slots.length ? 'tool_calls' : finishReason(response) || 'stop');
      controller.enqueue('data: [DONE]\n\n');
      finished = true;
    }
    function emit(frame, controller) {
      if (finished || !frame.trim()) return;
      var lines = frame.split('\n');
      var payload = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
      if (!payload) return;
      if (payload.trim() === '[DONE]') { finish(controller); return; }
      var evt = JSON.parse(payload);
      if (!evt.type) evt.type = lines.find(line => line.startsWith('event:'))?.slice(6).trim();
      assertResponsesSuccess(evt);
      if (evt.type === 'response.output_text.delta') {
        if (typeof evt.delta !== 'string') throw new TypeError('Responses 文本 delta 必须是字符串');
        sawTextDelta = true;
        chunk(controller, { content: evt.delta });
      } else if (evt.type === 'response.output_item.added' && evt.item?.type === 'function_call') {
        slotFor(evt.item, evt.output_index, evt.item.id, controller);
      } else if (evt.type === 'response.function_call_arguments.delta') {
        if (typeof evt.delta !== 'string') throw new TypeError('Responses 工具参数 delta 必须是字符串');
        var slot = slotFor(null, evt.output_index, evt.item_id, controller);
        chunk(controller, { tool_calls: [{ index: slot.index, function: { arguments: evt.delta } }] });
        slot.streamed = true;
      } else if (evt.type === 'response.output_item.done') {
        finishItem(evt.item, evt.output_index, controller);
      } else if (evt.type === 'response.completed' || evt.type === 'response.done') {
        finish(controller, evt.response);
      }
    }
    return body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream({
      transform(value, controller) {
        // 在完整行到达后统一 CRLF，保留跨网络分片的 CR。
        buffer += value;
        var boundary;
        while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
          var frame = buffer.slice(0, boundary.index).replace(/\r\n/g, '\n');
          buffer = buffer.slice(boundary.index + boundary[0].length);
          emit(frame, controller);
        }
      },
      flush(controller) {
        if (buffer.trim()) emit(buffer.replace(/\r\n/g, '\n'), controller);
        finish(controller);
      },
    })).pipeThrough(new TextEncoderStream());
  }

  async function bridgeResponsesResponse(res, stream) {
    if (stream && !/application\/json/i.test(res.headers.get('content-type'))) {
      if (!res.body) throw new Error('Responses 流式响应缺少 body');
      return new Response(responsesStream(res.body), { status: res.status, headers: { 'Content-Type': 'text/event-stream' } });
    }
    var data = await res.json();
    assertResponsesSuccess(data);
    var message = { role: 'assistant', content: extractAssistantText(data) };
    var calls = (data.output || []).filter(item => item.type === 'function_call').map(responsesCall);
    if (calls.length) message.tool_calls = calls;
    return Response.json({ choices: [{ index: 0, message: message, finish_reason: calls.length ? 'tool_calls' : finishReason(data) || 'stop' }] }, { status: res.status });
  }

  async function bridgeResponse(res, protocol, stream) {
    if (protocol === 'openai-responses') return bridgeResponsesResponse(res, stream);
    if (protocol !== 'claude' && protocol !== 'gemini') return res;
    if (stream && !/application\/json/i.test(res.headers.get('content-type'))) {
      if (protocol === 'gemini') return res;
      return new Response(claudeStream(res.body), { status: res.status, headers: { 'Content-Type': 'text/event-stream' } });
    }
    var data = await res.json();
    if (protocol === 'gemini') {
      if (!data.responseContent && data.candidates?.[0]?.content) data.responseContent = data.candidates[0].content;
    } else if (Array.isArray(data.content)) {
      var message = { role: 'assistant', content: extractAssistantText(data) };
      var calls = data.content.filter(b => b.type === 'tool_use').map(b => claudeCall(b, JSON.stringify(b.input)));
      if (calls.length) message.tool_calls = calls;
      data = { choices: [{ index: 0, message, finish_reason: finishReason(data) || 'stop' }] };
    }
    return Response.json(data, { status: res.status });
  }

  async function chatOnce(trial, opts, nativeFetch) {
    opts = opts || {};
    var protocol = getProtocol(trial);
    var body = buildChatBody(trial, opts);
    if (nativeFetch) bridgeTools(body, opts, protocol);
    var urls = chatUrlCandidates(trial);
    return tryUrls(urls, async function (url) {
      var headers = authHeaders(Object.assign({}, trial, { mode: trial.mode, resolvedMode: trial.mode }));
      var postUrl = withGeminiKeyQuery(url, trial);

      async function postBody(payload) {
        var res = await fetchEndpoint(postUrl, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(payload),
          signal: opts.signal,
        }, trial, nativeFetch);
        if (!res.ok) {
          var errText = await res.text();
          var apiErr = makeApiError(res.status, errText, res.statusText, url);
          if (
            isSamplingRejectedError(res.status, errText) &&
            (payload.temperature != null ||
              payload.top_p != null ||
              payload.frequency_penalty != null ||
              payload.presence_penalty != null ||
              (payload.generationConfig &&
                (payload.generationConfig.temperature != null || payload.generationConfig.topP != null)))
          ) {
            console.warn('[SummerNight Plus] 采样参数被拒，省略后重试');
            var retryBody = Object.assign({}, payload);
            stripSamplingParams(retryBody);
            if (retryBody.generationConfig) {
              delete retryBody.generationConfig.temperature;
              delete retryBody.generationConfig.topP;
            }
            return postBody(retryBody);
          }
          throw apiErr;
        }

        if (nativeFetch) {
          if (/text\/html/i.test(res.headers.get('content-type') || '')) throw makeApiError(res.status, await res.text(), '返回非 JSON', url);
          return bridgeResponse(res, protocol, trial.stream);
        }
        return { url: url, content: await readReply(res, trial, opts, protocol, url), trial: trial };
      }

      return postBody(body);
    });
  }

  async function readReply(res, trial, opts, protocol, url) {
    if (!res.ok) throw makeApiError(res.status, await res.text(), res.statusText, url);
    var type = res.headers.get('content-type') || '';
    if (trial.stream && !/application\/json|text\/html/i.test(type) && res.body && typeof res.body.getReader === 'function') {
      var acc = await readChatStream(res, opts.onDelta, protocol);
      if (opts.streamMetrics) Object.assign(opts.streamMetrics, {streamed: acc.chunkCount > 0, chunkCount: acc.chunkCount});
      if (!acc.chunkCount && acc.raw.trim() && !/^\s*data:\s*\[DONE\]/.test(acc.raw)) throw makeApiError(res.status, acc.raw, '返回非 JSON', url);
      if (!acc.content.trim()) throw makeEmptyError(acc.reason, acc.raw);
      rejectIfUpstreamErrorContent(acc.content, res.status);
      return acc.content;
    }
    var text = await res.text();
    if (!text.trim()) throw makeEmptyError('', text);
    var payload;
    try { payload = JSON.parse(text); }
    catch (error) { throw makeApiError(res.status, text, '返回非 JSON', url); }
    if (payload?.error || payload?.status === 'failed') throw makeApiError(res.status, text, 'API error', url);
    var full = extractAssistantText(payload);
    if (!full.trim()) throw makeEmptyError(finishReason(payload), text);
    rejectIfUpstreamErrorContent(full, res.status);
    if (opts.onDelta) opts.onDelta(full);
    return full;
  }

  function streamLooksFinished(text) {
    var raw = String(text || '');
    if (!raw) return false;
    if (hasXmlPair(raw, 'summernight')) return true;
    if (hasXmlPair(raw, 'line_message')) return true;
    if (hasXmlPair(raw, 'line_call')) return true;
    if (hasXmlPair(raw, 'twitter_message')) return true;
    if (hasXmlPair(raw, 'twitch_message')) return true;
    return false;
  }

  function consumeSseLine(line, protocol, acc) {
    line = String(line || '').replace(/\r$/, '');
    if (!line.startsWith('data:')) return false;
    var payload = line.slice(5).trim();
    if (!payload) return false;
    if (payload === '[DONE]') return true;
    var json;
    try { json = JSON.parse(payload); }
    catch (error) { throw makeApiError(200, payload, '返回非 JSON'); }
    acc.chunkCount++;
    if (json?.error || json?.type === 'error' || json?.type === 'response.failed') throw makeApiError(200, JSON.stringify(json), 'API error');
    var reason = finishReason(json);
    if (reason) acc.reason = reason;
    var delta = extractStreamDelta(json, protocol);
    if (protocol === 'openai-responses' && !acc.content && /^response\.(completed|incomplete)$/.test(json.type)) delta = extractAssistantText(json.response);
    if (delta) {
      acc.content += delta;
      if (acc.onDelta) acc.onDelta(acc.content, delta);
    }
    return json.type === 'message_stop' || /^response\.(completed|incomplete)$/.test(json.type || '');
  }

  async function readChatStream(res, onDelta, protocol) {
    protocol = normalizeProtocol(protocol);
    var reader = res.body.getReader();
    var decoder = new TextDecoder('utf-8');
    var buf = '';
    var acc = { content: '', onDelta: onDelta, reason: '', chunkCount: 0, raw: '' };
    var idleTimer = null;
    var stopped = false;

    function stopStream() {
      if (stopped) return;
      stopped = true;
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      try {
        reader.cancel();
      } catch (e) {}
    }

    function armIdleStop() {
      if (idleTimer || !streamLooksFinished(acc.content)) return;
      idleTimer = setTimeout(function () {
        stopStream();
      }, 600);
    }

    try {
      while (!stopped) {
        var chunk = await reader.read();
        if (!chunk || chunk.done) break;
        var decoded = decoder.decode(chunk.value, { stream: true });
        if (acc.raw.length < 32768) acc.raw += decoded.slice(0, 32768 - acc.raw.length);
        buf += decoded;
        var parts = buf.split('\n');
        buf = parts.pop() || '';
        var ended = false;
        for (var i = 0; i < parts.length; i++) {
          if (consumeSseLine(parts[i], protocol, acc)) {
            ended = true;
            break;
          }
        }
        if (!ended && /^data:\s*\[DONE\]\s*$/i.test(buf.trim())) {
          ended = true;
          buf = '';
        }
        if (ended) {
          stopStream();
          break;
        }
        armIdleStop();
      }
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      try {
        buf += decoder.decode();
      } catch (e) {}
      if (buf) consumeSseLine(buf, protocol, acc);
    }
    return acc;
  }

  function persistSuccess(cfg, trial, patch) {
    var store = loadStore();
    var id = (cfg && cfg.id) || store.activeProfileId;
    var idx = findProfileIndex(store, id);
    if (idx < 0) idx = findProfileIndex(store, store.activeProfileId);
    if (idx < 0) idx = 0;
    var prev = store.profiles[idx] || createProfile({ name: '默认' });
    var next = normalizeConfig(
      Object.assign({}, prev, trial || {}, patch || {}, {
        id: prev.id,
        name: prev.name,
        enabled: prev.enabled !== false,
        mode: 'direct',
        resolvedMode: 'direct',
      }),
    );
    store.profiles[idx] = next;
    saveStore(store);
    return next;
  }

  function logChatCompletionRequest(opts, extra) {
    var messages = (opts && opts.messages) || [];
    var payload = Object.assign(
      {
        messages: messages.map(function (m) {
          return {
            role: m && m.role,
            content: m && m.content,
          };
        }),
      },
      extra || {},
    );
    try {
      console.groupCollapsed('Chat Completion request: ' + messages.length + ' messages');
      console.log(payload);
      console.groupEnd();
    } catch (e) {
      console.log('Chat Completion request:', payload);
    }
  }

  /**
   * @param {{messages: Array<{role:string,content:string}>, signal?: AbortSignal, onDelta?: function, route?: string, profileId?: string}} opts
   */
  async function chat(opts) {
    opts = opts || {};
    var helper = window.天青_tavernHelper;
    ensureGatewayRegistered();
    var ac = new AbortController();
    var abort = () => ac.abort(opts.signal.reason);
    if (opts.signal?.aborted) abort();
    else opts.signal?.addEventListener('abort', abort, { once: true });
    var unregister = helper?.setActiveAbortController(ac, opts.notifyStopped);
    try {
      ac.signal.throwIfAborted();
      var result = await requestChat({ ...opts, signal: ac.signal });
      ac.signal.throwIfAborted();
      return result;
    } finally {
      opts.signal?.removeEventListener('abort', abort);
      unregister?.();
    }
  }

  async function requestChat(opts) {
    opts = opts || {};
    var cfg = assertConfig(resolveConfig(opts.route, opts.profileId));
    var compat = isCompatAngleMode();
    if (compat) opts = wrapCompatChatOpts(opts);

    logChatCompletionRequest(opts, {
      model: cfg.model,
      temperature: cfg.temperature,
      max_tokens: cfg.maxTokens,
      top_p: cfg.topP,
      stream: !!cfg.stream,
      route: opts.route || '',
      profileId: cfg.id,
      profileName: cfg.name,
      compatAngleBrackets: compat,
    });

    var trial = buildTrialConfig(cfg, 'direct');
    var helper = window.天青_tavernHelper;
    if (helper && cfg.stream) {
      var onDelta = opts.onDelta;
      opts.onDelta = function (full, delta) {
        onDelta?.(full, delta);
        void helper.TavernHelper.eventEmit(helper.tavern_events.STREAM_TOKEN_RECEIVED, full);
      };
    }
    if (helper?.isEnabled() && helper.hasExternalFetchHook()) {
      var id = String(++requestSequence);
      gatewayContextMap.set(id, { cfg, opts, signal: opts.signal });
      try {
        var res = await window.fetch('/api/backends/chat-completions/generate?tq_req=' + encodeURIComponent(id), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: opts.signal,
          body: JSON.stringify({
            model: cfg.model || 'gpt-4o', messages: opts.messages, stream: Boolean(cfg.stream),
            temperature: cfg.temperature, top_p: cfg.topP, max_tokens: cfg.maxTokens,
            frequency_penalty: cfg.frequencyPenalty, presence_penalty: cfg.presencePenalty,
            tools: opts.tools, tool_choice: opts.tool_choice,
          }),
        });
        var content = await readReply(res, trial, opts, 'openai');
        return compat ? decodeCompatAngles(content) : content;
      } finally {
        gatewayContextMap.delete(id);
      }
    }
    var hit = await chatOnce(trial, opts);
    persistSuccess(cfg, trial, {
      chatPath: hit.url,
      baseUrl: inferBaseFromChatUrl(hit.url) || cfg.baseUrl,
    });
    return compat ? decodeCompatAngles(hit.content) : hit.content;
  }

  async function listModels(a, b) {
    var signal;
    var profileId;
    if (
      a &&
      typeof a === 'object' &&
      !(typeof AbortSignal !== 'undefined' && a instanceof AbortSignal) &&
      ('profileId' in a || 'signal' in a)
    ) {
      signal = a.signal;
      profileId = a.profileId;
    } else {
      signal = a;
      profileId = b;
    }
    var cfg = assertConfig(profileId ? resolveConfig(null, profileId) : loadConfig());
    var trial = buildTrialConfig(cfg, 'direct');
    var protocol = getProtocol(trial);
    try {
      var hit = await listModelsOnce(trial, signal);
      var root = inferBaseFromModelsUrl(hit.url) || cfg.baseUrl;
      var chatPath = '';
      if (root) {
        var modelsUrl = sanitizeEndpointUrl(hit.url).replace(/\?.*$/, '');
        if (protocol === 'claude') {
          if (rootEndsWithV1(root)) chatPath = root + '/messages';
          else if (/\/v1\//i.test(modelsUrl)) chatPath = root + '/v1/messages';
          else chatPath = root + '/messages';
        } else if (protocol === 'openai-responses') {
          chatPath = chatUrlCandidates(cfg)[0] || '';
        } else if (protocol === 'gemini') {
          chatPath = '';
        } else if (rootEndsWithV1(root)) {
          chatPath = root + '/chat/completions';
        } else if (/\/v1\//i.test(modelsUrl)) {
          chatPath = root + '/v1/chat/completions';
        } else {
          chatPath = root + '/chat/completions';
        }
      }
      persistSuccess(cfg, trial, {
        modelsPath: hit.url,
        chatPath: chatPath,
        baseUrl: root,
      });
      return hit.ids;
    } catch (e) {
      throw e;
    }
  }

  async function testMessage(a) {
    var signal;
    var profileId = '';
    if (
      a &&
      typeof a === 'object' &&
      !(typeof AbortSignal !== 'undefined' && a instanceof AbortSignal) &&
      ('profileId' in a || 'signal' in a)
    ) {
      signal = a.signal;
      profileId = a.profileId || '';
    } else {
      signal = a;
    }
    return chat({
      messages: [{ role: 'user', content: 'ping' }],
      signal: signal,
      profileId: profileId,
    });
  }

  async function testStream(profileOverride) {
    var cfg = assertConfig(normalizeConfig(profileOverride?.profileId ? resolveConfig(null, profileOverride.profileId) : profileOverride || loadConfig()));
    var trial = Object.assign({}, cfg, { stream: true, maxTokens: 16, reasoningEffort: 'minimal' });
    var metrics = { streamed: false, chunkCount: 0 };
    var started = Date.now();
    var signal = AbortSignal.timeout(30000);
    var hit = await chatOnce(trial, { messages: [{ role: 'user', content: 'Reply only OK.' }], signal, streamMetrics: metrics });
    return { ok: metrics.streamed && metrics.chunkCount > 0, streamed: metrics.streamed, chunkCount: metrics.chunkCount,
      sampleText: hit.content.slice(0, 120), latencyMs: Date.now() - started, proxyMode: cfg.proxyMode, protocol: cfg.protocol };
  }

  window.天青_api = {
    DEFAULTS: DEFAULTS,
    ROUTE_KEYS: ROUTE_KEYS,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    loadStore: loadStore,
    saveStore: saveStore,
    normalizeConfig: normalizeConfig,
    normalizeStore: normalizeStore,
    listProfiles: listProfiles,
    resolveConfig: resolveConfig,
    setActiveProfile: setActiveProfile,
    setDefaultProfile: setDefaultProfile,
    setRoute: setRoute,
    addProfile: addProfile,
    duplicateProfile: duplicateProfile,
    removeProfile: removeProfile,
    moveProfile: moveProfile,
    chat: chat,
    listModels: listModels,
    testMessage: testMessage,
    testStream: testStream,
    wrapEndpointProxy: wrapEndpointProxy,
    makeNetworkError: makeNetworkError,
    makeEmptyError: makeEmptyError,
    modeProbeOrder: modeProbeOrder,
    isDefinitiveUpstreamError: isDefinitiveUpstreamError,
    isAbortError: isAbortError,
    makeApiError: makeApiError,
    makeFormatError: makeFormatError,
    hasXmlPair: hasXmlPair,
    reportFormatError: reportFormatError,
    isCompatAngleMode: isCompatAngleMode,
    encodeCompatAngles: encodeCompatAngles,
    decodeCompatAngles: decodeCompatAngles,
  };
})();
