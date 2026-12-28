/* 游戏内推文和 LINE 图片的草稿。确认发送之前不写入消息或图库。 */
(function () {
  'use strict';
  const images = window.天青_image_store;
  const ai = window.天青_t2i;
  function open(scene, bind, commit) {
    if (document.getElementById('phone-compose')) return;
    const tweet = scene === 'twitter';
    const box = document.createElement('dialog');
    box.id = 'phone-compose';
    box.className = scene;
    box.setAttribute('aria-labelledby', 'pc-title');
    box.innerHTML = `
      <header><button type="button" data-do="cancel">取消</button><strong id="pc-title">${tweet ? '发布推文' : '发送图片'}</strong>
        <button type="button" data-do="send" disabled>${tweet ? '发布' : '发送'}</button></header>
      ${tweet ? '<b>天青 <small>@larimar_official</small></b>' : ''}
      <textarea maxlength="${tweet ? 280 : 80}" rows="${tweet ? 4 : 2}" aria-label="${tweet ? '推文正文' : '图片描述'}" placeholder="${tweet ? '分享新动态…' : '图片描述（可选，供对方理解图片）'}"></textarea>
      <div class="pc-preview" hidden><img alt="待发送图片"><button type="button" data-do="remove" aria-label="移除图片">×</button></div>
      <nav><button type="button" data-do="local">本地图片</button><button type="button" data-do="gallery">图库</button><button type="button" data-do="ai">AI 生图</button><small></small></nav>
      <input type="file" accept="image/png,image/jpeg,image/webp" hidden>
      <section class="pc-grid" hidden></section>
      <section class="pc-ai" hidden><textarea rows="3" aria-label="生图描述" placeholder="输入生图描述"></textarea>
        <select aria-label="比例"><option>4:3</option><option>3:4</option><option>1:1</option><option>16:9</option><option>9:16</option></select>
        <button type="button" data-do="generate">生成</button><small> 将调用生图接口</small></section>
      <footer role="status"></footer>`;
    document.body.appendChild(box);
    const get = s => box.querySelector(s);
    const text = get('textarea'), grid = get('.pc-grid'), panel = get('.pc-ai'), file = get('input');
    const note = get('footer'), preview = get('.pc-preview'), picture = get('img');
    const send = get('[data-do=send]');
    let media = null, busy = false, url = '', saving = false;
    function refresh() {
      get('nav small').textContent = text.value.length + '/' + text.maxLength;
      send.disabled = busy || (!media && (!tweet || !text.value.trim()));
    }
    function release() {
      if (url) URL.revokeObjectURL(url);
      url = '';
    }
    function select(item) {
      release();
      media = item;
      preview.hidden = !item;
      if (item) {
        url = URL.createObjectURL(item.blob);
        picture.src = url;
        grid.hidden = panel.hidden = true;
      } else picture.removeAttribute('src');
      refresh();
    }
    async function gallery() {
      const rows = await images.listImages({savedOnly:true});
      grid.replaceChildren();
      grid.hidden = false;
      if (!rows.length) note.textContent = '图库暂无图片';
      for (const row of rows) {
        const btn = document.createElement('button');
        const img = document.createElement('img');
        img.src = row.url;
        img.alt = row.title || '选择图片';
        img.loading = 'lazy';
        btn.dataset.do = 'pick';
        btn.dataset.id = row.id;
        btn.appendChild(img);
        grid.appendChild(btn);
      }
    }
    async function publish() {
      if (send.disabled) return;
      saving = true;
      const photo = {};
      if (media) {
        const id = scene + ':sent:' + Date.now() + ':' + Math.random().toString(36).slice(2);
        const save = !!media.generated && ai.loadConfig().autoSave;
        await images.putImage(id, media.blob, {scene, mainMsgIndex: bind, savedToGallery: save,
          prompt: media.prompt, ratio: media.ratio, provider: media.provider, title: tweet ? '官方推文' : 'LINE 图片'});
        photo.photoId = id;
        photo.photoRatio = media.ratio || '4:3';
        photo.photoPrompt = tweet ? '' : text.value.trim();
      }
      if (!commit(text.value.trim(), photo)) {
        if (photo.photoId) await images.deleteImage(photo.photoId);
        throw new Error('发送失败，请检查存储空间或重新打开当前会话');
      }
      box.close();
    }
    async function run(action, id) {
      if (busy) return;
      note.textContent = '';
      if (action === 'cancel') return box.close();
      if (action === 'local') return file.click();
      if (action === 'remove') return select(null);
      if (action === 'ai') {
        grid.hidden = true;
        panel.hidden = !panel.hidden;
        if (!panel.hidden) get('.pc-ai textarea').focus();
        return;
      }
      busy = true;
      box.setAttribute('aria-busy', 'true');
      text.readOnly = true;
      try {
        if (action === 'send') await publish();
        if (action === 'gallery') {
          panel.hidden = true;
          if (grid.hidden) await gallery(); else grid.hidden = true;
        }
        if (action === 'pick') {
          const item = await images.getImageRecord(id);
          if (!item?.blob) throw new Error('图片已不存在');
          select(item);
        }
        if (action === 'file') {
          const blob = file.files[0];
          if (!blob) return;
          if (!/^image\/(png|jpeg|webp)$/.test(blob.type) || blob.size > 12 * 1024 * 1024) throw new Error('请选择 12 MB 内的 PNG、JPEG 或 WebP');
          const bitmap = await createImageBitmap(blob);
          const ratio = ai.normalizeRatio(bitmap.width + ':' + bitmap.height);
          bitmap.close();
          select({blob, ratio});
        }
        if (action === 'generate') {
          if (!ai.isSceneEnabled(scene)) throw new Error('请先开启文生图、手机APP 和生图通道');
          const prompt = get('.pc-ai textarea').value.trim();
          if (!prompt) throw new Error('请填写生图描述');
          note.textContent = '正在生成…';
          const result = await ai.generateOnce({prompt, ratio:get('select').value});
          if (box.open) select({...result, generated:true});
          note.textContent = '';
        }
      } catch (err) {
        note.textContent = action === 'file' && err.name !== 'Error' ? '无法读取该图片' : err.message || '操作失败，请重试';
      } finally {
        busy = saving = false;
        text.readOnly = false;
        box.removeAttribute('aria-busy');
        file.value = '';
        refresh();
      }
    }
    box.oncancel = e => { if (saving) e.preventDefault(); };
    box.onclose = () => { release(); box.remove(); };
    box.onkeydown = e => e.stopPropagation();
    box.onclick = e => {
      e.stopPropagation();
      const btn = e.target.closest('[data-do]');
      if (!btn) return;
      if (btn.dataset.do === 'cancel' && !saving) return box.close();
      run(btn.dataset.do, btn.dataset.id);
    };
    text.oninput = refresh;
    file.onchange = () => run('file');
    refresh();
    box.showModal();
    text.focus();
  }
  window.天青_phone_compose = {open};
})();
