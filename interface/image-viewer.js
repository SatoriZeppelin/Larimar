/* 生成图片专用查看器。任务只使用单图描述，模型的常驻词仍由 t2i 在请求时处理。 */
(function () {
  'use strict';
  const api = window.天青_t2i;
  const store = window.天青_image_store;
  const photos = new Map();
  const icons = {
    retry: 'M20 10a8 8 0 1 0-1 6M20 4v6h-6',
    close: 'M5 5l14 14M19 5L5 19',
    out: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M7 10.5h7',
    in: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M7 10.5h7M10.5 7v7',
    rotate: 'M3 8h5M3 8V3M3 8a9 9 0 1 1 0 8',
    edit: 'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4M13 21h8',
    save: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    view: 'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6'
  };
  function button(key, label, text) {
    const icon = icons[key] ? `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[key]}"/></svg>` : '';
    return `<button type="button" data-iv="${key}" title="${label}" aria-label="${label}">${icon}${text || ''}</button>`;
  }
  const dialog = document.createElement('dialog');
  dialog.id = 'gen-viewer';
  dialog.setAttribute('aria-label', '生成图片预览');
  dialog.innerHTML = `
    <div class="iv-canvas"><img alt="生成图片" draggable="false" hidden></div>
    <div class="iv-top">${button('retry','重新生成','重新生成')}${button('close','关闭')}</div>
    <div class="iv-note" role="status"></div>
    <div class="iv-bar" role="group" aria-label="图片工具">
      ${button('out','缩小')}<output>100%</output>${button('in','放大')}
      ${button('actual','原始大小','1:1')}<i></i>${button('rotate','向左旋转 90°')}
      ${button('edit','编辑提示词')}${button('save','保存图片')}
    </div>
    <form class="iv-editor" hidden>
      <label for="iv-description">编辑提示词</label>
      <textarea id="iv-description" rows="7" required></textarea>
      <div><button type="button" data-iv="cancel">取消</button><button type="submit">重新生成</button></div>
    </form>
    <section class="iv-save-sheet" role="dialog" aria-label="保存图片到相册" aria-modal="true" hidden>
      <header>长按下方图片 → 选择“保存到相册 / 添加到照片”</header>
      <div class="iv-save-image"><img alt="长按保存原图"></div>
      <p class="iv-save-status" role="status"></p>
      <footer><button type="button" class="iv-save-download">浏览器直接下载</button><button type="button" class="iv-save-close">关闭</button></footer>
    </section>`;
  document.body.appendChild(dialog);
  const find = s => dialog.querySelector(s);
  const canvas = find('.iv-canvas'), img = find('img'), editor = find('form'), field = find('textarea');
  const note = find('.iv-note');
  const saveSheet = find('.iv-save-sheet'), albumImage = find('.iv-save-image img'), albumStatus = find('.iv-save-status');
  let albumEpoch = 0, albumObjectUrl = '';
  let current = null, drag = null, scale = 1, turns = 0, x = 0, y = 0, fitting = true;

  function rememberPhoto(m, scene) {
    if (!m.photoPrompt || !m.photoId) return;
    photos.set(String(m.photoId), {scene, prompt: m.photoPrompt, ratio: m.photoRatio || (scene === 'line' ? '3:4' : '4:3'), mainMsgIndex: m.mainMsgIndex});
  }
  function placeholder(error) {
    return error ? `<div class="t2i-photo-placeholder is-error">${button('retry','重新生成','重新生成')}${button('edit','编辑提示词')}图片生成失败</div>`
      : '<div class="t2i-photo-placeholder">正在生成图片…</div>';
  }
  function missing(wrap) {
    const state = api.getJobState(wrap.dataset.t2iId);
    if (wrap.isConnected && !wrap.querySelector('img') && (!state || state.status !== 'generating')) wrap.innerHTML = placeholder(true);
  }
  function attachCg(root, id) {
    if (!root) return;
    let tools = root.querySelector('.iv-cg');
    if (!String(id).startsWith('gen:')) {
      if (tools) tools.remove();
      return;
    }
    if (!tools) {
      tools = document.createElement('div');
      tools.className = 'iv-cg';
      tools.innerHTML = button('retry','重新生成','重新生成') + button('view','查看或编辑图片');
      root.appendChild(tools);
    }
    tools.dataset.t2iId = id;
    tools.querySelector('button').disabled = api.getJobState(id)?.status === 'generating';
  }
  async function retryInline(id, host) {
    if (!id) return;
    const curState = api.getJobState(id);
    if (curState && curState.status === 'generating') return;
    const record = await store.getImageRecord(id).catch(() => null);
    const state = api.getJobState(id) || {};
    const source = state.prompt ? state : record || photos.get(id) || state;
    const job = {
      id,
      scene: source.scene,
      prompt: source.prompt,
      ratio: source.ratio,
      title: source.title,
      mainMsgIndex: source.mainMsgIndex,
      savedToGallery: record?.savedToGallery,
      force: true,
    };
    if (!job.prompt) return open(id, '', 'edit');
    if (!api.isSceneEnabled(job.scene)) {
      if (window.天青_settings && window.天青_settings.toast) {
        window.天青_settings.toast('请先在文生图设置中启用对应场景和生图通道');
      }
      return;
    }
    if (host && host.querySelector('.t2i-photo-placeholder')) {
      host.innerHTML = placeholder(false);
    }
    api.enqueue(job);
  }
  document.addEventListener('click', e => {
    const btn = e.target.closest('.iv-cg [data-iv], .t2i-photo-placeholder [data-iv]');
    if (!btn) return;
    e.stopPropagation();
    e.preventDefault();
    const host = btn.closest('[data-t2i-id]');
    if (!host) return;
    if (btn.dataset.iv === 'retry') return retryInline(host.dataset.t2iId, host);
    open(host.dataset.t2iId, '', btn.dataset.iv);
  }, true);

  function update() {
    if (!current) return;
    const busy = current.busy || !current.ready;
    for (const btn of dialog.querySelectorAll('[data-iv]')) {
      const action = btn.dataset.iv;
      if (action === 'retry' || action === 'edit') btn.disabled = busy;
      else if (action === 'save') btn.disabled = busy || img.hidden || !current.blob;
      else if (action !== 'close' && action !== 'cancel') btn.disabled = img.hidden;
    }
    find('output').textContent = img.hidden ? '—' : Math.round(scale * 100) + '%';
    note.textContent = current.busy ? '正在生成图片…' : current.message || '';
  }
  function layout() {
    if (!current || img.hidden || !img.naturalWidth) return;
    const w = turns % 2 ? img.naturalHeight : img.naturalWidth;
    const h = turns % 2 ? img.naturalWidth : img.naturalHeight;
    if (fitting) scale = Math.min(canvas.clientWidth / w, canvas.clientHeight / h, 1);
    const dx = Math.max(0, (w * scale - canvas.clientWidth) / 2);
    const dy = Math.max(0, (h * scale - canvas.clientHeight) / 2);
    x = Math.max(-dx, Math.min(x, dx));
    y = Math.max(-dy, Math.min(y, dy));
    img.style.transform = `translate(${x}px,${y}px) rotate(${-90 * turns}deg) scale(${scale})`;
    find('output').textContent = Math.round(scale * 100) + '%';
  }
  function show(url) {
    if (!url || img.getAttribute('src') === url) return;
    fitting = true;
    turns = x = y = 0;
    img.hidden = true;
    img.src = url;
  }
  img.onload = () => { img.hidden = false; layout(); update(); };
  img.onerror = () => { if (current) { current.message = '图片无法加载，请重新生成'; update(); } };
  window.addEventListener('resize', layout);
  function zoom(factor) {
    if (img.hidden) return;
    fitting = false;
    scale = Math.min(10, Math.max(Math.min(0.02, scale), scale * factor));
    layout();
  }
  canvas.onwheel = e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2); };
  canvas.onpointerdown = e => {
    if (e.button || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {id: e.pointerId, x: e.clientX - x, y: e.clientY - y};
  };
  canvas.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    x = e.clientX - drag.x;
    y = e.clientY - drag.y;
    layout();
  };
  canvas.onlostpointercapture = () => { drag = null; };

  const imageExtensions = Object.freeze({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/avif':'avif','image/gif':'gif'});
  function imageFilename(blob) {
    const ext = imageExtensions[blob?.type];
    if (!ext) throw new Error('不支持的原图 MIME 类型：' + (blob?.type || '未知'));
    const stamp = new Date().toISOString().slice(0,19).replace(/[-:]/g,'').replace('T','-');
    return 'tianqing-' + stamp + '.' + ext;
  }
  async function prepareSaveBlob(view, url, record) {
    const epoch = view.blobEpoch = (view.blobEpoch || 0) + 1;
    view.blob = null;
    update();
    if (!url && !record?.blob) return;
    try {
      if (record === undefined) record = await store.getImageRecord(view.id);
      let blob = record?.blob;
      if (!blob && url) {
        const response = await fetch(url);
        if (!response.ok) throw new Error('原图下载 HTTP ' + response.status);
        blob = await response.blob();
      }
      if (!(blob instanceof Blob) || !blob.size) throw new Error('原图数据为空');
      imageFilename(blob);
      if (current !== view || epoch !== view.blobEpoch) return;
      view.blob = blob;
      update();
    } catch (error) {
      if (current !== view || epoch !== view.blobEpoch) return;
      view.message = '无法准备原图：' + error.message;
      update();
    }
  }
  async function open(id, url, action) {
    hideSaveSheet();
    const view = current = {id, ready: false, busy: false, blob: null};
    editor.hidden = true;
    img.hidden = true;
    img.removeAttribute('src');
    if (!dialog.open) dialog.showModal();
    show(url);
    update();
    let record;
    try {
      record = await store.getImageRecord(id);
    } catch (error) {
      if (view !== current) return;
      view.message = '读取原图记录失败：' + error.message;
      update();
    }
    if (view !== current) return;
    const state = api.getJobState(id) || {};
    const source = state.prompt ? state : record || photos.get(id) || state;
    view.job = {id, scene: source.scene, prompt: source.prompt, ratio: source.ratio, title: source.title,
      mainMsgIndex: source.mainMsgIndex, savedToGallery: record?.savedToGallery, force: true};
    view.busy = state.status === 'generating';
    view.ready = true;
    if (!url && !state.url && record) {
      try { url = await store.getImageUrl(id); }
      catch (error) { view.message = '读取原图地址失败：' + error.message; }
    }
    if (view !== current) return;
    show(state.url || url);
    await prepareSaveBlob(view, state.url || url, record || null);
    if (view !== current) return;
    if (!img.hasAttribute('src')) view.message = '未生成图片，可重新生成或编辑提示词';
    update();
    if (!view.busy && action === 'retry') retry();
    if (!view.busy && action === 'edit') edit();
  }
  function edit() {
    field.value = current.job.prompt || '';
    editor.hidden = false;
    field.focus();
  }
  function endEdit() {
    editor.hidden = true;
    find('[data-iv="edit"]').focus();
  }
  function retry() {
    const view = current;
    if (!view?.ready || view.busy) return;
    if (!view.job.prompt) return edit();
    if (!api.isSceneEnabled(view.job.scene)) {
      view.message = '请先在文生图设置中启用对应场景和生图通道';
      return update();
    }
    view.busy = true;
    update();
    api.enqueue(view.job).then(result => {
      if (current !== view || !view.busy) return;
      view.busy = false;
      view.message = result?.url ? '' : '图片生成失败，请重试';
      if (result?.url) { show(result.url); prepareSaveBlob(view, result.url); }
      update();
    });
  }
  api.subscribe(state => {
    const cg = document.querySelector('.iv-cg');
    if (cg?.dataset.t2iId === state.id) cg.querySelector('button').disabled = state.status === 'generating';
    const view = current;
    if (!view || view.id !== state.id) return;
    view.busy = state.status === 'generating';
    view.message = state.status === 'error' ? '图片生成失败，请重试或编辑提示词' : '';
    if (state.status === 'done' && state.url) {
      show(state.url);
      hideSaveSheet();
      prepareSaveBlob(view, state.url);
    }
    update();
  });
  editor.onsubmit = e => {
    e.preventDefault();
    if (!field.value.trim()) return field.focus();
    current.job.prompt = field.value.trim();
    endEdit();
    retry();
  };
  function close() {
    hideSaveSheet();
    current = null;
    field.value = '';
    img.removeAttribute('src');
    dialog.close();
  }
  dialog.oncancel = e => { e.preventDefault(); if (!saveSheet.hidden) hideSaveSheet(); else if (editor.hidden) close(); else endEdit(); };
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onclick = e => {
    e.stopPropagation();
    const key = e.target.closest('[data-iv]')?.dataset.iv;
    if (!editor.hidden) {
      if (key === 'cancel') endEdit();
      return;
    }
    switch (key) {
      case 'close': close(); break;
      case 'retry': retry(); break;
      case 'edit': edit(); break;
      case 'in': zoom(1.2); break;
      case 'out': zoom(1 / 1.2); break;
      case 'actual': fitting = false; scale = 1; x = y = 0; layout(); break;
      case 'rotate': turns = (turns + 1) % 4; x = y = 0; layout(); break;
      case 'save': save(); break;
    }
  };
  function downloadOriginal(view) {
    if (!view?.blob) throw new Error('原图尚未准备完成');
    const link = document.createElement('a');
    const url = URL.createObjectURL(view.blob);
    link.href = url;
    link.download = imageFilename(view.blob);
    dialog.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    window.天青_settings?.toast('已发起原图下载');
  }
  function hideSaveSheet() {
    albumEpoch++;
    saveSheet.hidden = true;
    albumImage.removeAttribute('src');
    albumStatus.textContent = '';
    if (albumObjectUrl) URL.revokeObjectURL(albumObjectUrl);
    albumObjectUrl = '';
  }
  function openSaveSheet(view) {
    if (current !== view || !view.blob) return;
    hideSaveSheet();
    const epoch = albumEpoch;
    saveSheet.hidden = false;
    albumStatus.textContent = '正在准备原图…';
    const setImage = url => {
      if (current !== view || albumEpoch !== epoch || saveSheet.hidden) return;
      albumImage.src = url;
      albumStatus.textContent = '';
    };
    const useObjectUrl = () => {
      if (current !== view || albumEpoch !== epoch || saveSheet.hidden) return;
      albumObjectUrl = URL.createObjectURL(view.blob);
      setImage(albumObjectUrl);
    };
    if (view.blob.size > 8 * 1024 * 1024) return useObjectUrl();
    const reader = new FileReader();
    reader.onload = () => setImage(reader.result);
    reader.onerror = () => {
      if (current !== view || albumEpoch !== epoch) return;
      albumStatus.textContent = '图片转换失败，改用原图链接';
      useObjectUrl();
    };
    reader.readAsDataURL(view.blob);
  }
  for (const event of ['pointerdown','pointerup','pointermove','touchstart','touchmove','touchend','contextmenu']) {
    saveSheet.addEventListener(event, e => e.stopPropagation());
  }
  saveSheet.onclick = e => {
    e.stopPropagation();
    if (e.target.closest('.iv-save-close')) hideSaveSheet();
    else if (e.target.closest('.iv-save-download')) downloadOriginal(current);
  };
  function save() {
    const view = current;
    if (!view?.blob || view.busy) return;
    const ua = navigator.userAgent || '';
    const restricted = /MicroMessenger|MQQBrowser|; wv|Weibo/i.test(ua) || ua.includes('QQ/');
    const mobile = restricted || matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    if (!mobile) return downloadOriginal(view);
    if (restricted || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return openSaveSheet(view);
    const file = new File([view.blob], imageFilename(view.blob), {type:view.blob.type});
    const payload = {files:[file], title:'保存图片'};
    try {
      if (!navigator.canShare({files:payload.files})) return openSaveSheet(view);
      Promise.resolve(navigator.share(payload)).catch(error => {
        if (error.name !== 'AbortError' && current === view) openSaveSheet(view);
      });
    } catch (error) {
      if (error.name !== 'AbortError' && current === view) openSaveSheet(view);
    }
  }
  window.天青_viewer = {open, attachCg, rememberPhoto, missing, placeholder};
})();
