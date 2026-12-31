/**
 * 设置面板：一级目录 + 左侧竖排二级目录
 * 规则：若某一级下没有二级目录按钮，则不显示二级侧栏。
 * 对外：window.天青_settings
 */
(function () {
  var UI_KEY = 'tq_plus_ui';
  /* 与 resource/seed.json 的 ui 对齐（scripts/seed-to-defaults + 调试导出） */
  var UI_DEFAULTS = {
    dlgOpacity: 80,
    dlgPosY: 0,
    dlgDynamicHeight: true,
    dlgBorderColor: '#ffffff',
    dlgBorderAlpha: 16,
    dlgBgColor: '#0f141c',
    dlgBgAlpha: 48,
    dlgBlur: 3,
    textSize: 25,
    textShadow: 90,
    textTqColor: '#8dd4e0',
    textProducerColor: '#f2f5f8',
    textOtherColor: '#f2f5f8',
    autoEnterCg: true,
    cgHideToolbar: true,
    cgHideFab: true,
    phoneTimeMode: 'system',
    phoneLayout: 'topleft-compact',
    phoneSeniority: 'old',
    phoneAppScale: 130,
    phoneFabSize: 58,
    phoneFabColor: '#ffffff',
    phoneFabOpacity: 47,
    phoneFabBlur: 18,
    phoneFabPositionMode: 'snap',
    disableTitleVideo: true,
    /* 勾选「预设和提示词详细信息显示」时为详细卡片；未勾选为紧凑列表 */
    stFormPresetWb: true,
    stDetailPresetPrompt: false,
    /* 尖括号兼容：请求里 < → <兼容、> → 兼容>，响应再还原 */
    compatAngleBrackets: false,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () {
      t.classList.remove('show');
    }, 2200);
  }

  function clampInt(n, min, max) {
    n = parseInt(n, 10);
    if (isNaN(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) {
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    }
    var n = parseInt(h, 16);
    if (isNaN(n)) return { r: 15, g: 20, b: 28 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbaFrom(hex, alphaPct) {
    var rgb = hexToRgb(hex);
    var a = clampInt(alphaPct, 0, 100) / 100;
    return 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',' + a + ')';
  }

  function fabIconColor(hex) {
    var rgb = hexToRgb(hex);
    var lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
    return lum > 0.62 ? 'rgba(28, 28, 30, 0.9)' : 'rgba(255, 255, 255, 0.92)';
  }

  function applyPhoneFabUi(ui) {
    var root = document.documentElement.style;
    var size = clampInt(ui.phoneFabSize, 36, 72);
    var opacity = clampInt(ui.phoneFabOpacity, 0, 100);
    var blur = clampInt(ui.phoneFabBlur, 0, 40);
    var color = ui.phoneFabColor || UI_DEFAULTS.phoneFabColor;
    root.setProperty('--phone-fab-size', size + 'px');
    root.setProperty('--phone-fab-icon-size', Math.round(size * 0.6) + 'px');
    root.setProperty('--phone-fab-glass-bg', rgbaFrom(color, opacity));
    root.setProperty('--phone-fab-glass-bg-hover', rgbaFrom(color, Math.min(100, opacity + 10)));
    root.setProperty('--phone-fab-glass-bg-active', rgbaFrom(color, Math.max(0, opacity - 6)));
    root.setProperty('--phone-fab-glass-border', rgbaFrom(color, Math.min(100, opacity + 7)));
    root.setProperty('--phone-fab-glass-border-hover', rgbaFrom(color, Math.min(100, opacity + 17)));
    root.setProperty('--phone-fab-glass-border-active', rgbaFrom(color, Math.max(0, opacity)));
    root.setProperty('--phone-fab-glass-blur', blur + 'px');
    root.setProperty('--phone-fab-icon-color', fabIconColor(color));
  }

  function applyPhoneAppScale(ui) {
    var pct = clampInt(ui.phoneAppScale, 70, 130);
    document.documentElement.style.setProperty('--phone-app-scale', String(pct / 100));
  }

  function setRangePct(rangeEl) {
    if (!rangeEl) return;
    var min = parseFloat(rangeEl.min) || 0;
    var max = parseFloat(rangeEl.max) || 100;
    var val = parseFloat(rangeEl.value);
    /* 圆钮可外溢：中心走满色带，分界直接用数值比例 */
    var pct = max === min ? 0 : ((val - min) / (max - min)) * 100;
    rangeEl.style.setProperty('--tq-pct', pct + '%');
  }

  function bindSliderPair(rangeId, numId, onChange) {
    var range = $(rangeId);
    var num = $(numId);
    if (!range || !num) return;

    function syncFromRange() {
      num.value = String(range.value);
      setRangePct(range);
      if (onChange) onChange();
    }

    function syncFromNum() {
      var v = clampInt(num.value, range.min, range.max);
      num.value = String(v);
      range.value = String(v);
      setRangePct(range);
      if (onChange) onChange();
    }

    range.addEventListener('input', syncFromRange);
    num.addEventListener('change', syncFromNum);
    num.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        syncFromNum();
        num.blur();
      }
    });
    setRangePct(range);
    window.addEventListener('resize', function () {
      setRangePct(range);
    });
  }

  /** X = 单字宽的一半；用于一级目录内边距与图标-文字间距 */
  function measureCharHalf(labelEl) {
    var cs = window.getComputedStyle(labelEl);
    var probe = document.createElement('span');
    probe.textContent = '字';
    probe.style.cssText =
      'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;' +
      'font-size:' +
      cs.fontSize +
      ';font-family:' +
      cs.fontFamily +
      ';font-weight:' +
      cs.fontWeight +
      ';letter-spacing:' +
      cs.letterSpacing +
      ';';
    document.body.appendChild(probe);
    var w = probe.getBoundingClientRect().width;
    document.body.removeChild(probe);
    return w > 0 ? w / 2 : 8;
  }

  function sizeTabs() {
    document.querySelectorAll('.settings-tab').forEach(function (btn) {
      var label = btn.querySelector('.tab-label');
      var inner = btn.querySelector('.tab-inner');
      if (!label) return;
      var x = measureCharHalf(label);
      btn.style.setProperty('--tab-x', x + 'px');
      btn.style.width = 'auto';
      btn.style.aspectRatio = 'auto';
      if (inner) inner.style.gap = x + 'px';
    });
  }

  /** 假如目前没有二级目录就不需要显示二级目录 */
  function syncSubnavVisibility() {
    document.querySelectorAll('.settings-pane').forEach(function (pane) {
      var nav = pane.querySelector(':scope > .settings-subnav');
      var hasSubs = !!(nav && nav.querySelector('.settings-subtab'));
      pane.classList.toggle('no-subnav', !hasSubs);
      if (nav) nav.hidden = !hasSubs;
    });
  }

  var FADE_MS = 200;
  var fading = false;

  /** 内容区先淡出 → 换页 → 再淡入 */
  function withFade(target, run) {
    if (!target || fading) {
      run();
      return;
    }
    fading = true;
    target.classList.add('is-fading');
    setTimeout(function () {
      run();
      requestAnimationFrame(function () {
        target.classList.remove('is-fading');
        setTimeout(function () {
          fading = false;
        }, FADE_MS);
      });
    }, FADE_MS);
  }

  function showSub(paneRoot, subId, instant) {
    if (!paneRoot) return;
    var cur = paneRoot.querySelector('.settings-subtab.active');
    var prevSub = cur ? cur.getAttribute('data-sub') : '';
    if (prevSub === subId) return;

    if (prevSub === 'preset' && subId !== 'preset' && window.天青_settings_preset && window.天青_settings_preset.onLeave) {
      window.天青_settings_preset.onLeave();
    }

    function apply() {
      paneRoot.querySelectorAll('.settings-subtab').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-sub') === subId);
      });
      paneRoot.querySelectorAll('.settings-subpane').forEach(function (pane) {
        pane.classList.toggle('active', pane.getAttribute('data-subpane') === subId);
      });
      if (subId === 'preset' && window.天青_settings_preset && window.天青_settings_preset.onEnter) {
        window.天青_settings_preset.onEnter();
      }
      if (subId === 'regex' && window.天青_settings_regex && window.天青_settings_regex.renderList) {
        window.天青_settings_regex.renderList();
      }
      if (subId === 'tavern-helper') window.天青_settings_tavern_helper?.render();
      if (subId === 'prompt' && window.天青_settings_prompt) {
        if (window.天青_settings_prompt.syncStatDataPrompt) {
          window.天青_settings_prompt.syncStatDataPrompt();
        } else if (window.天青_settings_prompt.renderList) {
          window.天青_settings_prompt.renderList();
        }
      }
      if (subId === 'variable' && window.天青_settings_variable && window.天青_settings_variable.onEnter) {
        window.天青_settings_variable.onEnter();
      }
      if (subId === 'image' && window.天青_settings_image && window.天青_settings_image.renderGallery) {
        window.天青_settings_image.renderGallery();
      }
      if (subId === 'phone-sys' && window.天青_settings_phone_sys && window.天青_settings_phone_sys.renderList) {
        window.天青_settings_phone_sys.renderList();
      }
      if (subId === 'user' && window.天青_settings_user && window.天青_settings_user.onEnter) {
        window.天青_settings_user.onEnter();
      }
      if (subId === 'opening' && window.天青_settings_opening && window.天青_settings_opening.onEnter) {
        window.天青_settings_opening.onEnter();
      }
      if (subId === 'gal') syncKeyLabels();
      var activeSub = paneRoot.querySelector('.settings-subtab.active');
      if (activeSub && activeSub.scrollIntoView) {
        try {
          activeSub.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
        } catch (e) {
          activeSub.scrollIntoView(false);
        }
      }
    }

    var content = paneRoot.querySelector(':scope > .settings-subcontent');
    if (instant || !content) apply();
    else withFade(content, apply);
  }

  function showTab(name, instant) {
    var cur = document.querySelector('.settings-tab.active');
    var prevTab = cur ? cur.getAttribute('data-tab') : '';
    if (prevTab === name) return;

    if (prevTab === 'system' && name !== 'system' && window.天青_settings_preset && window.天青_settings_preset.onLeave) {
      window.天青_settings_preset.onLeave();
    }

    function apply() {
      document.querySelectorAll('#settings-panel > .settings-page > .settings-tabs .settings-tab').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === name);
      });
      document.querySelectorAll('.settings-pane').forEach(function (pane) {
        pane.classList.toggle('active', pane.getAttribute('data-pane') === name);
      });
      syncSubnavVisibility();
      if (name === 'character' && window.天青_settings_character && window.天青_settings_character.onPaneEnter) {
        window.天青_settings_character.onPaneEnter();
      }
      var activeTab = document.querySelector(
        '#settings-panel .settings-tabs-scroll .settings-tab[data-tab="' + name + '"]',
      );
      if (activeTab && activeTab.scrollIntoView) {
        try {
          activeTab.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
        } catch (e) {
          activeTab.scrollIntoView(false);
        }
      }
    }

    var body = document.querySelector('#settings-panel .settings-body');
    var panelOpen = $('settings-panel') && $('settings-panel').classList.contains('open');
    if (instant || !panelOpen || !body) apply();
    else withFade(body, apply);
  }

  function loadUi() {
    try {
      var raw = JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {};
      /* 兼容旧版：dlgOpacity 曾为 0~1 小数 */
      if (typeof raw.dlgOpacity === 'number' && raw.dlgOpacity > 0 && raw.dlgOpacity <= 1) {
        if (raw.dlgBgAlpha == null) raw.dlgBgAlpha = Math.round(raw.dlgOpacity * 100);
        raw.dlgOpacity = 100;
      }
      /* 兼容：旧版曾把勾选与紧凑列表直接绑定 */
      if (raw.stDetailPresetPrompt == null && raw.stFormPresetWb != null) {
        raw.stDetailPresetPrompt = !raw.stFormPresetWb;
      }
      var ui = Object.assign({}, UI_DEFAULTS, raw);
      if (ui.stDetailPresetPrompt == null) {
        ui.stDetailPresetPrompt = !UI_DEFAULTS.stFormPresetWb;
      }
      ui.stFormPresetWb = !ui.stDetailPresetPrompt;
      ui.dlgPosY = clampInt(ui.dlgPosY, 0, 10);
      return ui;
    } catch (e) {
      return Object.assign({}, UI_DEFAULTS);
    }
  }

  function saveUi(ui) {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(ui));
    } catch (e) {}
  }

  function readPhoneTimeModeFromDom() {
    var system = $('cfg-phone-time-system');
    if (system && system.checked) return 'system';
    return 'real';
  }

  function readPhoneLayoutFromDom() {
    var stacked = $('cfg-phone-layout-topleft-stacked');
    var compact = $('cfg-phone-layout-topleft-compact');
    if (stacked && stacked.checked) return 'topleft-stacked';
    if (compact && compact.checked) return 'topleft-compact';
    return 'center';
  }

  function readPhoneSeniorityFromDom() {
    var young = $('cfg-phone-seniority-young');
    if (young && young.checked) return 'young';
    return 'old';
  }

  function readPhoneFabPositionModeFromDom() {
    var fixed = $('cfg-phone-fab-pos-fixed');
    var snap = $('cfg-phone-fab-pos-snap');
    if (fixed && fixed.checked) return 'fixed';
    if (snap && snap.checked) return 'snap';
    return 'free';
  }

  function readUiFromDom() {
    var autoCg = $('cfg-auto-enter-cg');
    var cgHideToolbar = $('cfg-cg-hide-toolbar');
    var cgHideFab = $('cfg-cg-hide-fab');
    var disableTitleVideo = $('cfg-disable-title-video');
    var dlgDynamicHeight = $('cfg-dlg-dynamic-height');
    var stFormPresetWb = $('cfg-st-form-preset-wb');
    var compatAngle = $('cfg-compat-angle');
    return {
      dlgOpacity: clampInt(($('cfg-dlg-opacity') || {}).value, 0, 100),
      dlgPosY: clampInt(($('cfg-dlg-pos-y') || {}).value, 0, 10),
      dlgDynamicHeight: dlgDynamicHeight ? !!dlgDynamicHeight.checked : UI_DEFAULTS.dlgDynamicHeight,
      dlgBorderColor: ($('cfg-dlg-border-color') || {}).value || UI_DEFAULTS.dlgBorderColor,
      dlgBorderAlpha: clampInt(($('cfg-dlg-border-alpha') || {}).value, 0, 100),
      dlgBgColor: ($('cfg-dlg-bg-color') || {}).value || UI_DEFAULTS.dlgBgColor,
      dlgBgAlpha: clampInt(($('cfg-dlg-bg-alpha') || {}).value, 0, 100),
      dlgBlur: clampInt(($('cfg-dlg-blur') || {}).value, 0, 40),
      textSize: clampInt(($('cfg-text-size') || {}).value, 12, 28),
      textShadow: clampInt(($('cfg-text-shadow') || {}).value, 0, 100),
      textTqColor: ($('cfg-text-tq-color') || {}).value || UI_DEFAULTS.textTqColor,
      textProducerColor: ($('cfg-text-producer-color') || {}).value || UI_DEFAULTS.textProducerColor,
      textOtherColor: ($('cfg-text-other-color') || {}).value || UI_DEFAULTS.textOtherColor,
      autoEnterCg: autoCg ? !!autoCg.checked : UI_DEFAULTS.autoEnterCg,
      cgHideToolbar: cgHideToolbar ? !!cgHideToolbar.checked : UI_DEFAULTS.cgHideToolbar,
      cgHideFab: cgHideFab ? !!cgHideFab.checked : UI_DEFAULTS.cgHideFab,
      phoneTimeMode: readPhoneTimeModeFromDom(),
      phoneLayout: readPhoneLayoutFromDom(),
      phoneSeniority: readPhoneSeniorityFromDom(),
      phoneAppScale: clampInt(($('cfg-phone-app-scale') || {}).value, 70, 130),
      phoneFabSize: clampInt(($('cfg-phone-fab-size') || {}).value, 36, 72),
      phoneFabColor: ($('cfg-phone-fab-color') || {}).value || UI_DEFAULTS.phoneFabColor,
      phoneFabOpacity: clampInt(($('cfg-phone-fab-opacity') || {}).value, 0, 100),
      phoneFabBlur: clampInt(($('cfg-phone-fab-blur') || {}).value, 0, 40),
      phoneFabPositionMode: readPhoneFabPositionModeFromDom(),
      disableTitleVideo: disableTitleVideo
        ? !!disableTitleVideo.checked
        : UI_DEFAULTS.disableTitleVideo,
      stDetailPresetPrompt: stFormPresetWb ? !!stFormPresetWb.checked : !UI_DEFAULTS.stFormPresetWb,
      stFormPresetWb: stFormPresetWb ? !stFormPresetWb.checked : UI_DEFAULTS.stFormPresetWb,
      compatAngleBrackets: compatAngle ? !!compatAngle.checked : UI_DEFAULTS.compatAngleBrackets,
    };
  }

  function fillUiDom(ui) {
    var map = [
      ['cfg-dlg-opacity', 'cfg-dlg-opacity-num', ui.dlgOpacity],
      ['cfg-dlg-pos-y', 'cfg-dlg-pos-y-num', ui.dlgPosY],
      ['cfg-dlg-border-alpha', 'cfg-dlg-border-alpha-num', ui.dlgBorderAlpha],
      ['cfg-dlg-bg-alpha', 'cfg-dlg-bg-alpha-num', ui.dlgBgAlpha],
      ['cfg-dlg-blur', 'cfg-dlg-blur-num', ui.dlgBlur],
      ['cfg-text-size', 'cfg-text-size-num', ui.textSize],
      ['cfg-text-shadow', 'cfg-text-shadow-num', ui.textShadow],
      ['cfg-phone-fab-size', 'cfg-phone-fab-size-num', ui.phoneFabSize],
      ['cfg-phone-fab-opacity', 'cfg-phone-fab-opacity-num', ui.phoneFabOpacity],
      ['cfg-phone-fab-blur', 'cfg-phone-fab-blur-num', ui.phoneFabBlur],
      ['cfg-phone-app-scale', 'cfg-phone-app-scale-num', ui.phoneAppScale],
    ];
    map.forEach(function (row) {
      var r = $(row[0]);
      var n = $(row[1]);
      if (r) {
        r.value = String(row[2]);
        setRangePct(r);
      }
      if (n) n.value = String(row[2]);
    });
    var bc = $('cfg-dlg-border-color');
    var bg = $('cfg-dlg-bg-color');
    var tq = $('cfg-text-tq-color');
    var tp = $('cfg-text-producer-color');
    var to = $('cfg-text-other-color');
    var autoCg = $('cfg-auto-enter-cg');
    var cgHideToolbar = $('cfg-cg-hide-toolbar');
    var cgHideFab = $('cfg-cg-hide-fab');
    var disableTitleVideo = $('cfg-disable-title-video');
    var dlgDynamicHeight = $('cfg-dlg-dynamic-height');
    if (bc) bc.value = ui.dlgBorderColor || UI_DEFAULTS.dlgBorderColor;
    if (bg) bg.value = ui.dlgBgColor || UI_DEFAULTS.dlgBgColor;
    if (tq) tq.value = ui.textTqColor || UI_DEFAULTS.textTqColor;
    if (tp) tp.value = ui.textProducerColor || UI_DEFAULTS.textProducerColor;
    if (to) to.value = ui.textOtherColor || UI_DEFAULTS.textOtherColor;
    if (autoCg) autoCg.checked = ui.autoEnterCg !== false;
    if (cgHideToolbar) cgHideToolbar.checked = ui.cgHideToolbar !== false;
    if (cgHideFab) cgHideFab.checked = ui.cgHideFab !== false;
    var phoneReal = $('cfg-phone-time-real');
    var phoneSystem = $('cfg-phone-time-system');
    var phoneMode = ui.phoneTimeMode === 'system' ? 'system' : 'real';
    if (phoneReal) phoneReal.checked = phoneMode === 'real';
    if (phoneSystem) phoneSystem.checked = phoneMode === 'system';
    var layoutCenter = $('cfg-phone-layout-center');
    var layoutStacked = $('cfg-phone-layout-topleft-stacked');
    var layoutCompact = $('cfg-phone-layout-topleft-compact');
    var phoneLayout =
      ui.phoneLayout === 'topleft-stacked'
        ? 'topleft-stacked'
        : ui.phoneLayout === 'topleft-compact'
          ? 'topleft-compact'
          : 'center';
    if (layoutCenter) layoutCenter.checked = phoneLayout === 'center';
    if (layoutStacked) layoutStacked.checked = phoneLayout === 'topleft-stacked';
    if (layoutCompact) layoutCompact.checked = phoneLayout === 'topleft-compact';
    var seniorityYoung = $('cfg-phone-seniority-young');
    var seniorityOld = $('cfg-phone-seniority-old');
    var phoneSeniority = ui.phoneSeniority === 'young' ? 'young' : 'old';
    if (seniorityYoung) seniorityYoung.checked = phoneSeniority === 'young';
    if (seniorityOld) seniorityOld.checked = phoneSeniority === 'old';
    var fabFixed = $('cfg-phone-fab-pos-fixed');
    var fabSnap = $('cfg-phone-fab-pos-snap');
    var fabFree = $('cfg-phone-fab-pos-free');
    var fabPosMode = ui.phoneFabPositionMode === 'fixed' ? 'fixed' : ui.phoneFabPositionMode === 'snap' ? 'snap' : 'free';
    if (fabFixed) fabFixed.checked = fabPosMode === 'fixed';
    if (fabSnap) fabSnap.checked = fabPosMode === 'snap';
    if (fabFree) fabFree.checked = fabPosMode === 'free';
    var phoneFabColor = $('cfg-phone-fab-color');
    if (phoneFabColor) phoneFabColor.value = ui.phoneFabColor || UI_DEFAULTS.phoneFabColor;
    if (disableTitleVideo) disableTitleVideo.checked = !!ui.disableTitleVideo;
    if (dlgDynamicHeight) dlgDynamicHeight.checked = !!ui.dlgDynamicHeight;
    var stFormPresetWb = $('cfg-st-form-preset-wb');
    if (stFormPresetWb) stFormPresetWb.checked = ui.stDetailPresetPrompt === true;
    var compatAngle = $('cfg-compat-angle');
    if (compatAngle) compatAngle.checked = ui.compatAngleBrackets === true;
  }

  function syncKeyLabels() {
    var keys = window.天青_keys;
    var name = '';
    if (keys) name = String(keys.get('user') || keys.get('producer') || '').trim();
    var lab = $('cfg-label-producer');
    if (lab) {
      lab.textContent = name || (keys ? keys.macro('producer') + ' / ' + keys.macro('user') : '{{producer}} / {{user}}');
    }
    var previewProducer = document.querySelector('#dlg-preview .dlg-preview-text.is-producer');
    if (previewProducer) {
      var shown = name || (keys ? keys.macro('producer') : '{{producer}}');
      previewProducer.textContent = '这是一段' + shown + '的示例文本';
    }
  }

  function applyUi(ui) {
    var root = document.documentElement.style;
    /* 对话框透明度：整体强度，同时缩放背景/边框 alpha 与磨砂模糊，不隐文字 */
    var strength = clampInt(ui.dlgOpacity, 0, 100) / 100;
    var bgA = Math.round(clampInt(ui.dlgBgAlpha, 0, 100) * strength);
    var bdA = Math.round(clampInt(ui.dlgBorderAlpha, 0, 100) * strength);
    var blur = Math.round(clampInt(ui.dlgBlur, 0, 40) * strength);
    var shadowA = clampInt(ui.textShadow, 0, 100) / 100;
    root.setProperty('--dlg-border', rgbaFrom(ui.dlgBorderColor, bdA));
    root.setProperty('--dlg-bg', rgbaFrom(ui.dlgBgColor, bgA));
    root.setProperty('--dlg-blur', blur + 'px');
    root.setProperty('--dlg-text-size', clampInt(ui.textSize, 12, 28) + 'px');
    root.setProperty('--dlg-text-shadow-a', String(shadowA));
    root.setProperty('--dlg-text-tq', ui.textTqColor || UI_DEFAULTS.textTqColor);
    root.setProperty('--dlg-text-producer', ui.textProducerColor || UI_DEFAULTS.textProducerColor);
    root.setProperty('--dlg-text-other', ui.textOtherColor || UI_DEFAULTS.textOtherColor);
    root.setProperty('--dlg-pos-y', String(clampInt(ui.dlgPosY, 0, 10)));
    document.documentElement.classList.toggle('tq-dlg-dynamic-height', !!ui.dlgDynamicHeight);
    document.documentElement.classList.toggle('title-video-off', !!ui.disableTitleVideo);
    document.documentElement.classList.toggle('tq-cg-hide-toolbar', ui.cgHideToolbar !== false);
    document.documentElement.classList.toggle('tq-cg-hide-fab', ui.cgHideFab !== false);
    var settingsPanel = $('settings-panel');
    if (settingsPanel) {
      settingsPanel.classList.toggle('is-st-form', ui.stFormPresetWb !== false);
    }
    applyPhoneFabUi(ui);
    applyPhoneAppScale(ui);
    fillUiDom(ui);
    syncKeyLabels();
    if (window.天青_stage && window.天青_stage.refreshDlgHeight) {
      window.天青_stage.refreshDlgHeight();
    }
    if (window.天青_system && window.天青_system.applyTitleVideo) {
      window.天青_system.applyTitleVideo();
    }
  }

  function commitUi() {
    var ui = readUiFromDom();
    saveUi(ui);
    applyUi(ui);
  }

  /** 重置本页全部 UI 设置为默认值 */
  function resetPageSettings() {
    var ui = Object.assign({}, UI_DEFAULTS);
    saveUi(ui);
    applyUi(ui);
    requestAnimationFrame(function () {
      document.querySelectorAll('#settings-panel .tq-range').forEach(setRangePct);
    });
    if (window.天青_stage && window.天青_stage.onAutoCgSettingChange) {
      window.天青_stage.onAutoCgSettingChange();
    }
    toast('已重置本页面设置');
  }

  function blurIfInside(root) {
    var ae = document.activeElement;
    if (ae && root && root.contains(ae) && typeof ae.blur === 'function') ae.blur();
  }

  function closeConfirm() {
    var box = $('tq-confirm');
    if (!box) return;
    blurIfInside(box);
    box.classList.remove('open');
    box.setAttribute('aria-hidden', 'true');
    box.setAttribute('inert', '');
    confirmYesHandler = null;
  }

  var confirmYesHandler = null;

  function openConfirm(message, onYes) {
    var box = $('tq-confirm');
    var msg = $('tq-confirm-msg');
    if (!box) return;
    if (msg) msg.textContent = message || '确认执行此操作？';
    confirmYesHandler = typeof onYes === 'function' ? onYes : null;
    box.removeAttribute('inert');
    box.setAttribute('aria-hidden', 'false');
    box.classList.add('open');
  }

  function closeApiError() {
    var box = $('tq-api-error');
    if (!box) return;
    blurIfInside(box);
    box.classList.remove('open');
    box.setAttribute('aria-hidden', 'true');
    box.setAttribute('inert', '');
  }

  function showApiError(errOrMsg) {
    var box = $('tq-api-error');
    var codeEl = $('tq-api-error-code');
    var bodyEl = $('tq-api-error-body');
    if (!box) {
      toast(String((errOrMsg && errOrMsg.message) || errOrMsg || '请求失败'));
      return;
    }
    var code = '请求错误';
    var detail = '';
    if (errOrMsg && typeof errOrMsg === 'object') {
      if (errOrMsg.codeLabel) code = String(errOrMsg.codeLabel);
      else if (errOrMsg.status) code = 'HTTP ' + errOrMsg.status;
      if (errOrMsg.name === 'FormatError' && errOrMsg.message) {
        code = String(errOrMsg.codeLabel || '格式错误');
      }
      /* 弹窗正文优先展示 API 原文；再附上简短说明 */
      var body = String(errOrMsg.body || '');
      var tip = String(errOrMsg.message || '').trim();
      if (body && tip && body.indexOf(tip) !== 0) {
        detail = tip + '\n\n—— API 返回 ——\n' + body;
      } else {
        detail = body || tip || String(errOrMsg);
      }
    } else {
      detail = String(errOrMsg || '未知错误');
      var m = detail.match(/\bHTTP\s*(\d{3})\b/i) || detail.match(/\bAPI\s+(\d{3})\b/i);
      if (m) code = 'HTTP ' + m[1];
    }
    if (codeEl) codeEl.textContent = code;
    if (bodyEl) bodyEl.value = detail;
    box.removeAttribute('inert');
    box.setAttribute('aria-hidden', 'false');
    box.classList.add('open');
  }

  function openResetConfirm() {
    openConfirm('是否需要重置本页面设置为默认状态？', resetPageSettings);
  }

  /** 清除全部 tq_plus_* 本地数据并刷新，回到首次载入状态 */
  function factoryResetAll() {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('tq_plus_') === 0) keys.push(k);
      }
      keys.forEach(function (k) {
        localStorage.removeItem(k);
      });
      if (window.天青_image_store && window.天青_image_store.clearAll) {
        try {
          window.天青_image_store.clearAll();
        } catch (e2) {}
      }
    } catch (e) {
      console.warn('[天青] 全量重置失败', e);
      toast('重置失败：无法清除本地数据');
      return;
    }
    toast('正在重置…');
    window.location.reload();
  }

  function openFactoryResetConfirm() {
    openConfirm('确定重置为初始状态？将清除全部设置、存档、对话与世界书，且无法撤销。', factoryResetAll);
  }

  function readJsonStorage(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function cloneJson(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (e) {
      return value;
    }
  }

  function downloadJsonFile(name, payload) {
    var blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /**
   * 调试：导出设置包（seed）
   * 包含：通用 UI、角色世界书、提示词、变量库、手机 App 提示词、API 非敏感参数
   * 排除：用户设定、API 密钥、模型、预设、正则
   */
  function exportSeedSettings() {
    var presetApi = window.天青_preset;
    if (!presetApi || typeof presetApi.exportWorldbook !== 'function') {
      toast('世界书导出模块未加载');
      return;
    }

    if (window.天青_settings_prompt && window.天青_settings_prompt.syncStatDataPrompt) {
      try {
        window.天青_settings_prompt.syncStatDataPrompt({ silent: true });
      } catch (e) {}
    }

    var charStore =
      window.天青_settings_character && typeof window.天青_settings_character.getStore === 'function'
        ? window.天青_settings_character.getStore()
        : readJsonStorage('tq_plus_character_tabs', null);
    var promptStore =
      window.天青_settings_prompt && typeof window.天青_settings_prompt.getStore === 'function'
        ? window.天青_settings_prompt.getStore()
        : readJsonStorage('tq_plus_system_prompts', null);

    var characterWorldbooks = [];
    var tabs = charStore && Array.isArray(charStore.tabs) ? charStore.tabs : [];
    tabs.forEach(function (tab) {
      if (!tab) return;
      var entries = Array.isArray(tab.entries) ? tab.entries : [];
      var name = String(tab.name || '世界书').trim() || '世界书';
      characterWorldbooks.push({
        tab: {
          id: String(tab.id || ''),
          name: name,
          color: tab.color || '',
          locked: !!tab.locked,
          enabled: tab.enabled !== false,
        },
        worldbook: presetApi.exportWorldbook(entries, name),
      });
    });

    var promptEntries =
      promptStore && Array.isArray(promptStore.entries) ? promptStore.entries : [];
    var promptWorldbook = presetApi.exportWorldbook(promptEntries, '提示词');

    var variablesPack;
    if (window.天青_settings_variable && typeof window.天青_settings_variable.getPackage === 'function') {
      variablesPack = window.天青_settings_variable.getPackage();
    } else {
      variablesPack = readJsonStorage('tq_plus_variables', null);
    }
    if (!variablesPack || typeof variablesPack !== 'object') {
      variablesPack = { __tq: 1, data: {}, meta: {} };
    }
    if (!variablesPack.meta || typeof variablesPack.meta !== 'object') variablesPack.meta = {};
    var defaultVariables =
      variablesPack.data && typeof variablesPack.data === 'object' && !Array.isArray(variablesPack.data)
        ? cloneJson(variablesPack.data)
        : {};
    var defaultVariablesMeta = cloneJson(variablesPack.meta);

    var ui = cloneJson(loadUi());

    var phonePrompts = null;
    if (window.天青_settings_phone_sys && typeof window.天青_settings_phone_sys.getStore === 'function') {
      phonePrompts = cloneJson(window.天青_settings_phone_sys.getStore());
    } else {
      phonePrompts = readJsonStorage('tq_plus_phone_prompts', null);
    }

    /* API：导出多套接口与路由（剔除各 profile 的密钥与模型） */
    var apiPublic = null;
    if (window.天青_api && typeof window.天青_api.loadStore === 'function') {
      var apiStore = cloneJson(window.天青_api.loadStore());
      if (apiStore && Array.isArray(apiStore.profiles)) {
        apiStore.profiles = apiStore.profiles.map(function (p) {
          var q = cloneJson(p) || {};
          delete q.apiKey;
          delete q.model;
          return q;
        });
      }
      apiPublic = apiStore;
    } else {
      var apiFull = readJsonStorage('tq_plus_api', null);
      if (apiFull && typeof apiFull === 'object') {
        apiPublic = cloneJson(apiFull);
        delete apiPublic.apiKey;
        delete apiPublic.model;
        if (Array.isArray(apiPublic.profiles)) {
          apiPublic.profiles = apiPublic.profiles.map(function (p) {
            var q = cloneJson(p) || {};
            delete q.apiKey;
            delete q.model;
            return q;
          });
        }
      }
    }

    var payload = {
      format: 'tq_plus_seed',
      version: 2,
      exportedAt: new Date().toISOString(),
      excludes: ['persona', 'apiKey', 'model', 'preset', 'regex'],
      ui: ui,
      characterWorldbooks: characterWorldbooks,
      promptWorldbook: promptWorldbook,
      variables: variablesPack,
      defaultVariables: defaultVariables,
      defaultVariablesMeta: defaultVariablesMeta,
      phonePrompts: phonePrompts,
      api: apiPublic,
    };

    downloadJsonFile('seed.json', payload);
    toast(
      '已导出设置（角色 ' +
        characterWorldbooks.length +
        ' · 提示词 ' +
        promptEntries.length +
        ' 条；已排除用户设定/密钥/模型/预设/正则）',
    );
  }

  function bindUiControls() {
    bindSliderPair('cfg-dlg-opacity', 'cfg-dlg-opacity-num', commitUi);
    bindSliderPair('cfg-dlg-pos-y', 'cfg-dlg-pos-y-num', commitUi);
    bindSliderPair('cfg-dlg-border-alpha', 'cfg-dlg-border-alpha-num', commitUi);
    bindSliderPair('cfg-dlg-bg-alpha', 'cfg-dlg-bg-alpha-num', commitUi);
    bindSliderPair('cfg-dlg-blur', 'cfg-dlg-blur-num', commitUi);
    bindSliderPair('cfg-text-size', 'cfg-text-size-num', commitUi);
    bindSliderPair('cfg-text-shadow', 'cfg-text-shadow-num', commitUi);
    bindSliderPair('cfg-phone-fab-size', 'cfg-phone-fab-size-num', commitUi);
    bindSliderPair('cfg-phone-fab-opacity', 'cfg-phone-fab-opacity-num', commitUi);
    bindSliderPair('cfg-phone-fab-blur', 'cfg-phone-fab-blur-num', commitUi);
    bindSliderPair('cfg-phone-app-scale', 'cfg-phone-app-scale-num', commitUi);

    [
      'cfg-dlg-border-color',
      'cfg-dlg-bg-color',
      'cfg-text-tq-color',
      'cfg-text-producer-color',
      'cfg-text-other-color',
      'cfg-phone-fab-color',
    ].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', commitUi);
    });

    var autoCg = $('cfg-auto-enter-cg');
    if (autoCg) {
      autoCg.addEventListener('change', function () {
        commitUi();
        if (window.天青_stage && window.天青_stage.onAutoCgSettingChange) {
          window.天青_stage.onAutoCgSettingChange();
        }
      });
    }

    [
      'cfg-cg-hide-toolbar',
      'cfg-cg-hide-fab',
      'cfg-dlg-dynamic-height',
      'cfg-st-form-preset-wb',
      'cfg-compat-angle',
    ].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('change', commitUi);
    });

    var disableTitleVideo = $('cfg-disable-title-video');
    if (disableTitleVideo) {
      disableTitleVideo.addEventListener('change', commitUi);
    }

    ['cfg-phone-time-real', 'cfg-phone-time-system'].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener('change', function () {
          commitUi();
          if (window.天青_phone && window.天青_phone.refreshClock) {
            window.天青_phone.refreshClock();
          }
        });
      }
    });

    ['cfg-phone-layout-center', 'cfg-phone-layout-topleft-stacked', 'cfg-phone-layout-topleft-compact'].forEach(
      function (id) {
        var el = $(id);
        if (el) {
          el.addEventListener('change', function () {
            commitUi();
            if (window.天青_phone && window.天青_phone.applyLayout) {
              window.天青_phone.applyLayout();
            }
          });
        }
      },
    );

    ['cfg-phone-seniority-young', 'cfg-phone-seniority-old'].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener('change', function () {
          commitUi();
          if (window.天青_phone_layout_preview && window.天青_phone_layout_preview.mount) {
            window.天青_phone_layout_preview.mount();
          }
          if (window.天青_phone && window.天青_phone.isOpen && window.天青_phone.isOpen()) {
            window.天青_phone.open();
          }
        });
      }
    });

    ['cfg-phone-fab-pos-fixed', 'cfg-phone-fab-pos-snap', 'cfg-phone-fab-pos-free'].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener('change', function () {
          commitUi();
          if (window.天青_phone_fab && window.天青_phone_fab.applyPositionMode) {
            window.天青_phone_fab.applyPositionMode(true);
          }
        });
      }
    });

    var resetBtn = $('btn-reset-page');
    if (resetBtn) resetBtn.addEventListener('click', openResetConfirm);

    var factoryResetBtn = $('btn-debug-factory-reset');
    if (factoryResetBtn) factoryResetBtn.addEventListener('click', openFactoryResetConfirm);

    var exportSeedBtn = $('btn-debug-export-seed');
    if (exportSeedBtn) exportSeedBtn.addEventListener('click', exportSeedSettings);

    var yesBtn = $('tq-confirm-yes');
    var noBtn = $('tq-confirm-no');
    var confirmBox = $('tq-confirm');
    if (yesBtn) {
      yesBtn.addEventListener('click', function () {
        var fn = confirmYesHandler;
        closeConfirm();
        if (fn) fn();
      });
    }
    if (noBtn) noBtn.addEventListener('click', closeConfirm);
    if (confirmBox) {
      confirmBox.addEventListener('click', function (e) {
        if (e.target === confirmBox) closeConfirm();
      });
    }

    var errClose = $('tq-api-error-close');
    var errOk = $('tq-api-error-ok');
    var errCopy = $('tq-api-error-copy');
    var errBox = $('tq-api-error');
    if (errClose) errClose.addEventListener('click', closeApiError);
    if (errOk) errOk.addEventListener('click', closeApiError);
    if (errBox) {
      errBox.addEventListener('click', function (e) {
        if (e.target === errBox) closeApiError();
      });
    }
    if (errCopy) {
      errCopy.addEventListener('click', function () {
        var bodyEl = $('tq-api-error-body');
        var text = bodyEl ? bodyEl.value : '';
        if (!text) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            function () {
              toast('已复制错误信息');
            },
            function () {},
          );
        }
      });
    }
  }

  function open() {
    showTab('general', true);
    var systemPane = $('pane-system');
    if (systemPane) showSub(systemPane, 'api', true);
    var panel = $('settings-panel');
    panel.removeAttribute('inert');
    panel.setAttribute('aria-hidden', 'false');
    panel.classList.add('open');
    requestAnimationFrame(function () {
      sizeTabs();
      syncSubnavVisibility();
      document.querySelectorAll('#settings-panel .tq-range').forEach(setRangePct);
      if (window.天青_phone_layout_preview && window.天青_phone_layout_preview.mount) {
        window.天青_phone_layout_preview.mount();
      }
    });
  }

  function close() {
    if (window.天青_settings_preset && window.天青_settings_preset.onLeave) {
      window.天青_settings_preset.onLeave();
    }
    var panel = $('settings-panel');
    var ae = document.activeElement;
    if (ae && panel.contains(ae) && typeof ae.blur === 'function') {
      ae.blur();
    }
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    panel.setAttribute('inert', '');
  }

  function init() {
    var svg = window.天青_svg;
    if (svg) {
      svg.mount($('btn-gear'), svg.gear);
      svg.mount($('btn-settings-close'), svg.exit);
      svg.mount($('tab-icon-general'), svg.chart);
      svg.mount($('tab-icon-character'), svg.user);
      svg.mount($('tab-icon-system'), svg.list);
      svg.mount($('tab-icon-debug'), svg.bug);
      svg.mount($('btn-reset-page-icon'), svg.refresh);
      svg.mount($('phone-fab-preview-icon'), svg.phone);
      svg.mount($('btn-debug-export-seed-icon'), svg.exportIcon);
      svg.mount($('btn-debug-factory-reset-icon'), svg.refresh);
      svg.mount($('tq-confirm-yes-icon'), svg.check);
      svg.mount($('tq-confirm-no-icon'), svg.cross);
    }

    applyUi(loadUi());
    bindUiControls();
    syncSubnavVisibility();
    if (window.天青_phone_layout_preview && window.天青_phone_layout_preview.mount) {
      window.天青_phone_layout_preview.mount();
    }
    var memoryToggle = $('cfg-memory-summary');
    if (memoryToggle && window.天青_memory) {
      var memory = window.天青_memory;
      var keys = ['main', 'phone'];
      var refreshMemory = function () {
        var cfg = memory.loadSettings();
        memoryToggle.checked = cfg.summarize;
        keys.forEach(function (key) {
          var range = $('cfg-memory-' + key);
          var num = $('cfg-memory-' + key + '-num');
          range.value = num.value = cfg[key];
          range.disabled = num.disabled = !cfg.summarize;
          setRangePct(range);
        });
      };
      var updateMemory = function () {
        try {
          memory.saveSettings({ summarize: memoryToggle.checked,
            main: Number($('cfg-memory-main').value), phone: Number($('cfg-memory-phone').value) });
        } catch (e) { toast('记忆设置保存失败，请检查本地存储'); }
        refreshMemory();
      };
      refreshMemory();
      memoryToggle.addEventListener('change', updateMemory);
      keys.forEach(function (key) {
        bindSliderPair('cfg-memory-' + key, 'cfg-memory-' + key + '-num', updateMemory);
      });
    }
    if (window.天青_settings_api) window.天青_settings_api.bind();
    if (window.天青_settings_preset) window.天青_settings_preset.bind();
    window.天青_settings_tavern_helper?.bind();
    if (window.天青_settings_regex) window.天青_settings_regex.bind();
    /* 变量需先于提示词绑定，以便「变量列表」词条能读到叶子 */
    if (window.天青_settings_variable) window.天青_settings_variable.bind();
    if (window.天青_settings_prompt) window.天青_settings_prompt.bind();
    if (window.天青_settings_image) window.天青_settings_image.bind();
    if (window.天青_settings_phone_sys) window.天青_settings_phone_sys.bind();
    if (window.天青_settings_t2i) window.天青_settings_t2i.bind();
    if (window.天青_settings_user) window.天青_settings_user.bind();
    if (window.天青_settings_opening) window.天青_settings_opening.bind();
    if (window.天青_settings_character) window.天青_settings_character.bind();

    var gear = $('btn-gear');
    if (gear) {
      gear.addEventListener('click', function (e) {
        e.stopPropagation();
        open();
      });
    }

    document.querySelectorAll('.settings-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showTab(btn.getAttribute('data-tab'));
      });
    });

    document.querySelectorAll('.settings-pane').forEach(function (pane) {
      pane.querySelectorAll('.settings-subtab').forEach(function (btn) {
        if (btn.classList.contains('char-subtab') || btn.classList.contains('char-subtab-add')) return;
        btn.addEventListener('click', function () {
          showSub(pane, btn.getAttribute('data-sub'));
          btn.classList.remove('press');
          void btn.offsetWidth;
          btn.classList.add('press');
        });
        btn.addEventListener('animationend', function (e) {
          if (e.animationName === 'settings-subtab-press') {
            btn.classList.remove('press');
          }
        });
      });
    });

    var closeBtn = $('btn-settings-close');
    if (closeBtn) {
      closeBtn.onclick = function () {
        closeBtn.classList.remove('press');
        void closeBtn.offsetWidth;
        closeBtn.classList.add('press');
        close();
      };
      closeBtn.addEventListener('animationend', function (e) {
        if (e.animationName === 'settings-subtab-press') {
          closeBtn.classList.remove('press');
        }
      });
    }

    window.天青_settings = {
      open: open,
      close: close,
      toast: toast,
      confirm: openConfirm,
      showError: showApiError,
      showTab: showTab,
      showSub: showSub,
      syncSubnavVisibility: syncSubnavVisibility,
      syncKeyLabels: syncKeyLabels,
      getUi: loadUi,
      isAutoEnterCg: function () {
        var ui = loadUi();
        return ui.autoEnterCg !== false;
      },
      isCgHideToolbar: function () {
        var ui = loadUi();
        return ui.cgHideToolbar !== false;
      },
      isCgHideFab: function () {
        var ui = loadUi();
        return ui.cgHideFab !== false;
      },
      getPhoneTimeMode: function () {
        return 'system';
      },
      getPhoneLayout: function () {
        var ui = loadUi();
        if (ui.phoneLayout === 'topleft-stacked') return 'topleft-stacked';
        if (ui.phoneLayout === 'topleft-compact') return 'topleft-compact';
        return 'center';
      },
      getPhoneSeniority: function () {
        var ui = loadUi();
        return ui.phoneSeniority === 'young' ? 'young' : 'old';
      },
      getPhoneAppScale: function () {
        var ui = loadUi();
        return clampInt(ui.phoneAppScale, 70, 130) / 100;
      },
      getPhoneFabPositionMode: function () {
        var ui = loadUi();
        if (ui.phoneFabPositionMode === 'fixed') return 'fixed';
        if (ui.phoneFabPositionMode === 'snap') return 'snap';
        return 'free';
      },
      isTitleVideoDisabled: function () {
        var ui = loadUi();
        return !!ui.disableTitleVideo;
      },
      isDlgDynamicHeight: function () {
        var ui = loadUi();
        return !!ui.dlgDynamicHeight;
      },
    };
  }

  window.天青_settings_boot = init;
})();
