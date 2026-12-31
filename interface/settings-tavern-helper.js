(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const helper = () => window.天青_tavernHelper;
  const pane = () => $('settings-pane-tavern-helper');
  const toast = msg => window.天青_settings.toast(msg);
  const scope = () => ({ type: $('th-scope').value });
  const variables = () => helper()?.TavernHelper || window.TavernHelper;
  const scripts = global => global ? helper().getGlobalScripts() : helper().getPresetScripts();

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function action(fn) {
    return async function () {
      try {
        await fn();
      } catch (err) {
        console.error('[酒馆助手]', err);
        toast('酒馆助手操作失败 · ' + err.message);
        refresh();
      }
    };
  }

  function button(parent, label, fn) {
    const btn = el('button', label, 'th-btn');
    btn.type = 'button';
    btn.onclick = action(fn);
    parent.append(btn);
    return btn;
  }

  function shortcuts(parent, id, buttons, enabled) {
    for (const btn of buttons || []) {
      if (!btn.name || btn.visible === false) continue;
      button(parent, btn.name, () => helper().triggerScriptButton(id, btn.name)).disabled = !enabled;
    }
  }

  function syncPreset() {
    const draft = window.天青_settings_preset?.getWorking();
    if (draft) draft.tavernHelper = window.天青_preset.load().tavernHelper;
  }

  async function save(global, list, openId) {
    const h = helper();
    if (global) await h.saveGlobalScripts(list);
    else {
      await h.savePresetScripts(list);
      syncPreset();
    }
    await h.reloadAll();
    renderList(global, openId);
    refresh();
    toast('脚本库已更新');
  }

  function addGlobal(items, edit) {
    if (!Array.isArray(items) || !items.length || items.some(s => !s || typeof s.content !== 'string')) {
      throw new Error('未找到有效脚本');
    }
    const list = scripts(true);
    const ids = new Set([...list, ...scripts(false)].map(s => s.id));
    for (const s of items) {
      const id = !s.id || ids.has(s.id) ? crypto.randomUUID() : s.id;
      ids.add(id);
      list.push({ ...s, id, enabled: false });
    }
    return save(true, list, edit ? list.at(-1).id : null);
  }

  async function importFile() {
    const input = $('th-file');
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    if (!/\.(js|json)$/i.test(file.name)) throw new Error('请选择 .js 或 .json 文件');
    const content = await file.text();
    if (!content.trim()) throw new Error('脚本文件为空');
    const items = /\.js$/i.test(file.name)
      ? [{ name: file.name.slice(0, -3), content }]
      : await helper().importScriptsFromJson(content);
    await addGlobal(items);
  }

  function download(script) {
    const link = el('a');
    const json = helper().exportScriptsToJson([script]);
    link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    link.download = script.name + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function renderList(global, openId) {
    const root = $(global ? 'th-global' : 'th-preset');
    const list = scripts(global);
    root.replaceChildren();
    if (!list.length) root.append(el('p', global ? '暂无全局脚本。可导入或新建脚本，检查源码后再启用。' :
      '当前预设未内嵌酒馆助手脚本。导入含脚本的酒馆预设后将在此自动挂载。'));
    for (const s of list) {
      const card = el('article');
      card.dataset.id = s.id;
      const row = el('div', null, 'th-row');
      const toggle = el('input');
      toggle.type = 'checkbox';
      toggle.checked = s.enabled;
      toggle.setAttribute('aria-label', '启用 ' + s.name);
      function update(fields) {
        return save(global, list.map(item => item === s ? { ...item, ...fields } : item));
      }
      toggle.onchange = action(() => update({ enabled: toggle.checked }));
      row.append(toggle, el('strong', s.name), el('span', '', 'th-status'));
      const quick = el('div', null, 'th-row th-quick');
      const editor = el('details');
      editor.append(el('summary', '编辑脚本'));
      function field(label, value, rows) {
        const wrap = el('label', label);
        const input = el(rows ? 'textarea' : 'input', null, 'tq-input');
        if (rows) input.rows = rows;
        input.value = value || '';
        input.spellcheck = false;
        wrap.append(input);
        editor.append(wrap);
        return input;
      }
      const name = field('名称', s.name);
      const info = field('说明', s.info, 2);
      const code = field('JavaScript 源码', s.content, 10);
      button(editor, '保存脚本', () => {
        if (!name.value.trim()) throw new Error('请输入脚本名称');
        return update({ name: name.value.trim(), info: info.value, content: code.value });
      });
      button(row, '重载', () => helper().reloadScript(s.id));
      button(row, '导出 JSON', () => download(s));
      if (global) button(row, '删除', () => {
        if (confirm('删除全局脚本「' + s.name + '」？')) return save(true, list.filter(item => item !== s));
      });
      else button(row, '复制到全局', () => addGlobal([s]));
      card.append(row, quick, editor);
      root.append(card);
      if (s.id === openId) {
        editor.open = true;
        name.focus();
        name.select();
      }
    }
  }

  function refresh() {
    const h = helper();
    if (!h || !$('th-enabled')) return;
    $('th-enabled').checked = h.isEnabled();
    const runtime = h.getRuntimeState();
    $('th-count').textContent = '运行中脚本 ' + runtime.length + ' 个';
    $('th-hook').hidden = !h.hasExternalFetchHook?.();
    for (const global of [false, true]) {
      const list = scripts(global);
      for (const card of $(global ? 'th-global' : 'th-preset').children) {
        const s = list.find(item => item.id === card.dataset.id);
        if (!s) continue;
        const active = runtime.find(r => r.id === s.id && r.source === (global ? 'global' : 'preset'));
        const status = card.querySelector('.th-status');
        status.textContent = active ? '运行中' : s.enabled ? '未运行' : '已停用';
        status.classList.toggle('is-on', !!active);
        card.querySelector('input').checked = s.enabled;
        const group = card.querySelector('.th-quick');
        group.replaceChildren();
        shortcuts(group, s.id, active?.buttons?.length ? active.buttons :
          s.button?.enabled ? s.button.buttons : [], !!active);
      }
    }
    $('th-logs').textContent = h.getLogs().slice(-100).reverse()
      .map(line => typeof line === 'string' ? line : JSON.stringify(line)).join('\n') || '暂无运行日志';
  }

  function readVariables() {
    $('th-vars').value = JSON.stringify(variables().getVariables(scope()), null, 2);
  }

  async function writeVariables(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('变量必须是 JSON 对象');
    await variables().replaceVariables(value, scope());
    if (scope().type === 'preset') syncPreset();
    readVariables();
    toast('当前作用域变量已更新');
  }

  function render() {
    if (!$('th-enabled')) return;
    renderList(false);
    renderList(true);
    refresh();
    readVariables();
  }

  function panelBootstrap() {
    for (const name of ['localStorage', 'sessionStorage']) {
      try {
        void window[name];
      } catch (error) {
        if (error.name !== 'SecurityError') throw error;
        const items = new Map();
        const storage = new Proxy({
          get length() { return items.size; },
          key: i => Array.from(items.keys())[i >>> 0] ?? null,
          getItem: k => items.get(String(k)) ?? null,
          setItem(k, v) { items.set(String(k), String(v)); },
          removeItem(k) { items.delete(String(k)); },
          clear() { items.clear(); }
        }, {
          get: (target, k) => k in target ? target[k] : items.get(k),
          set(target, k, v) { target.setItem(k, v); return true; },
          deleteProperty(target, k) { target.removeItem(k); return true; }
        });
        Object.defineProperty(window, name, { value: storage });
      }
    }
    const post = payload => parent.postMessage({ __tq_th_panel: true, ...payload }, '*');
    // 部分预设直接操作父页的 #send_textarea 和 #send_but，沙盒内改走消息。
    document.addEventListener('click', e => {
      const block = e.target.closest('.choice-block[data-val]');
      const mode = document.querySelector('.toggle-item.is-selected[data-strategy]')?.dataset.strategy;
      if (!block || !['direct', 'concat'].includes(mode)) return;
      e.stopPropagation();
      post({ type: 'choice', mode, text: decodeURIComponent(block.dataset.val) });
    }, true);
    window.triggerSlash = window.triggerSlashWithResult = cmd => {
      post({ type: 'slash', cmd: String(cmd || '') });
      return Promise.resolve('');
    };
    window.TavernHelper = {
      triggerSlash: window.triggerSlash,
      eventEmit: (ev, data) => post({ type: 'event', event: String(ev || ''), data })
    };
  }

  window.addEventListener('message', e => {
    const data = e.data;
    if (data?.__tq_th_panel !== true || !e.source ||
        e.source !== document.querySelector('#th-dialog[open] iframe')?.contentWindow) return;
    if (data.type === 'choice' && typeof data.text === 'string' && data.text.trim() &&
        ['direct', 'concat'].includes(data.mode)) {
      const input = document.querySelector('#choices.show .choices-manual__input');
      if (!input) return toast('舞台自由输入框未打开');
      input.value = data.mode === 'concat' ? [input.value.trim(), data.text].filter(Boolean).join(' ') : data.text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (data.mode === 'direct') input.closest('.choices-manual').querySelector('.choices-manual__send').click();
    } else if (data.type === 'slash' && typeof data.cmd === 'string') {
      action(() => window.TavernHelper.triggerSlash(data.cmd))();
    } else if (data.type === 'event' && typeof data.event === 'string') {
      action(() => window.TavernHelper.eventEmit(data.event, data.data))();
    }
  });

  function buildPanelDocument(html) {
    const head = '<meta charset="utf-8"><style>' +
      'html,body{background:#0d1520;color:#dbe9f6;font-family:system-ui,sans-serif;line-height:1.65}' +
      'body{margin:0;padding:12px;overflow-wrap:anywhere}img{max-width:100%}' +
      '.th-raw{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style>' +
      '<script>(' + panelBootstrap.toString() + ')();</script>';
    const isMarkup = /<!doctype\s+html\b|<(?:html|head|body|style|script|div|details|summary|table|section|article|main|header|footer|aside|nav|p|h[1-6]|ul|ol|li|blockquote|pre|form|button|img|svg|link|meta|span|br|hr|strong|em|a)(?=[\s/>])/i.test(html);
    if (!isMarkup) {
      const rawView = el('pre', html, 'th-raw');
      return '<!doctype html><html><head>' + head + '</head><body>' + rawView.outerHTML + '</body></html>';
    }
    if (/<head(?:\s[^>]*)?>/i.test(html)) {
      return html.replace(/<head(?:\s[^>]*)?>/i, tag => tag + head);
    }
    if (/<html(?:\s[^>]*)?>/i.test(html)) {
      return html.replace(/<html(?:\s[^>]*)?>/i, tag => tag + '<head>' + head + '</head>');
    }
    return '<!doctype html><html><head>' + head + '</head><body>' +
      html.replace(/^\s*<!doctype\s+html[^>]*>/i, '') + '</body></html>';
  }

  function openStage() {
    const dialog = el('dialog');
    dialog.id = 'th-dialog';
    dialog.setAttribute('aria-label', '酒馆面板');
    const head = el('div', null, 'th-row');
    head.append(el('strong', '酒馆面板'));
    button(head, '关闭', () => dialog.close());
    dialog.append(head);
    for (const script of helper()?.getRuntimeState() || []) {
      const group = el('div', null, 'th-row');
      shortcuts(group, script.id, script.buttons, true);
      if (group.childElementCount) {
        group.prepend(el('span', script.name));
        dialog.append(group);
      }
    }
    const messages = window.天青_save.load()?.messages || [];
    const raw = messages.findLast(m => m.role === 'assistant')?.tavernRaw;
    const html = raw && window.天青_regex?.applyMarkdownDisplay?.(raw, 'assistant', 0);
    if (html) {
      const frame = el('iframe');
      frame.title = '本轮酒馆美化';
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.srcdoc = buildPanelDocument(html);
      dialog.append(frame);
    } else dialog.append(el('p', '本轮暂无酒馆美化内容'));
    dialog.onclose = () => dialog.remove();
    dialog.onkeydown = e => e.stopPropagation();
    window.天青_stage?.stopAuto();
    document.body.append(dialog);
    dialog.showModal();
  }

  function bind() {
    $('btn-gal-tavern').onclick = action(openStage);
    const required = ['isEnabled', 'getGlobalScripts', 'getPresetScripts', 'getRuntimeState', 'getLogs'];
    if (required.some(key => typeof helper()?.[key] !== 'function') ||
        typeof variables()?.getVariables !== 'function') {
      pane().textContent = '酒馆助手未加载，请检查脚本依赖。';
      return;
    }
    pane().innerHTML = `
      <section>
        <div class="th-row"><label><input id="th-enabled" type="checkbox"> 启用酒馆助手沙盒</label>
          <span id="th-count" class="th-status"></span><span id="th-hook" class="th-status is-on" hidden>网络钩子已激活</span>
        </div>
        <div id="th-tools" class="th-row"></div>
        <input hidden type="file" accept=".json,.js" id="th-file">
      </section>
      <section><h4>预设附带脚本</h4><div id="th-preset"></div></section>
      <section><h4>全局脚本库</h4><div id="th-global"></div></section>
      <section><details><summary>酒馆变量与运行日志</summary>
        <div class="th-row" id="th-actions"><select id="th-scope" aria-label="变量作用域">
          <option value="chat">当前对话 chat</option><option value="preset">当前预设 preset</option>
          <option value="global">全局 global</option></select></div>
        <textarea id="th-vars" class="tq-input" rows="8" aria-label="变量 JSON" spellcheck="false"></textarea>
        <div class="th-row" id="th-log-tools"><strong>最近运行日志</strong></div><pre id="th-logs"></pre>
      </details></section>`;
    $('th-enabled').onchange = action(async () => {
      await helper().setEnabled($('th-enabled').checked);
      await helper().reloadAll();
      refresh();
    });
    button($('th-tools'), '查看本轮酒馆面板', openStage);
    button($('th-tools'), '重载全部脚本', () => helper().reloadAll());
    button($('th-tools'), '导入脚本 (.json/.js)', () => $('th-file').click());
    button($('th-tools'), '新建全局脚本', () => addGlobal([{ name: '新脚本', content: '' }], true));
    $('th-file').onchange = action(importFile);
    $('th-scope').onchange = action(readVariables);
    button($('th-actions'), '保存变量', () => writeVariables(JSON.parse($('th-vars').value)));
    button($('th-actions'), '清空当前作用域变量', () => {
      if (confirm('清空当前作用域全部变量？')) return writeVariables({});
    });
    button($('th-log-tools'), '清空日志', () => { helper().clearLogs(); refresh(); });
    helper().subscribeUi?.(() => {
      if (pane().classList.contains('active')) refresh();
    });
    render();
  }

  window.天青_settings_tavern_helper = { bind, render };
})();
