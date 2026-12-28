/**
 * 系统设置 · 图片：三级来源分组（默认 / 生成）+ 类型切换 + 缩略图网格 + 大图预览 + 生成图多选管理
 * 数据源：默认（天青_backgrounds / 天青_cg / 天青_expressions / 天青_stickers）与生成（天青_image_store）
 * 对外：window.天青_settings_image
 */
(function () {
  var DEFAULT_META = {
    bg: { map: '天青_backgrounds', fit: 'cover' },
    cg: { map: '天青_cg', fit: 'cover' },
    sprite: { map: '天青_expressions', fit: 'contain' },
    sticker: { map: '天青_stickers', fit: 'contain' },
  };

  var GENERATED_META = {
    'gen-all': { scene: 'all', fit: 'cover', label: '全部' },
    'gen-cg': { scene: 'cg', fit: 'cover', label: 'CG' },
    'gen-line': { scene: 'line', fit: 'cover', label: 'LINE' },
    'gen-twitter': { scene: 'twitter', fit: 'cover', label: 'Twitter' },
    'gen-twitch': { scene: 'twitch', fit: 'cover', label: '直播' },
  };

  var SCENE_LABELS = {
    cg: 'CG',
    line: 'LINE',
    twitter: 'Twitter',
    twitch: '直播',
  };

  var LONG_PRESS_MS = 420;
  var DRAG_START_PX = 8;
  var TOUCH_CANCEL_PX = 10;

  var currentGroup = 'default';
  var currentDefaultType = 'bg';
  var currentGeneratedType = 'gen-all';
  var renderSeq = 0;
  var bound = false;

  var selectionMode = false;
  var selectedIds = new Set();
  var currentGeneratedIds = [];
  var suppressNextClick = false;

  var gesture = {
    active: false,
    pointerId: null,
    pointerType: 'mouse',
    startClientX: 0,
    startClientY: 0,
    startContentX: 0,
    startContentY: 0,
    lastClientX: 0,
    lastClientY: 0,
    startCardId: '',
    longPressTimer: null,
    longPressed: false,
    marqueeActive: false,
    wasSelectingBefore: false,
    baseSelectedIds: null,
    touchPaintTarget: true,
    scrollRaf: 0,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function toast(msg) {
    if (window.天青_settings && window.天青_settings.toast) {
      window.天青_settings.toast(msg);
    }
  }

  function confirmAsk(message, onYes) {
    if (window.天青_settings && window.天青_settings.confirm) {
      window.天青_settings.confirm(message, onYes);
      return;
    }
    if (window.confirm(message)) onYes();
  }

  function isGeneratedView() {
    return currentGroup === 'generated';
  }

  function entriesOfDefault(type) {
    var meta = DEFAULT_META[type];
    if (!meta) return [];
    var map = window[meta.map];
    if (!map || typeof map !== 'object') return [];
    return Object.keys(map)
      .filter(function (k) {
        return map[k];
      })
      .map(function (k) {
        return { name: k, url: String(map[k]) };
      });
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatTime(ts) {
    var d = new Date(Number(ts) || 0);
    if (!ts || isNaN(d.getTime())) return '';
    var pad = function (n) {
      return n < 10 ? '0' + n : String(n);
    };
    return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function closePreview() {
    var modal = $('img-preview-modal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    var img = $('img-preview-img');
    if (img) img.removeAttribute('src');
  }

  function openPreview(name, url, fit) {
    var modal = $('img-preview-modal');
    var title = $('img-preview-title');
    var img = $('img-preview-img');
    if (!modal || !img) return;
    if (title) title.textContent = name || '预览';
    img.alt = name || '';
    img.src = url;
    modal.setAttribute('data-fit', fit || 'cover');
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
  }

  function syncSelectionUI() {
    var canSelect = isGeneratedView() && currentGeneratedIds.length > 0;
    if (!canSelect && selectionMode) {
      selectionMode = false;
      selectedIds.clear();
    }

    var body = $('img-pane-body');
    var gallery = $('img-gallery');
    var bar = $('img-select-bar');
    var genTabs = $('img-subtabs-generated');
    var countEl = $('img-select-count');
    var btnAll = $('btn-img-select-all');
    var btnDel = $('btn-img-delete-selected');

    if (body) body.classList.toggle('is-selectable', isGeneratedView());
    if (gallery) gallery.classList.toggle('is-selecting', selectionMode);
    if (bar) bar.hidden = !(isGeneratedView() && selectionMode);
    if (genTabs) genTabs.hidden = !isGeneratedView() || selectionMode;

    var count = selectedIds.size;
    var total = currentGeneratedIds.length;
    var allSelected = total > 0 && count >= total;
    if (countEl) countEl.textContent = '已选 ' + count + ' 项';
    if (btnAll) {
      btnAll.textContent = allSelected ? '取消全选' : '全选';
      btnAll.disabled = total === 0;
    }
    if (btnDel) {
      btnDel.disabled = count === 0;
      btnDel.textContent = count > 0 ? '删除 (' + count + ')' : '删除';
    }

    if (gallery) {
      gallery.querySelectorAll('.img-card[data-img-id]').forEach(function (card) {
        var id = card.getAttribute('data-img-id') || '';
        var checked = selectionMode && selectedIds.has(id);
        card.classList.toggle('is-selected', checked);
        card.setAttribute('aria-selected', checked ? 'true' : 'false');
      });
    }
  }

  function enterSelectionMode(initialId) {
    if (!isGeneratedView() || !currentGeneratedIds.length) return;
    selectionMode = true;
    if (initialId) selectedIds.add(String(initialId));
    syncSelectionUI();
  }

  function exitSelectionMode() {
    if (!selectionMode && selectedIds.size === 0) return;
    selectionMode = false;
    selectedIds.clear();
    syncSelectionUI();
  }

  function toggleCardSelection(id) {
    var sid = String(id || '');
    if (!sid) return;
    if (selectedIds.has(sid)) selectedIds.delete(sid);
    else selectedIds.add(sid);
    syncSelectionUI();
  }

  function toggleSelectAll() {
    if (!isGeneratedView() || !currentGeneratedIds.length) return;
    selectionMode = true;
    if (selectedIds.size >= currentGeneratedIds.length) {
      selectedIds.clear();
    } else {
      currentGeneratedIds.forEach(function (id) {
        selectedIds.add(id);
      });
    }
    syncSelectionUI();
  }

  function deleteSelectedImages() {
    var ids = Array.from(selectedIds);
    if (!ids.length) return;
    var store = window.天青_image_store;
    if (!store) return;

    var msg = ids.length === 1 ? '确定删除选中的 1 张生成图片？' : '确定删除选中的 ' + ids.length + ' 张生成图片？';
    confirmAsk(msg, async function () {
      try {
        if (typeof store.deleteImages === 'function') {
          await store.deleteImages(ids);
        } else if (typeof store.deleteImage === 'function') {
          for (var i = 0; i < ids.length; i++) {
            await store.deleteImage(ids[i]);
          }
        }
        selectedIds.clear();
        selectionMode = false;
        render();
        if (window.天青_settings_t2i && window.天青_settings_t2i.refreshCacheStats) {
          window.天青_settings_t2i.refreshCacheStats();
        }
        toast('已删除 ' + ids.length + ' 张图片');
      } catch (e) {
        toast((e && e.message) || '删除图片失败');
      }
    });
  }

  function hideMarqueeBox() {
    var box = $('img-marquee-box');
    var body = $('img-pane-body');
    if (box) {
      box.hidden = true;
      box.style.left = '0px';
      box.style.top = '0px';
      box.style.width = '0px';
      box.style.height = '0px';
    }
    if (body) body.classList.remove('is-marquee-dragging');
  }

  function clearGestureTimers() {
    if (gesture.longPressTimer) {
      clearTimeout(gesture.longPressTimer);
      gesture.longPressTimer = null;
    }
    if (gesture.scrollRaf) {
      cancelAnimationFrame(gesture.scrollRaf);
      gesture.scrollRaf = 0;
    }
  }

  function resetGesture() {
    clearGestureTimers();
    hideMarqueeBox();
    gesture.active = false;
    gesture.pointerId = null;
    gesture.startCardId = '';
    gesture.longPressed = false;
    gesture.marqueeActive = false;
    gesture.wasSelectingBefore = false;
    gesture.baseSelectedIds = null;
  }

  function toContentPoint(body, clientX, clientY) {
    var rect = body.getBoundingClientRect();
    var maxW = Math.max(body.scrollWidth, body.clientWidth);
    var maxH = Math.max(body.scrollHeight, body.clientHeight);
    var x = clientX - rect.left + body.scrollLeft;
    var y = clientY - rect.top + body.scrollTop;
    return {
      x: Math.max(0, Math.min(maxW, x)),
      y: Math.max(0, Math.min(maxH, y)),
    };
  }

  function updateMarqueeSelection(clientX, clientY) {
    var body = $('img-pane-body');
    var gallery = $('img-gallery');
    var box = $('img-marquee-box');
    if (!body || !gallery || !box) return;

    var cur = toContentPoint(body, clientX, clientY);
    var left = Math.min(gesture.startContentX, cur.x);
    var top = Math.min(gesture.startContentY, cur.y);
    var right = Math.max(gesture.startContentX, cur.x);
    var bottom = Math.max(gesture.startContentY, cur.y);

    box.hidden = false;
    box.style.left = left + 'px';
    box.style.top = top + 'px';
    box.style.width = Math.max(0, right - left) + 'px';
    box.style.height = Math.max(0, bottom - top) + 'px';

    var bodyRect = body.getBoundingClientRect();
    var next = new Set(gesture.baseSelectedIds ? Array.from(gesture.baseSelectedIds) : []);
    var hitCount = 0;

    gallery.querySelectorAll('.img-card[data-img-id]').forEach(function (card) {
      var id = card.getAttribute('data-img-id') || '';
      if (!id) return;
      var r = card.getBoundingClientRect();
      var cLeft = r.left - bodyRect.left + body.scrollLeft;
      var cTop = r.top - bodyRect.top + body.scrollTop;
      var cRight = r.right - bodyRect.left + body.scrollLeft;
      var cBottom = r.bottom - bodyRect.top + body.scrollTop;
      if (cRight >= left && cLeft <= right && cBottom >= top && cTop <= bottom) {
        next.add(id);
        hitCount += 1;
      }
    });

    selectedIds = next;
    if (hitCount > 0 || gesture.wasSelectingBefore || gesture.longPressed) {
      selectionMode = true;
    }
    syncSelectionUI();
  }

  function stepAutoScroll() {
    gesture.scrollRaf = 0;
    if (!gesture.active || !gesture.marqueeActive) return;
    var body = $('img-pane-body');
    if (!body) return;
    var rect = body.getBoundingClientRect();
    var edge = 36;
    var dy = 0;
    if (gesture.lastClientY < rect.top + edge) {
      dy = -Math.ceil(((rect.top + edge - gesture.lastClientY) / edge) * 14);
    } else if (gesture.lastClientY > rect.bottom - edge) {
      dy = Math.ceil(((gesture.lastClientY - (rect.bottom - edge)) / edge) * 14);
    }
    if (dy !== 0) {
      var prevTop = body.scrollTop;
      body.scrollTop += dy;
      if (body.scrollTop !== prevTop) {
        updateMarqueeSelection(gesture.lastClientX, gesture.lastClientY);
        gesture.scrollRaf = requestAnimationFrame(stepAutoScroll);
      }
    }
  }

  function scheduleAutoScroll() {
    if (!gesture.scrollRaf) {
      gesture.scrollRaf = requestAnimationFrame(stepAutoScroll);
    }
  }

  function onPanePointerDown(e) {
    if (!isGeneratedView() || !currentGeneratedIds.length) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    var body = $('img-pane-body');
    if (!body) return;
    if (e.target && e.target.closest && e.target.closest('.img-gallery-empty')) return;

    var card = e.target && e.target.closest ? e.target.closest('.img-card[data-img-id]') : null;
    var cardId = card ? card.getAttribute('data-img-id') || '' : '';

    resetGesture();

    var pt = toContentPoint(body, e.clientX, e.clientY);
    gesture.active = true;
    gesture.pointerId = e.pointerId;
    gesture.pointerType = e.pointerType || 'mouse';
    gesture.startClientX = e.clientX;
    gesture.startClientY = e.clientY;
    gesture.lastClientX = e.clientX;
    gesture.lastClientY = e.clientY;
    gesture.startContentX = pt.x;
    gesture.startContentY = pt.y;
    gesture.startCardId = cardId;
    gesture.wasSelectingBefore = selectionMode;
    gesture.baseSelectedIds = new Set(selectedIds);
    gesture.touchPaintTarget = cardId ? !selectedIds.has(cardId) : true;

    if (cardId) {
      gesture.longPressTimer = setTimeout(function () {
        if (!gesture.active || gesture.marqueeActive) return;
        gesture.longPressed = true;
        suppressNextClick = true;
        if (!selectionMode) {
          enterSelectionMode(cardId);
        } else {
          toggleCardSelection(cardId);
        }
        gesture.baseSelectedIds = new Set(selectedIds);
        gesture.touchPaintTarget = selectedIds.has(cardId);
      }, LONG_PRESS_MS);
    }
  }

  function onGlobalPointerMove(e) {
    if (!gesture.active || e.pointerId !== gesture.pointerId) return;

    var dx = e.clientX - gesture.startClientX;
    var dy = e.clientY - gesture.startClientY;
    var dist = Math.hypot(dx, dy);
    gesture.lastClientX = e.clientX;
    gesture.lastClientY = e.clientY;

    if (gesture.pointerType === 'touch') {
      if (!gesture.longPressed) {
        if (dist > TOUCH_CANCEL_PX) {
          resetGesture();
        }
        return;
      }
      var el = document.elementFromPoint(e.clientX, e.clientY);
      var hoverCard = el && el.closest ? el.closest('.img-card[data-img-id]') : null;
      if (hoverCard) {
        var hid = hoverCard.getAttribute('data-img-id') || '';
        if (hid) {
          if (gesture.touchPaintTarget) selectedIds.add(hid);
          else selectedIds.delete(hid);
          syncSelectionUI();
        }
      }
      return;
    }

    if (!gesture.marqueeActive) {
      if (dist < DRAG_START_PX) return;
      if (gesture.longPressTimer) {
        clearTimeout(gesture.longPressTimer);
        gesture.longPressTimer = null;
      }
      gesture.marqueeActive = true;
      suppressNextClick = true;
      var body = $('img-pane-body');
      if (body) body.classList.add('is-marquee-dragging');
      if (window.getSelection) {
        try {
          window.getSelection().removeAllRanges();
        } catch (err) {}
      }
    }

    updateMarqueeSelection(e.clientX, e.clientY);
    scheduleAutoScroll();
  }

  function onGlobalPointerEnd(e) {
    if (!gesture.active || e.pointerId !== gesture.pointerId) return;
    var didMarquee = gesture.marqueeActive;
    var didLongPress = gesture.longPressed;
    var hadSelectBefore = gesture.wasSelectingBefore;
    resetGesture();

    if (didMarquee && !hadSelectBefore && !didLongPress && selectedIds.size === 0) {
      selectionMode = false;
      syncSelectionUI();
    }

    if (didMarquee || didLongPress) {
      setTimeout(function () {
        suppressNextClick = false;
      }, 0);
    }
  }

  function renderCards(gallery, empty, list, fit, resolveGroupTag, selectable) {
    gallery.setAttribute('data-fit', fit || 'cover');
    gallery.innerHTML = '';

    if (!list.length) {
      if (empty) empty.hidden = false;
      syncSelectionUI();
      return;
    }
    if (empty) empty.hidden = true;

    var frag = document.createDocumentFragment();
    list.forEach(function (item) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'img-card';
      card.setAttribute('role', 'listitem');
      card.title = item.name;
      if (selectable && item.id) {
        card.setAttribute('data-img-id', String(item.id));
        card.setAttribute('aria-selected', selectedIds.has(String(item.id)) ? 'true' : 'false');
      }
      var groupName = resolveGroupTag ? resolveGroupTag(item) : '';
      var groupTag = groupName ? '<span class="img-card-group">' + escapeHtml(groupName) + '</span>' : '';
      var checkTag = selectable ? '<span class="img-card-check" aria-hidden="true"></span>' : '';
      card.innerHTML =
        groupTag +
        checkTag +
        '<span class="img-card-media">' +
        '<img alt="" draggable="false" loading="lazy" decoding="async" src="' +
        escapeHtml(item.url) +
        '" />' +
        '</span>' +
        '<span class="img-card-label">' +
        escapeHtml(item.name) +
        '</span>';
      card.addEventListener('click', function (ev) {
        if (suppressNextClick) {
          ev.preventDefault();
          ev.stopPropagation();
          suppressNextClick = false;
          return;
        }
        if (selectable && selectionMode && item.id) {
          toggleCardSelection(item.id);
          return;
        }
        if (selectable && item.id) return window.天青_viewer.open(item.id, item.url);
        openPreview(item.name, item.url, fit);
      });
      frag.appendChild(card);
    });
    gallery.appendChild(frag);
    syncSelectionUI();
  }

  async function renderGenerated(seq, gallery, empty) {
    var meta = GENERATED_META[currentGeneratedType] || GENERATED_META['gen-all'];
    var store = window.天青_image_store;
    if (!store || !store.listImages) {
      if (seq !== renderSeq) return;
      currentGeneratedIds = [];
      selectedIds.clear();
      renderCards(gallery, empty, [], meta.fit, null, true);
      return;
    }
    try {
      var rows = await store.listImages({ savedOnly: true, scene: meta.scene });
      if (seq !== renderSeq) return;
      var list = rows.map(function (r) {
        var sceneLabel = SCENE_LABELS[r.scene] || r.scene || 'CG';
        var timeStr = formatTime(r.createdAt);
        var displayName = (r.title && r.title.trim()) || (timeStr ? sceneLabel + ' · ' + timeStr : sceneLabel);
        return {
          id: String(r.id),
          name: displayName,
          url: r.url,
          scene: r.scene,
          sceneLabel: sceneLabel,
        };
      });
      currentGeneratedIds = list.map(function (item) {
        return item.id;
      });
      var validSet = new Set(currentGeneratedIds);
      Array.from(selectedIds).forEach(function (id) {
        if (!validSet.has(id)) selectedIds.delete(id);
      });
      renderCards(
        gallery,
        empty,
        list,
        meta.fit,
        function (item) {
          return currentGeneratedType === 'gen-all' ? item.sceneLabel : '';
        },
        true
      );
    } catch (e) {
      if (seq !== renderSeq) return;
      currentGeneratedIds = [];
      selectedIds.clear();
      renderCards(gallery, empty, [], meta.fit, null, true);
    }
  }

  function render() {
    var gallery = $('img-gallery');
    var empty = $('img-gallery-empty');
    if (!gallery) return;

    resetGesture();
    var seq = ++renderSeq;
    if (currentGroup === 'generated') {
      renderGenerated(seq, gallery, empty);
      return;
    }

    currentGeneratedIds = [];
    if (selectionMode || selectedIds.size > 0) {
      selectionMode = false;
      selectedIds.clear();
    }

    var meta = DEFAULT_META[currentDefaultType] || DEFAULT_META.bg;
    var list = entriesOfDefault(currentDefaultType);
    renderCards(
      gallery,
      empty,
      list,
      meta.fit,
      function (item) {
        if (
          currentDefaultType === 'sticker' &&
          window.天青_sticker_groups &&
          window.天青_sticker_groups.getGroupName
        ) {
          return window.天青_sticker_groups.getGroupName(item.name) || '';
        }
        return '';
      },
      false
    );
  }

  function syncTabsUI() {
    document.querySelectorAll('.img-group-btn').forEach(function (btn) {
      var on = btn.getAttribute('data-img-group') === currentGroup;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    var defTabs = $('img-subtabs-default');
    var genTabs = $('img-subtabs-generated');
    if (defTabs) defTabs.hidden = currentGroup !== 'default';
    if (genTabs) genTabs.hidden = currentGroup !== 'generated' || selectionMode;
    var activeType = currentGroup === 'generated' ? currentGeneratedType : currentDefaultType;
    document.querySelectorAll('.img-type-btn').forEach(function (btn) {
      var on = btn.getAttribute('data-img-type') === activeType;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function setGroup(group) {
    var next = group === 'generated' ? 'generated' : 'default';
    if (next !== currentGroup) {
      exitSelectionMode();
    }
    currentGroup = next;
    syncTabsUI();
    render();
  }

  function setType(type) {
    var prevGroup = currentGroup;
    var prevType = currentGroup === 'generated' ? currentGeneratedType : currentDefaultType;
    if (GENERATED_META[type]) {
      currentGroup = 'generated';
      currentGeneratedType = type;
    } else if (DEFAULT_META[type]) {
      currentGroup = 'default';
      currentDefaultType = type;
    } else {
      currentGroup = 'default';
      currentDefaultType = 'bg';
    }
    var nextType = currentGroup === 'generated' ? currentGeneratedType : currentDefaultType;
    if (prevGroup !== currentGroup || prevType !== nextType) {
      exitSelectionMode();
    }
    syncTabsUI();
    render();
  }

  function bind() {
    if (bound) return;
    bound = true;

    document.querySelectorAll('.img-group-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setGroup(btn.getAttribute('data-img-group'));
      });
    });

    var twitterTab = document.querySelector('[data-img-type="gen-twitter"]');
    if (twitterTab && !document.querySelector('[data-img-type="gen-twitch"]')) {
      var twitchTab = twitterTab.cloneNode(false);
      twitchTab.dataset.imgType = 'gen-twitch';
      twitchTab.textContent = GENERATED_META['gen-twitch'].label;
      twitterTab.after(twitchTab);
    }

    document.querySelectorAll('.img-type-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setType(btn.getAttribute('data-img-type'));
      });
    });

    var btnAll = $('btn-img-select-all');
    if (btnAll) btnAll.addEventListener('click', toggleSelectAll);

    var btnDel = $('btn-img-delete-selected');
    if (btnDel) btnDel.addEventListener('click', deleteSelectedImages);

    var btnCancel = $('btn-img-select-cancel');
    if (btnCancel) btnCancel.addEventListener('click', exitSelectionMode);

    var body = $('img-pane-body');
    if (body) {
      body.addEventListener('pointerdown', onPanePointerDown);
      body.addEventListener('dragstart', function (e) {
        if (isGeneratedView()) e.preventDefault();
      });
      body.addEventListener('contextmenu', function (e) {
        if (isGeneratedView() && (gesture.longPressed || selectionMode)) {
          e.preventDefault();
        }
      });
    }

    window.addEventListener('pointermove', onGlobalPointerMove);
    window.addEventListener('pointerup', onGlobalPointerEnd);
    window.addEventListener('pointercancel', onGlobalPointerEnd);

    var closeBtn = $('btn-img-preview-close');
    if (closeBtn) closeBtn.addEventListener('click', closePreview);

    var modal = $('img-preview-modal');
    if (modal) {
      modal.querySelectorAll('[data-img-preview-close]').forEach(function (el) {
        el.addEventListener('click', closePreview);
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var box = $('img-preview-modal');
      if (box && box.classList.contains('open')) {
        closePreview();
        return;
      }
      if (selectionMode && isGeneratedView()) {
        exitSelectionMode();
      }
    });

    syncTabsUI();
    render();
  }

  window.天青_settings_image = {
    bind: bind,
    render: render,
    renderGallery: render,
    setGroup: setGroup,
    setType: setType,
    openPreview: openPreview,
    closePreview: closePreview,
    exitSelectionMode: exitSelectionMode,
  };
})();
