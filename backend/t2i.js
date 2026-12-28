/**
 * 文生图核心调度与多后端适配器（Banana/GPT AI生图 + NovelAI 双分支）
 * 对外：window.天青_t2i
 */
(function () {
  var KEY = 'tq_plus_t2i';

  var DEFAULT_NAI_NEGATIVE =
    'lowres, {bad}, error, fewer, extra, missing, worst quality, jpeg artifacts, bad quality, watermark, unfinished, displeasing, chromatic aberration, signature, extra digits, artistic error, username, scan, [abstract]';
  var NAI_MODEL_PRESETS = {
    'nai-diffusion-5-full': {
      sampler: 'k_euler_ancestral',
      noiseSchedule: 'karras',
      v5Schedule: 'none',
      steps: 23,
      scale: 7,
      cfgRescale: 0,
      effort: 'high',
      variety: false,
      ucPreset: 'heavy',
    },
    'nai-diffusion-5-curated': {
      sampler: 'k_euler_ancestral',
      noiseSchedule: 'karras',
      v5Schedule: 'none',
      steps: 23,
      scale: 7,
      cfgRescale: 0,
      effort: 'high',
      variety: false,
      ucPreset: 'heavy',
    },
    'nai-diffusion-4-5-full': {
      sampler: 'k_euler',
      noiseSchedule: 'karras',
      v5Schedule: 'none',
      steps: 23,
      scale: 5,
      cfgRescale: 0,
      effort: 'high',
      variety: false,
      ucPreset: 'heavy',
    },
    'nai-diffusion-4-5-curated': {
      sampler: 'k_euler',
      noiseSchedule: 'karras',
      v5Schedule: 'none',
      steps: 23,
      scale: 5,
      cfgRescale: 0,
      effort: 'high',
      variety: false,
      ucPreset: 'heavy',
    },
    'nai-diffusion-4-full': {
      sampler: 'k_euler_ancestral',
      noiseSchedule: 'karras',
      v5Schedule: 'none',
      steps: 28,
      scale: 5.5,
      cfgRescale: 0,
      effort: 'high',
      variety: false,
      ucPreset: 'heavy',
    },
    'nai-diffusion-3': {
      sampler: 'k_euler_ancestral',
      noiseSchedule: 'native',
      v5Schedule: 'none',
      steps: 28,
      scale: 5.5,
      cfgRescale: 0,
      effort: 'high',
      variety: false,
      ucPreset: 'heavy',
    },
  };

  var NAI_UC_MAP = {
    none: { v5Tag: 0, legacyInt: 3 },
    heavy: { v5Tag: 1, legacyInt: 0 },
    furry_focus: { v5Tag: 2, legacyInt: 2 },
    light: { v5Tag: 3, legacyInt: 1 },
    human_focus: { v5Tag: 4, legacyInt: 2 },
  };

  var DEFAULTS = {
    enabled: true,
    cgEnabled: true,
    phoneEnabled: true,
    twitchEnabled: false,
    twitchDynamic: false,
    twitchFrameLimit: 3,
    autoSave: true,
    /** 涉及天青出镜时是否补全外貌锚点（已移除 UI 开关，默认关闭） */
    characterAnchor: false,
    /** 双分支同时开启时的优先通道：'auto' | 'banana' | 'novelai' */
    preferredProvider: 'auto',
    banana: {
      enabled: true,
      /** 'openai' (/v1/images/generations) | 'openai-chat' (/v1/chat/completions) | 'gemini' */
      protocol: 'openai',
      baseUrl: '',
      apiKey: '',
      model: 'gpt-image-1',
      endpointPath: '',
      quality: 'high',
      proxyPrefix: '',
    },
    novelai: {
      enabled: false,
      baseUrl: 'https://image.novelai.net',
      proxyPrefix: '',
      apiKey: '',
      model: 'nai-diffusion-5-full',
      effort: 'high',
      sampler: 'k_euler_ancestral',
      noiseSchedule: 'karras',
      v5Schedule: 'none',
      steps: 23,
      scale: 7,
      cfgRescale: 0,
      variety: false,
      ucPreset: 'heavy',
      qualityToggle: true,
      stylePrompt: '',
      negativePrompt: DEFAULT_NAI_NEGATIVE,
    },
  };

  var RATIO_MAP = {
    '16:9': { openai: '1536x1024', dalle3: '1792x1024', gemini: '16:9', naiW: 1216, naiH: 832 },
    '9:16': { openai: '1024x1536', dalle3: '1024x1792', gemini: '9:16', naiW: 832, naiH: 1216 },
    '4:3': { openai: '1536x1024', dalle3: '1792x1024', gemini: '4:3', naiW: 1152, naiH: 896 },
    '3:4': { openai: '1024x1536', dalle3: '1024x1792', gemini: '3:4', naiW: 896, naiH: 1152 },
    '3:2': { openai: '1536x1024', dalle3: '1792x1024', gemini: '3:2', naiW: 1216, naiH: 832 },
    '2:3': { openai: '1024x1536', dalle3: '1024x1792', gemini: '2:3', naiW: 832, naiH: 1216 },
    '1:1': { openai: '1024x1024', dalle3: '1024x1024', gemini: '1:1', naiW: 1024, naiH: 1024 },
  };

  var jobStates = Object.create(null);
  var jobPromises = Object.create(null);
  var listeners = [];
  var naiWorkingUrlCache = Object.create(null);
  function clone(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (e) {
      return Object.assign({}, obj);
    }
  }

  function clampNum(n, min, max, fb) {
    var v = Number(n);
    if (!isFinite(v)) return fb;
    return Math.max(min, Math.min(max, v));
  }

  function sanitizeUrl(u) {
    return String(u || '')
      .trim()
      .replace(/\/+$/, '');
  }
  function normalizeUcPreset(val) {
    if (typeof val === 'number') {
      if (val === 0) return 'heavy';
      if (val === 1) return 'light';
      if (val === 2) return 'human_focus';
      if (val === 3) return 'none';
      if (val === 4) return 'furry_focus';
    }
    var key = String(val == null ? 'heavy' : val)
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    if (key === 'humanfocus') return 'human_focus';
    if (key === 'furryfocus') return 'furry_focus';
    return NAI_UC_MAP[key] ? key : 'heavy';
  }

  function getNovelAIModelPreset(model) {
    var m = String(model || '').trim();
    return clone(NAI_MODEL_PRESETS[m] || NAI_MODEL_PRESETS['nai-diffusion-4-5-full']);
  }

  function normalizeConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var bSrc = src.banana && typeof src.banana === 'object' ? src.banana : {};
    var nSrc = src.novelai && typeof src.novelai === 'object' ? src.novelai : {};

    var bProto = String(bSrc.protocol || DEFAULTS.banana.protocol).toLowerCase();
    if (bProto !== 'openai' && bProto !== 'openai-chat' && bProto !== 'gemini') {
      bProto = DEFAULTS.banana.protocol;
    }

    var pref = String(src.preferredProvider || DEFAULTS.preferredProvider).toLowerCase();
    if (pref !== 'auto' && pref !== 'banana' && pref !== 'novelai') {
      pref = 'auto';
    }

    var effort = String(nSrc.effort || DEFAULTS.novelai.effort).toLowerCase();
    if (effort !== 'high' && effort !== 'medium') effort = 'high';

    var v5Schedule = String(nSrc.v5Schedule || DEFAULTS.novelai.v5Schedule).toLowerCase();
    if (['none', 'native', 'karras', 'exponential', 'polyexponential'].indexOf(v5Schedule) === -1) {
      v5Schedule = 'none';
    }

    return {
      enabled: src.enabled !== false,
      cgEnabled: src.cgEnabled !== false,
      phoneEnabled: src.phoneEnabled !== false,
      twitchEnabled: src.twitchEnabled === true,
      twitchDynamic: src.twitchDynamic === true,
      twitchFrameLimit: Math.floor(clampNum(src.twitchFrameLimit, 1, 6, DEFAULTS.twitchFrameLimit)),
      autoSave: src.autoSave !== false,
      characterAnchor: false,
      preferredProvider: pref,
      banana: {
        enabled: bSrc.enabled !== false,
        protocol: bProto,
        baseUrl: sanitizeUrl(bSrc.baseUrl != null ? bSrc.baseUrl : DEFAULTS.banana.baseUrl),
        apiKey: String(bSrc.apiKey || '').trim(),
        model: String(bSrc.model || DEFAULTS.banana.model).trim() || DEFAULTS.banana.model,
        endpointPath: String(bSrc.endpointPath || '').trim(),
        quality: String(bSrc.quality || DEFAULTS.banana.quality).trim() || 'high',
        proxyPrefix: sanitizeUrl(bSrc.proxyPrefix || ''),
      },
      novelai: {
        enabled: !!nSrc.enabled,
        baseUrl: sanitizeUrl(nSrc.baseUrl || DEFAULTS.novelai.baseUrl) || DEFAULTS.novelai.baseUrl,
        proxyPrefix: sanitizeUrl(nSrc.proxyPrefix || ''),
        apiKey: String(nSrc.apiKey || '').trim(),
        model: String(nSrc.model || DEFAULTS.novelai.model).trim() || DEFAULTS.novelai.model,
        effort: effort,
        sampler: String(nSrc.sampler || DEFAULTS.novelai.sampler).trim() || DEFAULTS.novelai.sampler,
        noiseSchedule:
          String(nSrc.noiseSchedule || DEFAULTS.novelai.noiseSchedule).trim() ||
          DEFAULTS.novelai.noiseSchedule,
        v5Schedule: v5Schedule,
        steps: Math.round(clampNum(nSrc.steps, 1, 50, DEFAULTS.novelai.steps)),
        scale: Math.round(clampNum(nSrc.scale, 1, 15, DEFAULTS.novelai.scale) * 10) / 10,
        cfgRescale: Math.round(clampNum(nSrc.cfgRescale, 0, 1, DEFAULTS.novelai.cfgRescale) * 100) / 100,
        variety: !!nSrc.variety,
        ucPreset: normalizeUcPreset(nSrc.ucPreset != null ? nSrc.ucPreset : DEFAULTS.novelai.ucPreset),
        qualityToggle: nSrc.qualityToggle !== false,
        stylePrompt: nSrc.stylePrompt != null ? String(nSrc.stylePrompt) : DEFAULTS.novelai.stylePrompt,
        negativePrompt:
          nSrc.negativePrompt != null ? String(nSrc.negativePrompt) : DEFAULTS.novelai.negativePrompt,
      },
    };
  }

  function loadConfig() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return normalizeConfig(DEFAULTS);
      return normalizeConfig(JSON.parse(raw));
    } catch (e) {
      return normalizeConfig(DEFAULTS);
    }
  }

  function saveConfig(cfg) {
    var norm = normalizeConfig(cfg);
    try {
      localStorage.setItem(KEY, JSON.stringify(norm));
    } catch (e) {
      console.warn('[天青] 保存文生图设置失败', e);
    }
    return norm;
  }

  function updateConfig(patch) {
    var cur = loadConfig();
    var p = patch || {};
    if (p.banana && typeof p.banana === 'object') {
      cur.banana = Object.assign({}, cur.banana, p.banana);
    }
    if (p.novelai && typeof p.novelai === 'object') {
      cur.novelai = Object.assign({}, cur.novelai, p.novelai);
    }
    Object.keys(p).forEach(function (k) {
      if (k !== 'banana' && k !== 'novelai') cur[k] = p[k];
    });
    return saveConfig(cur);
  }
  function isSceneEnabled(scene) {
    var cfg = loadConfig();
    if (!cfg.enabled) return false;
    if (!cfg.banana.enabled && !cfg.novelai.enabled) return false;
    if (scene === 'cg') return !!cfg.cgEnabled;
    if (scene === 'line' || scene === 'twitter') return !!cfg.phoneEnabled;
    if (scene === 'twitch') return cfg.twitchEnabled;
    return true;
  }

  function getActiveProviders(cfg, overrideProvider) {
    var c = cfg || loadConfig();
    var list = [];
    if (overrideProvider === 'banana') {
      if (c.banana.enabled) list.push('banana');
      return list;
    }
    if (overrideProvider === 'novelai') {
      if (c.novelai.enabled) list.push('novelai');
      return list;
    }
    if (c.preferredProvider === 'novelai') {
      if (c.novelai.enabled) list.push('novelai');
      if (c.banana.enabled) list.push('banana');
    } else {
      if (c.banana.enabled) list.push('banana');
      if (c.novelai.enabled) list.push('novelai');
    }
    return list;
  }

  function normalizeRatio(ratio) {
    var r = String(ratio || '').trim();
    if (RATIO_MAP[r]) return r;
    if (/^\d+\s*[:x×]\s*\d+$/i.test(r)) {
      var parts = r.split(/[:x×]/i);
      var w = Number(parts[0]);
      var h = Number(parts[1]);
      if (w > 0 && h > 0) {
        var ar = w / h;
        if (ar > 1.55) return '16:9';
        if (ar > 1.15) return '4:3';
        if (ar < 0.65) return '9:16';
        if (ar < 0.88) return '3:4';
        return '1:1';
      }
    }
    return '16:9';
  }

  function enrichPrompt(rawPrompt) {
    return String(rawPrompt || '').trim();
  }
  function applyProxyPrefix(targetUrl, proxyPrefix) {
    var p = sanitizeUrl(proxyPrefix);
    if (!p) return targetUrl;
    return p + '/' + targetUrl;
  }

  function joinUrl(base, path) {
    var b = sanitizeUrl(base);
    var p = String(path || '').trim();
    if (!p) return b;
    if (/^https?:\/\//i.test(p)) return p;
    if (p.charAt(0) !== '/') p = '/' + p;
    return b + p;
  }

  function base64ToBlob(b64, mime) {
    var clean = String(b64 || '').replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    var bin = atob(clean);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime || 'image/png' });
  }

  /**
   * 统一解码 NovelAI 返回体：支持裸 PNG/JPEG/WEBP、ZIP、Base64 字符串、JSON 包装及 HTML/JSON 错误识别
   */
  async function decodeNovelAIResponseBuffer(buf, contentType) {
    var ctype = String(contentType || '').toLowerCase();
    var u8 = new Uint8Array(buf);
    if (!u8.length) throw new Error('NovelAI 返回空响应');

    if (u8.length >= 4 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) {
      return new Blob([u8], { type: 'image/png' });
    }
    if (u8.length >= 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
      return new Blob([u8], { type: 'image/jpeg' });
    }
    if (
      u8.length >= 12 &&
      u8[0] === 0x52 &&
      u8[1] === 0x49 &&
      u8[2] === 0x46 &&
      u8[3] === 0x46 &&
      u8[8] === 0x57 &&
      u8[9] === 0x45 &&
      u8[10] === 0x42 &&
      u8[11] === 0x50
    ) {
      return new Blob([u8], { type: 'image/webp' });
    }
    if (ctype.indexOf('image/') === 0) {
      return new Blob([u8], { type: ctype.split(';')[0] });
    }

    if (!(u8.length >= 2 && u8[0] === 0x50 && u8[1] === 0x4b)) {
      var text = '';
      try {
        text = new TextDecoder().decode(u8).trim();
      } catch (e) {}
      if (text) {
        if (/^data:image\//i.test(text)) {
          var mm = text.match(/^data:(image\/[^;]+);base64,/i);
          return base64ToBlob(text, mm ? mm[1] : 'image/png');
        }
        if (text.indexOf('iVBORw0KGgo') === 0) {
          return base64ToBlob(text, 'image/png');
        }
        if (text.indexOf('UEsDB') === 0) {
          var zipBin = atob(text.replace(/\s+/g, ''));
          var zipArr = new Uint8Array(zipBin.length);
          for (var zi = 0; zi < zipBin.length; zi++) zipArr[zi] = zipBin.charCodeAt(zi);
          buf = zipArr.buffer;
          u8 = zipArr;
        } else if (text.charAt(0) === '{') {
          var parsed;
          try {
            parsed = JSON.parse(text);
          } catch (je) {
            throw new Error('NovelAI 返回无效 JSON: ' + text);
          }
          var b64 = (parsed.images && parsed.images[0]) || parsed.image;
          if (b64) return base64ToBlob(b64, 'image/png');
          var msg =
            parsed.message ||
            (parsed.error && parsed.error.message) ||
            parsed.error ||
            parsed.detail;
          throw new Error('NovelAI 返回错误: ' + (msg ? String(msg) : text));
        } else if (/^<!doctype|^<html/i.test(text)) {
          var tm = text.match(/<title[^>]*>([^<]+)<\/title>/i);
          throw new Error(
            'NovelAI 端点返回了 HTML 页面而非图片' + (tm ? '（' + tm[1].trim() + '）' : '')
          );
        }
      }
    }

    if (u8.length < 30 || u8[0] !== 0x50 || u8[1] !== 0x4b) {
      throw new Error('NovelAI 返回的数据不是有效的 ZIP 或图片');
    }

    var view = new DataView(buf);
    var offset = 0;
    while (offset + 30 <= u8.length) {
      var sig = view.getUint32(offset, true);
      if (sig !== 0x04034b50) break;
      var flags = view.getUint16(offset + 6, true);
      var method = view.getUint16(offset + 8, true);
      var compSize = view.getUint32(offset + 18, true);
      var nameLen = view.getUint16(offset + 26, true);
      var extraLen = view.getUint16(offset + 28, true);
      var nameBytes = u8.slice(offset + 30, offset + 30 + nameLen);
      var fileName = new TextDecoder().decode(nameBytes);
      var dataStart = offset + 30 + nameLen + extraLen;

      var dataEnd = dataStart + compSize;
      if ((flags & 0x08) && compSize === 0) {
        dataEnd = u8.length;
        for (var k = dataStart; k + 4 <= u8.length; k++) {
          if (
            u8[k] === 0x50 &&
            u8[k + 1] === 0x4b &&
            (u8[k + 2] === 0x03 || u8[k + 2] === 0x01 || u8[k + 2] === 0x07)
          ) {
            dataEnd = k;
            break;
          }
        }
      }

      var payload = u8.slice(dataStart, dataEnd);
      if (/\.(png|webp|jpg|jpeg)$/i.test(fileName) || payload.length > 64) {
        var mime = /\.webp$/i.test(fileName)
          ? 'image/webp'
          : /\.jpe?g$/i.test(fileName)
          ? 'image/jpeg'
          : 'image/png';
        if (method === 0) {
          return new Blob([payload], { type: mime });
        }
        if (method === 8 && typeof DecompressionStream !== 'undefined') {
          var ds = new DecompressionStream('deflate-raw');
          var stream = new Blob([payload]).stream().pipeThrough(ds);
          var outBuf = await new Response(stream).arrayBuffer();
          return new Blob([outBuf], { type: mime });
        }
        throw new Error('当前浏览器不支持解压 NovelAI ZIP (method ' + method + ')');
      }
      offset = dataEnd;
    }
    throw new Error('NovelAI ZIP 中未找到图片文件');
  }

  async function extractErrorText(res) {
    try {
      var txt = await res.text();
      return txt.replace(/\s+/g, ' ').trim();
    } catch (e) {
      return '';
    }
  }

  async function fetchImageUrlAsBlob(url) {
    var r = await fetch(url);
    if (!r.ok) throw new Error('拉取生成图片失败: HTTP ' + r.status);
    return await r.blob();
  }

  function parseImageFromChatText(text) {
    var s = String(text || '');
    var mData = s.match(/data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+/i);
    if (mData) return { type: 'dataUri', value: mData[0] };
    var mUrl = s.match(/https?:\/\/[^\s)"'<>]+?\.(?:png|jpe?g|webp)(?:\?[^\s)"'<>]*)?/i);
    if (mUrl) return { type: 'url', value: mUrl[0] };
    var mMd = s.match(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/i);
    if (mMd) return { type: 'url', value: mMd[1] };
    return null;
  }

  function resolveBananaEndpoint(baseUrl, endpointPath, defaultTail) {
    var base = sanitizeUrl(baseUrl);
    if (!base) return '';
    if (endpointPath) return joinUrl(base, endpointPath);
    var low = base.toLowerCase();
    if (
      /\/images\/generations$/i.test(low) ||
      /\/chat\/completions$/i.test(low) ||
      /:generatecontent$/i.test(low)
    ) {
      return base;
    }
    if (defaultTail === 'gemini') {
      if (/\/v1beta$/i.test(low)) return base;
      if (/\/v1$/i.test(low)) return base.replace(/\/v1$/i, '') + '/v1beta';
      return base + '/v1beta';
    }
    if (/\/v\d+(?:beta)?$/i.test(low)) {
      return base + defaultTail;
    }
    return base + '/v1' + defaultTail;
  }

  async function extractImageFromBananaJson(data, proxyPrefix) {
    if (!data || typeof data !== 'object') return null;
    var item = (data.data && data.data[0]) || (data.images && data.images[0]) || null;
    if (item) {
      if (typeof item === 'string') {
        if (/^data:image\//i.test(item)) {
          var mm = item.match(/^data:(image\/[^;]+);base64,/i);
          return base64ToBlob(item, mm ? mm[1] : 'image/png');
        }
        if (/^https?:\/\//i.test(item)) {
          return await fetchImageUrlAsBlob(applyProxyPrefix(item, proxyPrefix));
        }
        return base64ToBlob(item, 'image/png');
      }
      if (item.b64_json) return base64ToBlob(item.b64_json, item.mime_type || 'image/png');
      if (item.url) {
        if (/^data:image\//i.test(item.url)) {
          var mm2 = item.url.match(/^data:(image\/[^;]+);base64,/i);
          return base64ToBlob(item.url, mm2 ? mm2[1] : 'image/png');
        }
        return await fetchImageUrlAsBlob(applyProxyPrefix(item.url, proxyPrefix));
      }
    }
    var cands = data.candidates || [];
    for (var i = 0; i < cands.length; i++) {
      var parts = (cands[i] && cands[i].content && cands[i].content.parts) || [];
      for (var j = 0; j < parts.length; j++) {
        var inline = parts[j].inlineData || parts[j].inline_data;
        if (inline && inline.data) {
          return base64ToBlob(inline.data, inline.mimeType || inline.mime_type || 'image/png');
        }
      }
    }
    return null;
  }

  async function fetchBananaModels(bCfg) {
    var cfg = bCfg || loadConfig().banana;
    var base = sanitizeUrl(cfg.baseUrl);
    if (!base) throw new Error('请先填写 Banana/GPT 接口地址');
    var url;
    if (/\/models$/i.test(base)) {
      url = base;
    } else if (/\/v\d+(?:beta)?$/i.test(base)) {
      url = base + '/models';
    } else {
      url = base.replace(/\/(images\/generations|chat\/completions)$/i, '') + (/\/v\d+/i.test(base) ? '/models' : '/v1/models');
    }
    var headers = {};
    if (cfg.apiKey) headers.Authorization = 'Bearer ' + cfg.apiKey;
    if (cfg.protocol === 'gemini' && cfg.apiKey && url.indexOf('key=') === -1) {
      url += (url.indexOf('?') === -1 ? '?' : '&') + 'key=' + encodeURIComponent(cfg.apiKey);
    }
    url = applyProxyPrefix(url, cfg.proxyPrefix);
    var res = await fetch(url, { method: 'GET', headers: headers });
    if (!res.ok) {
      var errTxt = await extractErrorText(res);
      throw new Error('拉取模型失败 (' + res.status + '): ' + errTxt);
    }
    var data = await res.json();
    var rawList = Array.isArray(data.data)
      ? data.data
      : Array.isArray(data.models)
      ? data.models
      : Array.isArray(data)
      ? data
      : [];
    var ids = [];
    for (var i = 0; i < rawList.length; i++) {
      var m = rawList[i];
      var id = typeof m === 'string' ? m : m && (m.id || m.name || m.model);
      if (id) {
        id = String(id).replace(/^models\//, '');
        if (ids.indexOf(id) === -1) ids.push(id);
      }
    }
    ids.sort();
    return ids;
  }

  async function callBananaOpenAiImages(prompt, ratioKey, bCfg) {
    var ratioInfo = RATIO_MAP[ratioKey] || RATIO_MAP['16:9'];
    var base = sanitizeUrl(bCfg.baseUrl);
    if (!base) throw new Error('Banana/GPT 未配置 Base URL');
    if (!bCfg.apiKey) throw new Error('Banana/GPT 未配置 API Key');

    var url = applyProxyPrefix(
      resolveBananaEndpoint(base, bCfg.endpointPath, '/images/generations'),
      bCfg.proxyPrefix
    );

    var isDalle3 = /dall-e-3/i.test(bCfg.model);
    var body = {
      model: bCfg.model || 'gpt-image-1',
      prompt: prompt,
      n: 1,
      size: isDalle3 ? ratioInfo.dalle3 : ratioInfo.openai,
    };
    if (/gpt-image/i.test(bCfg.model) && bCfg.quality) {
      body.quality = bCfg.quality;
    } else if (isDalle3) {
      body.response_format = 'b64_json';
    }

    var res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + bCfg.apiKey,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      var errTxt = await extractErrorText(res);
      throw new Error('Banana/GPT 接口错误 (' + res.status + '): ' + errTxt);
    }
    var data = await res.json();
    var blob = await extractImageFromBananaJson(data, bCfg.proxyPrefix);
    if (blob) return blob;
    throw new Error('Banana/GPT 返回格式不包含可解析的图片数据');
  }

  async function callBananaOpenAiChat(prompt, ratioKey, bCfg) {
    var base = sanitizeUrl(bCfg.baseUrl);
    if (!base) throw new Error('Banana/GPT 未配置 Base URL');
    if (!bCfg.apiKey) throw new Error('Banana/GPT 未配置 API Key');

    var url = applyProxyPrefix(
      resolveBananaEndpoint(base, bCfg.endpointPath, '/chat/completions'),
      bCfg.proxyPrefix
    );

    var fullPrompt =
      'Generate one high-quality illustration (aspect ratio ' +
      ratioKey +
      ') matching this description:\n' +
      prompt;

    var res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + bCfg.apiKey,
      },
      body: JSON.stringify({
        model: bCfg.model || 'gemini-2.5-flash-image',
        messages: [{ role: 'user', content: fullPrompt }],
        stream: false,
      }),
    });
    if (!res.ok) {
      var errTxt = await extractErrorText(res);
      throw new Error('Banana Chat 接口错误 (' + res.status + '): ' + errTxt);
    }
    var data = await res.json();
    var directBlob = await extractImageFromBananaJson(data, bCfg.proxyPrefix);
    if (directBlob) return directBlob;

    var msg = data && data.choices && data.choices[0] && data.choices[0].message;
    if (!msg) throw new Error('Banana Chat 未返回消息体');

    if (Array.isArray(msg.content)) {
      for (var i = 0; i < msg.content.length; i++) {
        var part = msg.content[i];
        if (part && part.type === 'image_url' && part.image_url && part.image_url.url) {
          var u = part.image_url.url;
          if (/^data:image\//i.test(u)) {
            var mm = u.match(/^data:(image\/[^;]+);base64,/i);
            return base64ToBlob(u, mm ? mm[1] : 'image/png');
          }
          return await fetchImageUrlAsBlob(applyProxyPrefix(u, bCfg.proxyPrefix));
        }
        if (part && part.inline_data && part.inline_data.data) {
          return base64ToBlob(part.inline_data.data, part.inline_data.mime_type || 'image/png');
        }
      }
    }

    var textContent = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg);
    var parsed = parseImageFromChatText(textContent);
    if (parsed) {
      if (parsed.type === 'dataUri') {
        var m2 = parsed.value.match(/^data:(image\/[^;]+);base64,/i);
        return base64ToBlob(parsed.value, m2 ? m2[1] : 'image/png');
      }
      return await fetchImageUrlAsBlob(applyProxyPrefix(parsed.value, bCfg.proxyPrefix));
    }
    throw new Error('Banana Chat 返回中未解析到图片');
  }

  async function callBananaGemini(prompt, ratioKey, bCfg) {
    var ratioInfo = RATIO_MAP[ratioKey] || RATIO_MAP['16:9'];
    var base = sanitizeUrl(bCfg.baseUrl) || 'https://generativelanguage.googleapis.com';
    if (!bCfg.apiKey) throw new Error('Gemini 生图未配置 API Key');

    var model = bCfg.model || 'gemini-2.5-flash-image';
    var url = bCfg.endpointPath
      ? joinUrl(base, bCfg.endpointPath)
      : /:generatecontent$/i.test(base)
      ? base
      : resolveBananaEndpoint(base, '', 'gemini') +
        '/models/' +
        encodeURIComponent(model) +
        ':generateContent';
    url += (url.indexOf('?') === -1 ? '?' : '&') + 'key=' + encodeURIComponent(bCfg.apiKey);
    url = applyProxyPrefix(url, bCfg.proxyPrefix);

    var res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio: ratioInfo.gemini },
        },
      }),
    });
    if (!res.ok) {
      var errTxt = await extractErrorText(res);
      throw new Error('Gemini 生图错误 (' + res.status + '): ' + errTxt);
    }
    var data = await res.json();
    var blob = await extractImageFromBananaJson(data, bCfg.proxyPrefix);
    if (blob) return blob;
    throw new Error('Gemini 未返回 inlineData 图片');
  }

  function buildNovelAICandidateUrls(baseInput, proxyPrefix) {
    var raw = sanitizeUrl(baseInput) || 'https://image.novelai.net';
    var list = [];
    var push = function (u) {
      var finalUrl = applyProxyPrefix(u, proxyPrefix);
      if (list.indexOf(finalUrl) === -1) list.push(finalUrl);
    };
    if (/\/ai\/generate-image$/i.test(raw)) {
      push(raw);
    } else if (/^https?:\/\/image\.novelai\.net/i.test(raw)) {
      push(raw + '/ai/generate-image');
    } else {
      push(raw + '/ai/generate-image');
      push(raw + '/generate-image');
      if (!/\/v1$/i.test(raw)) push(raw + '/v1/ai/generate-image');
      push(raw);
    }
    var cacheKey = raw + '|' + sanitizeUrl(proxyPrefix);
    var cached = naiWorkingUrlCache[cacheKey];
    if (cached && list.indexOf(cached) > 0) {
      list.splice(list.indexOf(cached), 1);
      list.unshift(cached);
    }
    return { urls: list, cacheKey: cacheKey };
  }

  function computeSkipCfgAboveSigma(width, height, model) {
    var basePixels = 832 * 1216;
    var magic = /nai-diffusion-4-5/i.test(model) ? 58 : 19;
    return Math.sqrt((width * height) / basePixels) * magic;
  }

  async function callNovelAI(prompt, ratioKey, nCfg) {
    var ratioInfo = RATIO_MAP[ratioKey] || RATIO_MAP['16:9'];
    if (!nCfg.apiKey) throw new Error('NovelAI 未配置 Persistent API Token');

    var baseModel = nCfg.model || 'nai-diffusion-5-full';
    var isV5 = /nai-diffusion-5/i.test(baseModel);
    var isV4 = /nai-diffusion-4/i.test(baseModel);
    var isV3 = baseModel === 'nai-diffusion-3';
    var isMediumV5 = baseModel === 'nai-diffusion-5-full' && nCfg.effort === 'medium';
    var actualModel = isMediumV5 ? 'nai-diffusion-5-full-medium' : baseModel;
    var seed = Math.floor(Math.random() * 2147483647);

    var finalPrompt = String(prompt || '').trim();
    var naiStyle = String(nCfg.stylePrompt || '').trim();
    if (naiStyle && finalPrompt.toLowerCase().indexOf(naiStyle.toLowerCase()) === -1) {
      finalPrompt = finalPrompt.replace(/[,\s]+$/, '') + ', ' + naiStyle;
    }
    if (nCfg.qualityToggle && !/best quality|amazing quality|very aesthetic/i.test(finalPrompt)) {
      finalPrompt = finalPrompt + ', best quality, amazing quality, very aesthetic, absurdres';
    }
    var neg = String(nCfg.negativePrompt || '').trim() || DEFAULT_NAI_NEGATIVE;
    var ucKey = normalizeUcPreset(nCfg.ucPreset);
    var ucInfo = NAI_UC_MAP[ucKey] || NAI_UC_MAP.heavy;
    var sampler = nCfg.sampler || (isV5 ? 'k_euler_ancestral' : isV4 ? 'k_euler' : 'k_euler_ancestral');
    var steps = nCfg.steps;
    if (!isV3 && sampler === 'ddim_v3') {
      sampler = isV5 ? 'k_euler_ancestral' : 'k_euler';
    }
    if (isMediumV5) {
      steps = 14;
      sampler = 'k_euler_ancestral';
    }

    var params = {
      params_version: isV5 ? 4 : 3,
      width: ratioInfo.naiW,
      height: ratioInfo.naiH,
      scale: nCfg.scale,
      sampler: sampler,
      steps: steps,
      n_samples: 1,
      ucPreset: ucInfo.legacyInt,
      qualityToggle: !!nCfg.qualityToggle,
      cfg_rescale: nCfg.cfgRescale,
      seed: seed,
      negative_prompt: neg,
      legacy: false,
      legacy_uc: false,
    };

    if (sampler === 'k_euler_ancestral') {
      params.deliberate_euler_ancestral_bug = false;
      params.prefer_brownian = true;
    }

    if (isV5) {
      if (nCfg.v5Schedule && nCfg.v5Schedule !== 'none') {
        params.noise_schedule = nCfg.v5Schedule;
      }
      if (isMediumV5) {
        delete params.cfg_rescale;
      }
      params.tag_hint_uc_preset = ucInfo.v5Tag;
      params.tag_hint_qt = nCfg.qualityToggle ? 1 : 0;
      params.v4_prompt = {
        caption: { base_caption: finalPrompt, char_captions: [] },
        use_coords: false,
        use_order: true,
      };
      params.v4_negative_prompt = {
        caption: { base_caption: neg, char_captions: [] },
        legacy_uc: false,
      };
      params.use_coords = false;
      params.legacy_v3_extend = false;
    } else if (isV4) {
      var v4Schedule = nCfg.noiseSchedule && nCfg.noiseSchedule !== 'native' ? nCfg.noiseSchedule : 'karras';
      params.noise_schedule = v4Schedule;
      params.skip_cfg_above_sigma = nCfg.variety
        ? computeSkipCfgAboveSigma(ratioInfo.naiW, ratioInfo.naiH, actualModel)
        : null;
      params.v4_prompt = {
        caption: { base_caption: finalPrompt, char_captions: [] },
        use_coords: false,
        use_order: true,
      };
      params.v4_negative_prompt = {
        caption: { base_caption: neg, char_captions: [] },
        legacy_uc: false,
      };
      params.use_coords = false;
      params.legacy_v3_extend = false;
      params.autoSmea = false;
    } else if (isV3) {
      if (sampler !== 'ddim_v3') {
        params.noise_schedule = nCfg.noiseSchedule || 'native';
      }
      params.skip_cfg_above_sigma = nCfg.variety ? 19 : null;
    }

    var payloadStr = JSON.stringify({
      input: finalPrompt,
      model: actualModel,
      action: 'generate',
      parameters: params,
    });

    var cand = buildNovelAICandidateUrls(nCfg.baseUrl, nCfg.proxyPrefix);
    var lastErr = null;
    for (var i = 0; i < cand.urls.length; i++) {
      var targetUrl = cand.urls[i];
      try {
        var res = await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + nCfg.apiKey,
          },
          body: payloadStr,
        });
        if (!res.ok) {
          var errTxt = await extractErrorText(res);
          var statusErr = new Error('NovelAI 接口错误 (' + res.status + '): ' + errTxt);
          if ((res.status === 404 || res.status === 405) && i + 1 < cand.urls.length) {
            lastErr = statusErr;
            continue;
          }
          throw statusErr;
        }
        var ctype = res.headers.get('content-type') || '';
        var buf = await res.arrayBuffer();
        var blob = await decodeNovelAIResponseBuffer(buf, ctype);
        naiWorkingUrlCache[cand.cacheKey] = targetUrl;
        return blob;
      } catch (err) {
        lastErr = err;
        if (i + 1 >= cand.urls.length) throw err;
      }
    }
    throw lastErr || new Error('NovelAI 请求失败');
  }

  async function fetchNovelAIQuota(nCfg) {
    var cfg = nCfg || loadConfig().novelai;
    if (!cfg.apiKey) throw new Error('请先填写 NovelAI Persistent API Token');
    var url = applyProxyPrefix('https://api.novelai.net/user/subscription', cfg.proxyPrefix);
    var res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + cfg.apiKey,
      },
    });
    if (!res.ok) {
      var errTxt = await extractErrorText(res);
      throw new Error('查询 Anlas 失败 (' + res.status + '): ' + errTxt);
    }
    var data = await res.json();
    var steps = data && data.trainingStepsLeft ? data.trainingStepsLeft : {};
    var fixed = Number(steps.fixedTrainingStepsLeft) || 0;
    var purchased = Number(steps.purchasedTrainingSteps) || 0;
    return {
      fixed: fixed,
      purchased: purchased,
      total: fixed + purchased,
      tier: data && typeof data.tier === 'number' ? data.tier : null,
      active: !!(data && data.active),
    };
  }
  async function invokeProvider(provider, prompt, ratioKey, cfg) {
    if (provider === 'novelai') {
      return await callNovelAI(prompt, ratioKey, cfg.novelai);
    }
    var bCfg = cfg.banana;
    if (bCfg.protocol === 'gemini') return await callBananaGemini(prompt, ratioKey, bCfg);
    if (bCfg.protocol === 'openai-chat') return await callBananaOpenAiChat(prompt, ratioKey, bCfg);
    return await callBananaOpenAiImages(prompt, ratioKey, bCfg);
  }

  function emit(detail) {
    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i](detail);
      } catch (e) {}
    }
    try {
      window.dispatchEvent(new CustomEvent('tianqing-t2i-status', { detail: detail }));
    } catch (e) {}
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    return function () {
      var idx = listeners.indexOf(fn);
      if (idx !== -1) listeners.splice(idx, 1);
    };
  }

  function getJobState(id) {
    return jobStates[id] || null;
  }

  function setJobState(id, patch) {
    var prev = jobStates[id] || { id: id };
    var next = Object.assign({}, prev, patch, { updatedAt: Date.now() });
    jobStates[id] = next;
    emit(next);
    return next;
  }

  /**
   * 立即生成单张图片（不强制写入 IndexedDB，适合设置页测试按钮）
   */
  async function generateOnce(opts) {
    var o = opts || {};
    var cfg = o.config ? normalizeConfig(o.config) : loadConfig();
    var ratioKey = normalizeRatio(o.ratio || '16:9');
    var prompt = enrichPrompt(o.prompt || '');
    if (!prompt) throw new Error('生图提示词为空');

    var providers = getActiveProviders(cfg, o.provider);
    if (!providers.length) {
      throw new Error('未启用任何生图通道（请在设置中开启 Banana/GPT 或 NovelAI）');
    }

    var errors = [];
    for (var i = 0; i < providers.length; i++) {
      var prov = providers[i];
      try {
        var blob = await invokeProvider(prov, prompt, ratioKey, cfg);
        return { blob: blob, provider: prov, prompt: prompt, ratio: ratioKey };
      } catch (err) {
        errors.push('[' + prov + '] ' + (err && err.message ? err.message : String(err)));
      }
    }
    throw new Error(errors.join('；'));
  }

  /**
   * 入队生成并持久化到 IndexedDB（自动按 id 去重）
   */
  function enqueue(job) {
    if (!job || !job.id || !job.prompt) return Promise.resolve(null);
    var id = String(job.id);
    var scene = String(job.scene || 'cg');
    if (!isSceneEnabled(scene)) {
      return Promise.resolve(null);
    }
    if (jobPromises[id]) return jobPromises[id];

    var store = window.天青_image_store;
    var p = (async function () {
      try {
        if (store && !job.force) {
          var existingUrl = await store.getImageUrl(id);
          if (existingUrl) {
            setJobState(id, { status: 'done', url: existingUrl, scene: scene });
            return { id: id, url: existingUrl, cached: true };
          }
        }

        setJobState(id, {
          status: 'generating',
          prompt: job.prompt,
          error: '',
          scene: scene,
          ratio: normalizeRatio(job.ratio),
          title: job.title || '',
          mainMsgIndex: typeof job.mainMsgIndex === 'number' ? job.mainMsgIndex : -1,
        });

        var res = await generateOnce({
          prompt: job.prompt,
          ratio: job.ratio,
          provider: job.provider,
          skipAnchor: !!job.skipAnchor,
        });
        var cfg = loadConfig();
        var savedToGallery = !!cfg.autoSave || !!job.savedToGallery;
        var url = '';
        if (store) {
          var saved = await store.putImage(id, res.blob, {
            scene: scene,
            provider: res.provider,
            ratio: res.ratio,
            prompt: res.prompt,
            title: job.title || '',
            savedToGallery: savedToGallery,
            mainMsgIndex: typeof job.mainMsgIndex === 'number' ? job.mainMsgIndex : -1,
          });
          url = saved.url;
        } else {
          url = URL.createObjectURL(res.blob);
        }

        if (savedToGallery && window.天青_settings_image && window.天青_settings_image.render) {
          try {
            window.天青_settings_image.render();
          } catch (e) {}
        }

        setJobState(id, {
          status: 'done',
          url: url,
          provider: res.provider,
          scene: scene,
          error: '',
        });
        return { id: id, url: url, provider: res.provider };
      } catch (err) {
        var msg = err && err.message ? err.message : String(err);
        setJobState(id, { status: 'error', error: msg, scene: scene });
        console.warn('[天青] 文生图失败:', id, msg);
        return { id: id, error: msg };
      } finally {
        delete jobPromises[id];
      }
    })();

    jobPromises[id] = p;
    return p;
  }

  function clearJobStates() {
    jobStates = Object.create(null);
  }

  window.天青_t2i = {
    DEFAULTS: clone(DEFAULTS),
    NAI_MODEL_PRESETS: clone(NAI_MODEL_PRESETS),
    getNovelAIModelPreset: getNovelAIModelPreset,
    loadConfig: loadConfig,
    saveConfig: saveConfig,
    updateConfig: updateConfig,
    isSceneEnabled: isSceneEnabled,
    normalizeRatio: normalizeRatio,
    enrichPrompt: enrichPrompt,
    fetchBananaModels: fetchBananaModels,
    fetchNovelAIQuota: fetchNovelAIQuota,
    generateOnce: generateOnce,
    enqueue: enqueue,
    getJobState: getJobState,
    clearJobStates: clearJobStates,
    subscribe: subscribe,
  };
})();
