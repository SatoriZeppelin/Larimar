/** 制作人通行证配置。 */
window.天青_communityConfig = {
  enabled: true,
  autoShowOnce: true, // 桌面首次进入标题页自动展示
  badgeText: 'PRODUCER PASS',
  serialNo: 'NO. 0721 · LARIMAR STUDIO',
  groupName: 'kikukiku的食人国度',
  groupNumber: '1064982953',
  joinUrl: "", // 留空则复制群号
  qrImageUrl: window.天青_system.communityQr,
  perks: [
    '获取作者更多原创角色卡',
    '日常吹水闲聊与使用答疑',
    '定期掉落作者精选跑图',
  ],
  mascots: [ // sticker 对应 resource/stickers.js 中的名称
    { sticker: '星星眼满怀期待', line: '制作人！给你留了个座位～' },
    { sticker: '俏皮眨眼放电', line: '眨个眼，就当你答应啦！' },
    { sticker: '元气敬礼收到', line: '收到！群里见，制作人！' },
    { sticker: '拿筷子等开饭', line: '筷子备好啦，等你来投喂～' },
  ],
};

(function (config) {
  'use strict';
  if (!config.enabled) return;
  const seenKey = 'tq_plus_community_pass_seen_v1';
  const entry = document.getElementById('btn-title-community');
  const title = document.getElementById('title-screen');
  const loader = document.getElementById('boot-loader');
  const narrow = window.matchMedia('(max-width: 640px)');
  const menu = entry.parentNode;
  const nextEntry = entry.nextSibling;
  const desktopLabel = entry.textContent;
  function layoutEntry() {
    if (narrow.matches) {
      title.append(entry);
      entry.textContent = '制作人通行证';
    } else {
      menu.insertBefore(entry, nextEntry);
      entry.textContent = desktopLabel;
    }
  }
  narrow.addEventListener('change', layoutEntry);
  layoutEntry();
  const { groupNumber, joinUrl, qrImageUrl, mascots } = config;
  if (typeof groupNumber !== 'string' || !/^\d+$/.test(groupNumber)) {
    throw new TypeError('通行证 groupNumber 必须是纯数字字符串');
  }
  if (joinUrl && !['https:', 'http:'].includes(new URL(joinUrl).protocol)) {
    throw new TypeError('通行证 joinUrl 仅支持 HTTP(S) 邀请链接');
  }
  if (!mascots.length || config.perks.length !== 3) throw new Error('请配置至少一个动作和三条入群福利');
  for (const { sticker, line } of mascots) {
    if (!window.天青_stickers[sticker] || !line) throw new Error('通行证缺少表情或台词：' + sticker);
  }

  const dialog = document.createElement('dialog');
  dialog.id = 'community-pass';
  dialog.setAttribute('aria-labelledby', 'pass-title');
  const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const perkIcons = [
    'M4 3h16v18H4z M12 6l1.5 3 3.5.5-2.5 2.5.5 3.5-3-1.7-3 1.7.5-3.5L7 9.5l3.5-.5z',
    'M21 11a9 8 0 0 1-12 7.5L4 21l1-5A9 8 0 1 1 21 11z M8 11h.1m3.9 0h.1m3.9 0h.1',
    'M3 4h18v16H3z M3 17l5-5 4 4 4-5 5 6 M16 8h.1',
  ];
  dialog.innerHTML = `
    <div class="pass-ticket">
      <section class="pass-welcome">
        <div class="pass-brand">
          ${icon('M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4z M15 5v2m0 4v2m0 4v2 M9 9v6m-3-3h6')}
          <div><strong></strong><small>// OFFICIAL COMMUNITY</small></div>
        </div>
        <button type="button" class="pass-stage" aria-label="点击天青切换动作">
          <span class="pass-hint">点我换动作 ${icon('M20 10a8 8 0 1 0-1 6m1-12v6h-6')}</span>
          <img alt="" draggable="false">
          <span class="pass-line" aria-live="polite"></span>
        </button>
        <ul>${perkIcons.map(path => `<li>${icon(path)}<span></span></li>`).join('')}</ul>
      </section>
      <section class="pass-info">
        <div class="pass-serial"></div>
        <button type="button" class="pass-close" aria-label="关闭通行证">×</button>
        <h2 id="pass-title"></h2>
        <p>来和天青一起，把有趣的想法变成故事吧。</p>
        <div class="pass-number">
          <div><small>QQ 群号</small><strong></strong></div>
          <button type="button" class="pass-copy" aria-live="polite">复制群号</button>
        </div>
        <button type="button" class="pass-join">
          ${icon('M21 3 3 10l7 4 4 7z M10 14 21 3')}一键加入交流群
        </button>
        <button type="button" class="pass-toggle" aria-expanded="false" aria-controls="pass-qr">
          ${icon('M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h4m-7 4h3m4 0v-1m0-6v.1')}
          扫码入群<span>（展开二维码）</span>${icon('m6 9 6 6 6-6')}
        </button>
        <div id="pass-qr" aria-hidden="true"><div><figure></figure></div></div>
        <button type="button" class="pass-skip">先进入游戏 →</button>
      </section>
    </div>
    <div class="pass-toast" role="status"></div>`;
  const find = selector => dialog.querySelector(selector);
  find('.pass-brand strong').textContent = config.badgeText;
  find('.pass-serial').textContent = config.serialNo;
  find('#pass-title').textContent = config.groupName;
  find('.pass-number strong').textContent = groupNumber;
  dialog.querySelectorAll('li span').forEach((el, i) => { el.textContent = config.perks[i]; });
  document.body.append(dialog);

  const stage = find('.pass-stage');
  const avatar = find('.pass-stage img');
  let index = 0;
  function showMascot(i) {
    index = i;
    const { sticker, line } = mascots[i];
    const url = window.天青_stickers[sticker];
    const assets = window.天青_assetPreload || window.天青_asset_preload;
    avatar.src = assets?.resolveUrl(url) || url;
    avatar.alt = sticker;
    find('.pass-line').textContent = line;
  }
  stage.onclick = () => showMascot((index + 1) % mascots.length);

  const toast = find('.pass-toast');
  const copy = find('.pass-copy');
  let toastTimer, copyTimer;
  function notify(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 2300);
  }
  function copyWithTextarea() {
    const field = document.createElement('textarea');
    field.value = groupNumber;
    field.readOnly = true;
    field.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    const previous = document.activeElement;
    dialog.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      previous.focus({ preventScroll: true });
    }
  }
  function resetCopy() {
    copy.classList.remove('is-copied');
    copy.textContent = '复制群号';
  }
  async function copyNumber(showHint) {
    let copied;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(groupNumber);
        copied = true;
      } catch (error) {
        if (error.name !== 'NotAllowedError') throw error;
        copied = copyWithTextarea();
      }
    } else {
      copied = copyWithTextarea();
    }
    if (!dialog.open) return;
    clearTimeout(copyTimer);
    if (!copied) {
      resetCopy();
      notify('复制失败，请手动复制上方群号');
      return;
    }
    copy.textContent = '✓ 已复制';
    copy.classList.add('is-copied');
    copyTimer = setTimeout(resetCopy, 2000);
    if (showHint) notify('已复制群号，去 QQ 搜索即可加入~');
  }
  copy.onclick = () => copyNumber(false);
  find('.pass-join').onclick = () => {
    if (joinUrl) window.open(joinUrl, '_blank', 'noopener,noreferrer');
    else copyNumber(true);
  };

  const toggle = find('.pass-toggle');
  const qr = find('#pass-qr');
  const figure = find('figure');
  let refreshQr;
  if (qrImageUrl) {
    const image = new Image();
    image.alt = 'QQ 群二维码';
    image.onerror = () => { figure.textContent = '二维码加载失败，请复制群号加入'; };
    const caption = document.createElement('figcaption');
    caption.textContent = '手机 QQ 扫码即可加入群聊';
    figure.append(image, caption);
    refreshQr = () => {
      const url = window.天青_asset_preload?.resolveUrl(qrImageUrl) || qrImageUrl;
      if (image.getAttribute('src') === url && image.isConnected) return;
      figure.replaceChildren(image, caption);
      image.src = url;
    };
  } else {
    figure.innerHTML = `<svg viewBox="0 0 29 29" aria-label="演示二维码，不能用于入群" role="img">
      <path fill="none" stroke="currentColor" stroke-width="2" d="M3 3h5v5H3zM21 3h5v5h-5zM3 21h5v5H3z"/>
      <path fill="currentColor" d="M5 5h1v1H5zM23 5h1v1h-1zM5 23h1v1H5zM14.5 10Q15 14 19 14.5Q15 15 14.5 19Q14 15 10 14.5Q14 14 14.5 10"/>
      <path fill="currentColor" d="M10 2h2v3h-2zM14 2h2v2h-2zM17 3h2v4h-2zM13 5h3v3h-2V7h-1zM10 7h2v3h-2zM16 9h3v2h-3zM2 10h3v2H2zM6 11h4v2H6zM3 13h2v4H3zM6 14h2v2H6zM9 16h2v2H9zM5 17h3v2H5zM20 10h3v4h-2v-2h-1zM24 11h3v2h-3zM19 15h3v2h-3zM23 14h2v4h-2zM26 16h1v3h-1zM12 18h2v4h-2zM10 20h1v5h-1zM14 22h2v3h-2zM12 25h2v2h-2zM17 18h2v3h-2zM16 26h4v1h-4zM20 19h4v4h-4zM17 22h2v3h-2zM21 24h2v3h-2zM25 20h2v2h-2zM24 23h3v4h-2v-2h-1z"/>
    </svg><figcaption>替换为你的群二维码</figcaption>`;
  }
  function expandQr(expanded) {
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.querySelector('span').textContent = expanded ? '（收起二维码）' : '（展开二维码）';
    qr.setAttribute('aria-hidden', String(!expanded));
  }
  toggle.onclick = () => expandQr(toggle.getAttribute('aria-expanded') !== 'true');
  qr.addEventListener('transitionend', event => {
    if (event.propertyName === 'grid-template-rows' && qr.getAttribute('aria-hidden') === 'false') {
      figure.scrollIntoView({ block: 'nearest' });
    }
  });

  function openPass() {
    if (!loader.hidden || !title.classList.contains('open') || dialog.open) return;
    entry.classList.remove('is-new', 'tq-pass-trigger--unread');
    showMascot(0);
    resetCopy();
    refreshQr?.();
    expandQr(false);
    toast.textContent = '';
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  const dismiss = () => dialog.close();
  find('.pass-close').onclick = dismiss;
  find('.pass-skip').onclick = dismiss;
  dialog.onclick = event => { if (event.target === dialog) dismiss(); };
  dialog.onclose = () => {
    clearTimeout(copyTimer);
    clearTimeout(toastTimer);
    localStorage.setItem(seenKey, '1');
  };
  entry.onclick = openPass;
  entry.hidden = false;
  if (!localStorage.getItem(seenKey)) {
    entry.classList.add('is-new', 'tq-pass-trigger--unread');
    if (config.autoShowOnce && !narrow.matches) {
      // 启动预加载结束后，标题先显示，遮罩还会淡出 420ms。
      const ready = new MutationObserver(() => {
        if (!loader.hidden || !title.classList.contains('open')) return;
        ready.disconnect();
        if (!narrow.matches) openPass();
      });
      ready.observe(loader, { attributeFilter: ['hidden'] });
      ready.observe(title, { attributeFilter: ['class'] });
      title.addEventListener('click', () => ready.disconnect(), { once: true });
    }
  }
})(window.天青_communityConfig);
