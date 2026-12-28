/**
 * 系统设置 · 文生图设置页（双分支：Banana/GPT AI生图 + NovelAI）
 * 对外：window.天青_settings_t2i
 */
(function () {
  var bound = false;
  var testingProvider = '';
  var testPreviewUrls = { banana: '', novelai: '' };

  function $(id) {
    return document.getElementById(id);
  }

  function t2i() {
    return window.天青_t2i;
  }

  function imageStore() {
    return window.天青_image_store;
  }

  function toast(msg) {
    if (window.天青_settings && window.天青_settings.toast) {
      window.天青_settings.toast(msg);
    }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatBytes(bytes) {
    var b = Number(bytes) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function readFormConfig() {
    var cur = (t2i() && t2i().loadConfig && t2i().loadConfig()) || {};
    var enabledEl = $('cfg-t2i-enabled');
    var cgEl = $('cfg-t2i-cg-enabled');
    var phoneEl = $('cfg-t2i-phone-enabled');
    var twitchEl = $('cfg-t2i-twitch-enabled');
    var dynamicEl = $('cfg-t2i-twitch-dynamic');
    var limitEl = $('cfg-t2i-twitch-limit');
    var autoSaveEl = $('cfg-t2i-auto-save');
    var bEnabled = $('cfg-t2i-banana-enabled');
    var bProto = $('cfg-t2i-banana-protocol');
    var bBase = $('cfg-t2i-banana-base');
    var bKey = $('cfg-t2i-banana-key');
    var bModel = $('cfg-t2i-banana-model');
    var bQuality = $('cfg-t2i-banana-quality');
    var bPath = $('cfg-t2i-banana-path');
    var bProxy = $('cfg-t2i-banana-proxy');

    var nEnabled = $('cfg-t2i-nai-enabled');
    var nBase = $('cfg-t2i-nai-base');
    var nProxy = $('cfg-t2i-nai-proxy');
    var nKey = $('cfg-t2i-nai-key');
    var nModel = $('cfg-t2i-nai-model');
    var nEffort = $('cfg-t2i-nai-effort');
    var nSampler = $('cfg-t2i-nai-sampler');
    var nNoise = $('cfg-t2i-nai-noise');
    var nV5Schedule = $('cfg-t2i-nai-v5-schedule');
    var nSteps = $('cfg-t2i-nai-steps');
    var nScale = $('cfg-t2i-nai-scale');
    var nRescale = $('cfg-t2i-nai-rescale');
    var nUcPreset = $('cfg-t2i-nai-uc-preset');
    var nVariety = $('cfg-t2i-nai-variety');
    var nQuality = $('cfg-t2i-nai-quality-toggle');
    var nStyle = $('cfg-t2i-nai-style');
    var nNeg = $('cfg-t2i-nai-neg');

    return {
      enabled: enabledEl ? enabledEl.checked : cur.enabled !== false,
      cgEnabled: cgEl ? cgEl.checked : cur.cgEnabled !== false,
      phoneEnabled: phoneEl ? phoneEl.checked : cur.phoneEnabled !== false,
      twitchEnabled: twitchEl ? twitchEl.checked : !!cur.twitchEnabled,
      twitchDynamic: dynamicEl ? dynamicEl.checked : !!cur.twitchDynamic,
      twitchFrameLimit: limitEl ? limitEl.value : cur.twitchFrameLimit,
      autoSave: autoSaveEl ? autoSaveEl.checked : cur.autoSave !== false,
      banana: {
        enabled: bEnabled ? bEnabled.checked : true,
        protocol: bProto ? bProto.value : 'openai',
        baseUrl: bBase ? bBase.value : '',
        apiKey: bKey ? bKey.value : '',
        model: bModel ? bModel.value : 'gpt-image-1',
        quality: bQuality ? bQuality.value : 'high',
        endpointPath: bPath ? bPath.value : '',
        proxyPrefix: bProxy ? bProxy.value : '',
      },
      novelai: {
        enabled: nEnabled ? nEnabled.checked : false,
        baseUrl: nBase ? nBase.value : 'https://image.novelai.net',
        proxyPrefix: nProxy ? nProxy.value : '',
        apiKey: nKey ? nKey.value : '',
        model: nModel ? nModel.value : 'nai-diffusion-5-full',
        effort: nEffort ? nEffort.value : 'high',
        sampler: nSampler ? nSampler.value : 'k_euler_ancestral',
        noiseSchedule: nNoise ? nNoise.value : 'karras',
        v5Schedule: nV5Schedule ? nV5Schedule.value : 'none',
        steps: nSteps ? Number(nSteps.value) : 23,
        scale: nScale ? Number(nScale.value) : 7,
        cfgRescale: nRescale ? Number(nRescale.value) : 0,
        ucPreset: nUcPreset ? nUcPreset.value : 'heavy',
        variety: nVariety ? nVariety.checked : false,
        qualityToggle: nQuality ? nQuality.checked : true,
        stylePrompt: nStyle ? nStyle.value : '',
        negativePrompt: nNeg ? nNeg.value : '',
      },
    };
  }

  function saveFromForm() {
    if (!t2i()) return;
    var saved = t2i().saveConfig(readFormConfig());
    syncBranchVisualState(saved);
  }

  function syncBranchVisualState(cfg) {
    ['cfg-t2i-auto-save', 'cfg-t2i-cg-enabled', 'cfg-t2i-phone-enabled', 'cfg-t2i-twitch-enabled'].forEach(function (id) {
      var input = $(id);
      if (input) input.disabled = !cfg.enabled;
    });
    var dynamic = $('cfg-t2i-twitch-dynamic');
    var limit = $('cfg-t2i-twitch-limit');
    if (dynamic) dynamic.disabled = !cfg.enabled || !cfg.twitchEnabled;
    if (limit) limit.disabled = !cfg.enabled || !cfg.twitchEnabled || !cfg.twitchDynamic;
    var bCard = $('t2i-branch-banana');
    var nCard = $('t2i-branch-novelai');
    var bBody = $('t2i-banana-body');
    var nBody = $('t2i-novelai-body');
    if (bCard) bCard.classList.toggle('is-disabled', !cfg.banana.enabled);
    if (nCard) nCard.classList.toggle('is-disabled', !cfg.novelai.enabled);
    if (bBody) bBody.style.display = cfg.banana.enabled ? '' : 'none';
    if (nBody) nBody.style.display = cfg.novelai.enabled ? '' : 'none';

    var nModel = (cfg.novelai && cfg.novelai.model) || '';
    var isV5 = /nai-diffusion-5/i.test(nModel);
    var isV5Full = nModel === 'nai-diffusion-5-full';
    var isV3 = nModel === 'nai-diffusion-3';
    var isMediumV5 = isV5Full && cfg.novelai && cfg.novelai.effort === 'medium';
    var modelWrap = $('t2i-nai-model-wrap');
    var effortWrap = $('t2i-nai-effort-wrap');
    var v5SchedWrap = $('t2i-nai-v5-schedule-wrap');
    var legacyNoiseWrap = $('t2i-nai-noise-wrap');
    var varietyWrap = $('t2i-nai-variety-wrap');
    if (modelWrap) modelWrap.classList.toggle('t2i-field-wide', !isV5Full);
    if (effortWrap) effortWrap.style.display = isV5Full ? '' : 'none';
    if (v5SchedWrap) v5SchedWrap.style.display = isV5 ? '' : 'none';
    if (legacyNoiseWrap) legacyNoiseWrap.style.display = isV5 ? 'none' : '';
    if (varietyWrap) varietyWrap.style.display = isV5 ? 'none' : '';

    var samplerEl = $('cfg-t2i-nai-sampler');
    if (samplerEl) {
      var ddimOpt = samplerEl.querySelector('option[value="ddim_v3"]');
      if (ddimOpt) {
        ddimOpt.hidden = !isV3;
        ddimOpt.disabled = !isV3;
      }
      if (!isV3 && samplerEl.value === 'ddim_v3') {
        samplerEl.value = isV5 ? 'k_euler_ancestral' : 'k_euler';
      }
      if (isMediumV5) {
        samplerEl.value = 'k_euler_ancestral';
      }
      samplerEl.disabled = isMediumV5;
    }

    var noiseEl = $('cfg-t2i-nai-noise');
    if (noiseEl) {
      var nativeOpt = noiseEl.querySelector('option[value="native"]');
      if (nativeOpt) {
        nativeOpt.hidden = !isV3;
        nativeOpt.disabled = !isV3;
      }
      if (!isV3 && noiseEl.value === 'native') {
        noiseEl.value = 'karras';
      }
      noiseEl.disabled = isV3 && samplerEl && samplerEl.value === 'ddim_v3';
    }

    var stepsEl = $('cfg-t2i-nai-steps');
    if (stepsEl) {
      if (isMediumV5) stepsEl.value = '14';
      stepsEl.disabled = isMediumV5;
    }
    var rescaleEl = $('cfg-t2i-nai-rescale');
    if (rescaleEl) {
      rescaleEl.disabled = isMediumV5;
    }
  }

  function fillForm() {
    if (!t2i()) return;
    var cfg = t2i().loadConfig();

    var setCheck = function (id, val) {
      var el = $(id);
      if (el) el.checked = !!val;
    };
    var setVal = function (id, val) {
      var el = $(id);
      if (el) el.value = val == null ? '' : String(val);
    };

    setCheck('cfg-t2i-enabled', cfg.enabled);
    setCheck('cfg-t2i-cg-enabled', cfg.cgEnabled);
    setCheck('cfg-t2i-phone-enabled', cfg.phoneEnabled);
    setCheck('cfg-t2i-twitch-enabled', cfg.twitchEnabled);
    setCheck('cfg-t2i-twitch-dynamic', cfg.twitchDynamic);
    setVal('cfg-t2i-twitch-limit', cfg.twitchFrameLimit);
    setCheck('cfg-t2i-auto-save', cfg.autoSave !== false);

    setCheck('cfg-t2i-banana-enabled', cfg.banana.enabled);
    setVal('cfg-t2i-banana-protocol', cfg.banana.protocol);
    setVal('cfg-t2i-banana-base', cfg.banana.baseUrl);
    setVal('cfg-t2i-banana-key', cfg.banana.apiKey);
    setVal('cfg-t2i-banana-model', cfg.banana.model);
    setVal('cfg-t2i-banana-quality', cfg.banana.quality);
    setVal('cfg-t2i-banana-path', cfg.banana.endpointPath);
    setVal('cfg-t2i-banana-proxy', cfg.banana.proxyPrefix);

    setCheck('cfg-t2i-nai-enabled', cfg.novelai.enabled);
    setVal('cfg-t2i-nai-base', cfg.novelai.baseUrl);
    setVal('cfg-t2i-nai-proxy', cfg.novelai.proxyPrefix);
    setVal('cfg-t2i-nai-key', cfg.novelai.apiKey);
    setVal('cfg-t2i-nai-model', cfg.novelai.model);
    setVal('cfg-t2i-nai-effort', cfg.novelai.effort);
    setVal('cfg-t2i-nai-sampler', cfg.novelai.sampler);
    setVal('cfg-t2i-nai-noise', cfg.novelai.noiseSchedule);
    setVal('cfg-t2i-nai-v5-schedule', cfg.novelai.v5Schedule);
    setVal('cfg-t2i-nai-steps', cfg.novelai.steps);
    setVal('cfg-t2i-nai-scale', cfg.novelai.scale);
    setVal('cfg-t2i-nai-rescale', cfg.novelai.cfgRescale);
    setVal('cfg-t2i-nai-uc-preset', cfg.novelai.ucPreset);
    setCheck('cfg-t2i-nai-variety', cfg.novelai.variety);
    setCheck('cfg-t2i-nai-quality-toggle', cfg.novelai.qualityToggle);
    setVal('cfg-t2i-nai-style', cfg.novelai.stylePrompt);
    setVal('cfg-t2i-nai-neg', cfg.novelai.negativePrompt);
    syncBranchVisualState(cfg);
  }

  async function refreshCacheStats() {
    var el = $('t2i-cache-stats');
    if (!el) return;
    if (!imageStore() || !imageStore().getStats) {
      el.textContent = '缓存模块未加载';
      return;
    }
    try {
      var st = await imageStore().getStats();
      el.textContent = '已缓存 ' + st.count + ' 张 · 占用 ' + formatBytes(st.totalBytes);
    } catch (e) {
      el.textContent = '读取缓存统计失败';
    }
  }

  function setTestStatus(provider, state, text, previewUrl) {
    var statusEl = $(provider === 'novelai' ? 't2i-nai-test-status' : 't2i-banana-test-status');
    var previewEl = $(provider === 'novelai' ? 't2i-nai-test-preview' : 't2i-banana-test-preview');
    if (statusEl) {
      statusEl.setAttribute('data-state', state || 'idle');
      statusEl.textContent = text || '';
    }
    if (previewEl) {
      if (testPreviewUrls[provider]) {
        try {
          URL.revokeObjectURL(testPreviewUrls[provider]);
        } catch (e) {}
        testPreviewUrls[provider] = '';
      }
      if (previewUrl) {
        testPreviewUrls[provider] = previewUrl;
        previewEl.innerHTML = '<img src="' + esc(previewUrl) + '" alt="测试生成预览" />';
        previewEl.style.display = 'block';
      } else {
        previewEl.innerHTML = '';
        previewEl.style.display = 'none';
      }
    }
  }

  async function runTest(provider) {
    if (!t2i() || testingProvider) return;
    saveFromForm();
    var cfg = t2i().loadConfig();
    if (provider === 'banana' && !cfg.banana.enabled) {
      toast('请先勾选开启 Banana / GPT 分支');
      return;
    }
    if (provider === 'novelai' && !cfg.novelai.enabled) {
      toast('请先勾选开启 NovelAI 分支');
      return;
    }
    testingProvider = provider;
    setTestStatus(provider, 'testing', '正在生成测试图…', '');
    var samplePrompt =
      'An 18-year-old East Asian girl leans gently against the cool glass of a rain-streaked train station window at twilight, looking slightly over her shoulder with a calm, unguarded smile. Her waist-length black hair fading into pale sky-blue tips drapes over her white collared shirt, a small black ribbon bow catching the warm amber glow of the station lamps behind her while soft indigo dusk light outlines her pale blue eyes and cheek. Water droplets trail down the foreground windowpane, blurring the distant platform lights into gentle bokeh in a medium close-up shot with serene visual novel cinema atmosphere.';
    try {
      var res = await t2i().generateOnce({
        provider: provider,
        prompt: samplePrompt,
        ratio: '16:9',
        config: cfg,
      });
      var url = URL.createObjectURL(res.blob);
      setTestStatus(provider, 'ok', '生成成功（' + formatBytes(res.blob.size) + '）', url);
    } catch (err) {
      setTestStatus(provider, 'err', (err && err.message) || '生成失败', '');
    } finally {
      testingProvider = '';
    }
  }

  function renderScaffold() {
    var root = $('settings-t2i-root');
    if (!root) return;
    root.innerHTML =
      '<div class="t2i-layout">' +
      '  <div class="t2i-section">' +
      '    <h3 class="settings-l3-title">文生图设置</h3>' +
      '    <div class="t2i-checks-grid">' +
      '      <label class="tq-check-row" for="cfg-t2i-enabled">' +
      '        <input type="checkbox" id="cfg-t2i-enabled" />' +
      '        <span class="tq-check-box" aria-hidden="true"></span>' +
      '        <span class="tq-check-label">启用文生图</span>' +
      '      </label>' +
      '      <label class="tq-check-row" for="cfg-t2i-auto-save">' +
      '        <input type="checkbox" id="cfg-t2i-auto-save" />' +
      '        <span class="tq-check-box" aria-hidden="true"></span>' +
      '        <span class="tq-check-label">自动保存</span>' +
      '      </label>' +
      '      <div class="t2i-checks-channels" role="group" aria-label="生图范围">' +
      '      <label class="tq-check-row" for="cfg-t2i-cg-enabled">' +
      '        <input type="checkbox" id="cfg-t2i-cg-enabled" />' +
      '        <span class="tq-check-box" aria-hidden="true"></span>' +
      '        <span class="tq-check-label">CG</span>' +
      '      </label>' +
      '      <label class="tq-check-row" for="cfg-t2i-phone-enabled">' +
      '        <input type="checkbox" id="cfg-t2i-phone-enabled" />' +
      '        <span class="tq-check-box" aria-hidden="true"></span>' +
      '        <span class="tq-check-label">手机APP</span>' +
      '      </label>' +
      '      <label class="tq-check-row" for="cfg-t2i-twitch-enabled" title="每场新直播生成一张完整画面，同时用作封面">' +
      '        <input type="checkbox" id="cfg-t2i-twitch-enabled" />' +
      '        <span class="tq-check-box" aria-hidden="true"></span>' +
      '        <span class="tq-check-label">直播</span>' +
      '      </label>' +
      '      </div>' +
      '    </div>' +
      '    <div class="t2i-checks-channels">' +
      '      <label class="tq-check-row" title="新直播按台词切换关键画面，回放只复用已有图片">' +
      '        <input type="checkbox" id="cfg-t2i-twitch-dynamic" />' +
      '        <span class="tq-check-box" aria-hidden="true"></span>' +
      '        <span class="tq-check-label">直播动态画面</span>' +
      '      </label>' +
      '      <label>每场自动生成上限（含封面）<select id="cfg-t2i-twitch-limit">' +
      [1, 2, 3, 4, 5, 6].map(function (n) { return '<option value="' + n + '">' + n + ' 张</option>'; }).join('') +
      '      </select></label>' +
      '    </div>' +
      '  </div>' +
      '    <div class="t2i-branch-card" id="t2i-branch-banana">' +
      '      <div class="t2i-branch-head">' +
      '        <label class="tq-check-row t2i-branch-toggle" for="cfg-t2i-banana-enabled">' +
      '          <input type="checkbox" id="cfg-t2i-banana-enabled" />' +
      '          <span class="tq-check-box" aria-hidden="true"></span>' +
      '          <span class="tq-check-label">AI 生图（Banana / GPT / Gemini）</span>' +
      '        </label>' +
      '        <button type="button" class="tq-preset-btn" id="btn-t2i-test-banana">测试生图</button>' +
      '      </div>' +
      '      <div class="t2i-branch-body" id="t2i-banana-body">' +
      '        <div class="t2i-form-grid">' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">接口协议</span>' +
      '            <select class="tq-select" id="cfg-t2i-banana-protocol">' +
      '              <option value="openai">OpenAI Images (/v1/images/generations)</option>' +
      '              <option value="openai-chat">OpenAI Chat 生图 (Nano Banana 等)</option>' +
      '              <option value="gemini">Gemini 原生 (generateContent)</option>' +
      '            </select>' +
      '          </label>' +
      '          <div class="t2i-field">' +
      '            <span class="t2i-label">模型名称</span>' +
      '            <div class="t2i-input-row">' +
      '              <input type="text" class="tq-input" id="cfg-t2i-banana-model" list="t2i-banana-model-list" placeholder="gpt-image-1 / gemini-2.5-flash-image" />' +
      '              <button type="button" class="tq-preset-btn" id="btn-t2i-banana-fetch-models">拉取</button>' +
      '            </div>' +
      '            <datalist id="t2i-banana-model-list">' +
      '              <option value="gpt-image-1"></option>' +
      '              <option value="gemini-2.5-flash-image"></option>' +
      '              <option value="gemini-3-pro-image-preview"></option>' +
      '              <option value="dall-e-3"></option>' +
      '            </datalist>' +
      '          </div>' +
      '          <label class="t2i-field t2i-field-wide">' +
      '            <span class="t2i-label">接口地址（Base URL）</span>' +
      '            <input type="text" class="tq-input" id="cfg-t2i-banana-base" placeholder="https://api.openai.com" />' +
      '          </label>' +
      '          <div class="t2i-field t2i-field-wide">' +
      '            <span class="t2i-label">API Key</span>' +
      '            <div class="t2i-input-row">' +
      '              <input type="password" class="tq-input" id="cfg-t2i-banana-key" autocomplete="off" placeholder="sk-..." />' +
      '              <button type="button" class="tq-preset-btn" id="btn-t2i-banana-eye">显示</button>' +
      '            </div>' +
      '          </div>' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">画质（GPT-Image）</span>' +
      '            <select class="tq-select" id="cfg-t2i-banana-quality">' +
      '              <option value="high">high</option>' +
      '              <option value="medium">medium</option>' +
      '              <option value="low">low</option>' +
      '            </select>' +
      '          </label>' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">自定义子路径（可选）</span>' +
      '            <input type="text" class="tq-input" id="cfg-t2i-banana-path" placeholder="留空自动拼接" />' +
      '          </label>' +
      '          <label class="t2i-field t2i-field-wide">' +
      '            <span class="t2i-label">CORS 代理前缀（可选）</span>' +
      '            <input type="text" class="tq-input" id="cfg-t2i-banana-proxy" placeholder="如 http://127.0.0.1:8787" />' +
      '          </label>' +
      '        </div>' +
      '        <div class="t2i-test-status" id="t2i-banana-test-status" data-state="idle"></div>' +
      '        <div class="t2i-test-preview" id="t2i-banana-test-preview" style="display:none"></div>' +
      '      </div>' +
      '    </div>' +
      '    <div class="t2i-branch-card" id="t2i-branch-novelai">' +
      '      <div class="t2i-branch-head">' +
      '        <label class="tq-check-row t2i-branch-toggle" for="cfg-t2i-nai-enabled">' +
      '          <input type="checkbox" id="cfg-t2i-nai-enabled" />' +
      '          <span class="tq-check-box" aria-hidden="true"></span>' +
      '          <span class="tq-check-label">NovelAI</span>' +
      '        </label>' +
      '        <button type="button" class="tq-preset-btn" id="btn-t2i-test-nai">测试生图</button>' +
      '      </div>' +
      '      <div class="t2i-branch-body" id="t2i-novelai-body">' +
      '        <div class="t2i-form-grid">' +
      '          <div class="t2i-field t2i-field-wide">' +
      '            <span class="t2i-label">Persistent API Token</span>' +
      '            <div class="t2i-input-row">' +
      '              <input type="password" class="tq-input" id="cfg-t2i-nai-key" autocomplete="off" placeholder="pst-..." />' +
      '              <button type="button" class="tq-preset-btn" id="btn-t2i-nai-eye">显示</button>' +
      '              <button type="button" class="tq-preset-btn" id="btn-t2i-nai-quota">查 Anlas</button>' +
      '            </div>' +
      '            <span class="t2i-quota-text" id="t2i-nai-quota-text"></span>' +
      '          </div>' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">接口地址</span>' +
      '            <input type="text" class="tq-input" id="cfg-t2i-nai-base" placeholder="https://image.novelai.net" />' +
      '          </label>' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">CORS 代理前缀（可选）</span>' +
      '            <input type="text" class="tq-input" id="cfg-t2i-nai-proxy" placeholder="如 http://127.0.0.1:8787" />' +
      '          </label>' +
      '          <label class="t2i-field" id="t2i-nai-model-wrap">' +
      '            <span class="t2i-label">模型</span>' +
      '            <select class="tq-select" id="cfg-t2i-nai-model">' +
      '              <option value="nai-diffusion-5-full">NAI Diffusion V5 Full</option>' +
      '              <option value="nai-diffusion-5-curated">NAI Diffusion V5 Curated</option>' +
      '              <option value="nai-diffusion-4-5-full">NAI Diffusion V4.5 Full</option>' +
      '              <option value="nai-diffusion-4-5-curated">NAI Diffusion V4.5 Curated</option>' +
      '              <option value="nai-diffusion-4-full">NAI Diffusion V4 Full</option>' +
      '              <option value="nai-diffusion-3">NAI Diffusion V3</option>' +
      '            </select>' +
      '          </label>' +
      '          <label class="t2i-field" id="t2i-nai-effort-wrap">' +
      '            <span class="t2i-label">V5 算力档位</span>' +
      '            <select class="tq-select" id="cfg-t2i-nai-effort">' +
      '              <option value="high">High（完整步数）</option>' +
      '              <option value="medium">Medium（省流 14 步）</option>' +
      '            </select>' +
      '          </label>' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">采样器 (Sampler)</span>' +
      '            <select class="tq-select" id="cfg-t2i-nai-sampler">' +
      '              <option value="k_euler_ancestral">Euler Ancestral</option>' +
      '              <option value="k_euler">Euler</option>' +
      '              <option value="k_dpmpp_2s_ancestral">DPM++ 2S Ancestral</option>' +
      '              <option value="k_dpmpp_2m">DPM++ 2M</option>' +
      '              <option value="k_dpmpp_2m_sde">DPM++ 2M SDE</option>' +
      '              <option value="k_dpmpp_sde">DPM++ SDE</option>' +
      '              <option value="ddim_v3">DDIM V3</option>' +
      '            </select>' +
      '          </label>' +
      '          <label class="t2i-field" id="t2i-nai-noise-wrap">' +
      '            <span class="t2i-label">调度器 (Scheduler)</span>' +
      '            <select class="tq-select" id="cfg-t2i-nai-noise">' +
      '              <option value="karras">karras</option>' +
      '              <option value="native">native</option>' +
      '              <option value="exponential">exponential</option>' +
      '              <option value="polyexponential">polyexponential</option>' +
      '            </select>' +
      '          </label>' +
      '          <label class="t2i-field" id="t2i-nai-v5-schedule-wrap">' +
      '            <span class="t2i-label">调度器 (V5 Scheduler)</span>' +
      '            <select class="tq-select" id="cfg-t2i-nai-v5-schedule">' +
      '              <option value="none">默认（不发送）</option>' +
      '              <option value="native">native</option>' +
      '              <option value="karras">karras</option>' +
      '              <option value="exponential">exponential</option>' +
      '              <option value="polyexponential">polyexponential</option>' +
      '            </select>' +
      '          </label>' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">步数 (Steps)</span>' +
      '            <input type="number" class="tq-input" id="cfg-t2i-nai-steps" min="1" max="50" step="1" />' +
      '          </label>' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">提示词相关性 (CFG Scale)</span>' +
      '            <input type="number" class="tq-input" id="cfg-t2i-nai-scale" min="1" max="15" step="0.5" />' +
      '          </label>' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">CFG Rescale</span>' +
      '            <input type="number" class="tq-input" id="cfg-t2i-nai-rescale" min="0" max="1" step="0.05" />' +
      '          </label>' +
      '          <label class="t2i-field">' +
      '            <span class="t2i-label">UC 预设等级</span>' +
      '            <select class="tq-select" id="cfg-t2i-nai-uc-preset">' +
      '              <option value="heavy">Heavy</option>' +
      '              <option value="light">Light</option>' +
      '              <option value="human_focus">Human Focus</option>' +
      '              <option value="furry_focus">Furry Focus</option>' +
      '              <option value="none">None</option>' +
      '            </select>' +
      '          </label>' +
      '          <div class="t2i-field t2i-field-wide">' +
      '            <div class="t2i-inline-row">' +
      '              <label class="tq-check-row" for="cfg-t2i-nai-quality-toggle">' +
      '                <input type="checkbox" id="cfg-t2i-nai-quality-toggle" />' +
      '                <span class="tq-check-box" aria-hidden="true"></span>' +
      '                <span class="tq-check-label">自动附加 NAI 质量标签</span>' +
      '              </label>' +
      '              <label class="tq-check-row" id="t2i-nai-variety-wrap" for="cfg-t2i-nai-variety">' +
      '                <input type="checkbox" id="cfg-t2i-nai-variety" />' +
      '                <span class="tq-check-box" aria-hidden="true"></span>' +
      '                <span class="tq-check-label">Variety+（skip_cfg_above_sigma）</span>' +
      '              </label>' +
      '            </div>' +
      '          </div>' +
      '          <label class="t2i-field t2i-field-wide">' +
      '            <span class="t2i-label">正面提示词</span>' +
      '            <textarea class="tq-textarea" id="cfg-t2i-nai-style" rows="2"></textarea>' +
      '          </label>' +
      '          <label class="t2i-field t2i-field-wide">' +
      '            <span class="t2i-label">负面提示词</span>' +
      '            <textarea class="tq-textarea" id="cfg-t2i-nai-neg" rows="2"></textarea>' +
      '          </label>' +
      '        </div>' +
      '        <div class="t2i-test-status" id="t2i-nai-test-status" data-state="idle"></div>' +
      '        <div class="t2i-test-preview" id="t2i-nai-test-preview" style="display:none"></div>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '  <div class="t2i-section t2i-cache-bar">' +
      '    <span class="t2i-cache-stats" id="t2i-cache-stats">正在统计本地图片缓存…</span>' +
      '    <div class="t2i-cache-actions">' +
      '      <button type="button" class="tq-preset-btn" id="btn-t2i-cache-refresh">刷新</button>' +
      '      <button type="button" class="tq-preset-btn is-danger" id="btn-t2i-cache-clear">清空图片缓存</button>' +
      '    </div>' +
      '  </div>' +
      '</div>';
  }

  function togglePasswordInput(inputId, btnId) {
    var input = $(inputId);
    var btn = $(btnId);
    if (!input || !btn) return;
    var nextType = input.type === 'password' ? 'text' : 'password';
    input.type = nextType;
    btn.textContent = nextType === 'text' ? '隐藏' : '显示';
  }

  function bindEvents() {
    var root = $('settings-t2i-root');
    if (!root) return;

    root.addEventListener('change', function (e) {
      if (!e.target || !e.target.closest('#settings-t2i-root')) return;
      if (e.target.id === 'cfg-t2i-nai-model' && t2i() && t2i().getNovelAIModelPreset) {
        var preset = t2i().getNovelAIModelPreset(e.target.value);
        if (preset) {
          var setVal = function (id, val) {
            var el = $(id);
            if (el) el.value = val == null ? '' : String(val);
          };
          setVal('cfg-t2i-nai-sampler', preset.sampler);
          setVal('cfg-t2i-nai-noise', preset.noiseSchedule);
          setVal('cfg-t2i-nai-v5-schedule', preset.v5Schedule);
          setVal('cfg-t2i-nai-steps', preset.steps);
          setVal('cfg-t2i-nai-scale', preset.scale);
          setVal('cfg-t2i-nai-rescale', preset.cfgRescale);
          setVal('cfg-t2i-nai-effort', preset.effort);
          setVal('cfg-t2i-nai-uc-preset', preset.ucPreset);
          var varEl = $('cfg-t2i-nai-variety');
          if (varEl) varEl.checked = !!preset.variety;
        }
      }
      saveFromForm();
    });
    root.addEventListener('input', function (e) {
      var t = e.target;
      if (!t) return;
      if ((t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t.type !== 'checkbox' && t.type !== 'radio') {
        saveFromForm();
      }
    });
    var btnBananaEye = $('btn-t2i-banana-eye');
    if (btnBananaEye) {
      btnBananaEye.addEventListener('click', function () {
        togglePasswordInput('cfg-t2i-banana-key', 'btn-t2i-banana-eye');
      });
    }
    var btnNaiEye = $('btn-t2i-nai-eye');
    if (btnNaiEye) {
      btnNaiEye.addEventListener('click', function () {
        togglePasswordInput('cfg-t2i-nai-key', 'btn-t2i-nai-eye');
      });
    }

    var btnFetchModels = $('btn-t2i-banana-fetch-models');
    if (btnFetchModels) {
      btnFetchModels.addEventListener('click', async function () {
        if (!t2i() || !t2i().fetchBananaModels) return;
        saveFromForm();
        var cfg = t2i().loadConfig().banana;
        btnFetchModels.disabled = true;
        btnFetchModels.textContent = '拉取中…';
        try {
          var models = await t2i().fetchBananaModels(cfg);
          var dl = $('t2i-banana-model-list');
          if (dl && models.length) {
            dl.innerHTML = models
              .map(function (m) {
                return '<option value="' + esc(m) + '"></option>';
              })
              .join('');
          }
          toast(models.length ? '已拉取 ' + models.length + ' 个模型，可在输入框下拉选择' : '接口未返回可用模型');
        } catch (err) {
          toast((err && err.message) || '拉取模型失败');
        } finally {
          btnFetchModels.disabled = false;
          btnFetchModels.textContent = '拉取';
        }
      });
    }

    var btnNaiQuota = $('btn-t2i-nai-quota');
    if (btnNaiQuota) {
      btnNaiQuota.addEventListener('click', async function () {
        if (!t2i() || !t2i().fetchNovelAIQuota) return;
        saveFromForm();
        var cfg = t2i().loadConfig().novelai;
        var qEl = $('t2i-nai-quota-text');
        btnNaiQuota.disabled = true;
        btnNaiQuota.textContent = '查询中…';
        try {
          var q = await t2i().fetchNovelAIQuota(cfg);
          if (qEl) {
            qEl.textContent = '剩余 Anlas: ' + q.total + '（订阅 ' + q.fixed + ' + 购买 ' + q.purchased + '）';
          }
        } catch (err) {
          if (qEl) qEl.textContent = (err && err.message) || '查询失败';
        } finally {
          btnNaiQuota.disabled = false;
          btnNaiQuota.textContent = '查 Anlas';
        }
      });
    }

    var btnTestBanana = $('btn-t2i-test-banana');
    if (btnTestBanana) {
      btnTestBanana.addEventListener('click', function () {
        runTest('banana');
      });
    }
    var btnTestNai = $('btn-t2i-test-nai');
    if (btnTestNai) {
      btnTestNai.addEventListener('click', function () {
        runTest('novelai');
      });
    }

    var btnRefresh = $('btn-t2i-cache-refresh');
    if (btnRefresh) {
      btnRefresh.addEventListener('click', refreshCacheStats);
    }
    var btnClear = $('btn-t2i-cache-clear');
    if (btnClear) {
      btnClear.addEventListener('click', function () {
        var doClear = async function () {
          if (imageStore() && imageStore().clearAll) {
            await imageStore().clearAll();
            toast('已清空本地生成图片缓存');
            refreshCacheStats();
            if (window.天青_settings_image && window.天青_settings_image.render) {
              window.天青_settings_image.render();
            }
          }
        };
        if (window.天青_settings && window.天青_settings.confirm) {
          window.天青_settings.confirm('确定清空所有已生成的 CG 与手机配图缓存？', doClear);
        } else {
          doClear();
        }
      });
    }
  }

  function bind() {
    if (bound) return;
    bound = true;
    renderScaffold();
    fillForm();
    bindEvents();
    refreshCacheStats();
  }

  window.天青_settings_t2i = {
    bind: bind,
    refresh: fillForm,
    refreshCacheStats: refreshCacheStats,
  };
})();
