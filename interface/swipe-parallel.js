(function () {
  const key = 'tq_plus_parallel_cfg';
  const clone = value => JSON.parse(JSON.stringify(value));
  const save = () => window.天青_save;
  const chat = () => window.天青_chat;
  const stage = () => window.天青_stage;
  const parser = () => window.天青_parse;
  let round = null, preparing = false, epoch = 0, serial = 0, ui, callbacks = {}, open = false;
  let cfg = { count: 1, staggerMs: 150 };
  const running = slot => slot.status === 'queued' || slot.status === 'generating';
  const activeCount = () => round ? round.slots.filter(running).length : 0;
  const selected = () => round?.slots.find(slot => slot.id === round.view);
  const isViewingPending = () => !!selected() && running(selected());
  const report = error => {
    console.error('[候选生成]', error);
    window.天青_settings?.toast?.(String(error.message || error));
  };
  function configure(next) {
    const count = Number(next.count), staggerMs = Number(next.staggerMs);
    if (!Number.isInteger(count) || count < 1 || count > 6 || !Number.isInteger(staggerMs) || staggerMs < 0 || staggerMs > 2000)
      throw new RangeError('并行路数须为1–6，错峰须为0–2000毫秒');
    cfg = { count, staggerMs };
    localStorage.setItem(key, JSON.stringify(cfg));
    refresh();
  }
  function currentMessage(data) {
    return data.messages.findLast(msg => msg.role === 'assistant');
  }
  function slotFromSwipe(swipe, index) {
    return { id: ++serial, slotIndex: index, status: 'done', swipe, rawText: swipe.content, position: swipe.galIdx || 0, unreadReady: false };
  }
  function sync(render = true) {
    const data = save().load(), msg = currentMessage(data);
    round = null;
    if (msg?.content) {
      const legacy = !Array.isArray(msg.swipes) || !msg.swipes.length;
      save().normalizeAssistantSwipes(msg);
      if (legacy) msg.swipes[0].published = true;
      const slots = msg.swipes.map(slotFromSwipe);
      const item = slots[msg.swipeId];
      item.position = data.galIdx || 0;
      msg.parallelRoundId = msg.parallelRoundId || 'saved-' + (++serial);
      round = { id: msg.parallelRoundId, slots, view: item.id, committed: item.id, prepared: null, original: null, messageIndex: data.messages.lastIndexOf(msg), isNew: false };
      save().save(data);
      chat().applyCandidateSnapshots(item.swipe);
      if (render) show(item, false);
    }
    refresh();
  }
  function rememberPosition() {
    const slot = selected();
    if (slot?.status === 'done') {
      slot.position = stage().getIndex();
      slot.swipe.galIdx = slot.position;
    }
  }
  function persist(owner, activate = false) {
    if (round !== owner) return;
    const data = save().load(), msg = data.messages[owner.messageIndex];
    if (!msg || msg.parallelRoundId !== owner.id) return;
    const completed = owner.slots.filter(slot => slot.status === 'done').sort((a,b) => a.slotIndex - b.slotIndex);
    if (!completed.length) return;
    msg.swipes = completed.map(slot => ({ ...slot.swipe, galIdx: slot.position || 0 }));
    const item = selected(), previous = completed.find(slot => slot.id === owner.committed);
    const target = item?.status === 'done' ? item : previous || completed[0];
    msg.swipeId = completed.indexOf(target);
    owner.committed = target.id;
    save().normalizeAssistantSwipes(msg);
    data.lastRaw = msg.content;
    if ((activate && item === target) || !previous) {
      chat().applyCandidateSnapshots(target.swipe);
      data.tavernVars = save().getTavernVars();
      data.galIdx = target.position || 0;
    }
    save().save(data);
    save().autoSave();
    window.天青_title?.refreshContinueBtn?.();
    window.天青_title?.refreshSaves?.();
  }
  function publish(owner, slot) {
    if (slot.swipe.published) return;
    slot.swipe.published = true;
    persist(owner);
    Promise.resolve(chat().publishCandidate(slot.swipe, owner.messageIndex)).catch(report);
  }
  function feed(slot) {
    if (selected() !== slot || !running(slot)) return;
    const partial = parser().parseSummerNightPartial(slot.rawText);
    const modules = partial.modules || [];
    if (modules.length > slot.emitted) {
      stage().appendStreamModules(modules.slice(slot.emitted));
      slot.emitted = modules.length;
    }
    stage().applyStreamMeta({ choices: partial.choices || [], complete: !!partial.complete });
  }
  function show(slot, activate = true) {
    if (!round || !slot) return;
    round.view = slot.id;
    slot.unreadReady = false;
    if (slot.status === 'done') {
      if (activate) {
        persist(round, true);
        publish(round, slot);
      }
      stage().loadGal(parser().parseGal(slot.swipe.content), { onChoice: callbacks.onChoice, startIndex: slot.position || 0, instant: true });
    } else if (running(slot)) {
      slot.emitted = 0;
      stage().beginStreamRound({ onChoice: callbacks.onChoice });
      if (slot.rawText) feed(slot);
    }
    refresh();
  }
  function select(index) {
    if (!round || index < 0 || index >= round.slots.length) return;
    const old = selected(), next = round.slots[index];
    if (old === next) return;
    rememberPosition();
    show(next);
  }
  function removeSlot(owner, slot) {
    const index = owner.slots.indexOf(slot);
    if (index < 0) return;
    const wasSelected = owner.view === slot.id;
    owner.slots.splice(index, 1);
    if (wasSelected && owner.slots.length) {
      const next = owner.slots.filter(item => item.status === 'done').sort((a,b) => Math.abs(owner.slots.indexOf(a)-index)-Math.abs(owner.slots.indexOf(b)-index))[0] || owner.slots[Math.min(index, owner.slots.length - 1)];
      show(next);
    }
    persist(owner);
  }
  function rollbackEmpty(owner) {
    if (round !== owner || owner.slots.some(slot => slot.status === 'done')) return false;
    if (owner.original) {
      save().save(owner.original);
      if (owner.prepared) chat().applyCandidateSnapshots({ statSnapshot: owner.prepared.baseStatSnapshot, tavernVarsSnapshot: owner.prepared.baseTavernVarsSnapshot });
    }
    round = null;
    callbacks.onFallback?.();
    sync(false);
    return true;
  }
  function settle(owner) {
    if (round !== owner) return;
    if (!activeCount()) {
      if (!rollbackEmpty(owner)) persist(owner);
      callbacks.onBusy?.(false);
    }
    refresh();
  }
  async function run(owner, slot, delay) {
    try {
      if (delay) await new Promise(resolve => { slot.timer = setTimeout(resolve, delay); slot.wake = resolve; });
      if (round !== owner || slot.controller.signal.aborted) return;
      slot.status = 'generating';
      refresh();
      const candidate = await chat().generateCandidate(owner.prepared, {
        signal: slot.controller.signal,
        onDelta: full => {
          if (round !== owner || slot.controller.signal.aborted) return;
          slot.rawText = String(full);
          if (selected() === slot) feed(slot);
          if (open) refresh();
        }
      });
      if (round !== owner || slot.controller.signal.aborted) return;
      slot.swipe = candidate;
      slot.status = 'done';
      slot.rawText = candidate.content;
      if (selected() === slot) {
        slot.position = stage().getIndex();
        persist(owner, true);
        stage().finalizeStreamRound(parser().parseGal(candidate.content), { onChoice: callbacks.onChoice });
        publish(owner, slot);
      } else {
        slot.unreadReady = true;
        persist(owner);
      }
    } catch (error) {
      if (round === owner && !slot.controller.signal.aborted) {
        report(error);
        removeSlot(owner, slot);
      }
    } finally {
      if (round === owner) settle(owner);
    }
  }
  function append(count, focus = true) {
    const owner = round;
    const available = Math.min(count, 6 - activeCount());
    if (!owner?.prepared || available < 1) throw new Error('当前并发上限为6路');
    const first = owner.slots.length;
    for (let i = 0; i < available; ++i) {
      const slot = { id: ++serial, slotIndex: Math.max(-1, ...owner.slots.map(item => item.slotIndex)) + 1, status: 'queued', controller: new AbortController(), rawText: '', position: 0, emitted: 0 };
      owner.slots.push(slot);
      run(owner, slot, i * cfg.staggerMs);
    }
    if (focus || !selected()) {
      rememberPosition();
      show(owner.slots[first]);
    } else window.天青_settings?.toast?.('已追加一路后台生成');
    refresh();
  }
  function abortSlot(slot) {
    slot.controller.abort();
    if (slot.timer) clearTimeout(slot.timer);
    slot.wake?.();
  }
  function stop(one = false) {
    if (!round) return;
    const owner = round;
    const stopped = one ? [selected()].filter(slot => slot && running(slot)) : owner.slots.filter(running);
    for (const slot of stopped) abortSlot(slot);
    const wasSelected = stopped.includes(selected());
    owner.slots = owner.slots.filter(slot => !stopped.includes(slot));
    if (wasSelected && owner.slots.length) show(owner.slots.find(slot => slot.status === 'done') || owner.slots[0]);
    persist(owner);
    settle(owner);
  }
  function reset(rollback = true) {
    epoch++;
    preparing = false;
    if (round) {
      rememberPosition();
      const owner = round;
      for (const slot of owner.slots.filter(running)) abortSlot(slot);
      owner.slots = owner.slots.filter(slot => slot.status === 'done');
      if (rollback) {
        if (!owner.slots.length && owner.original) save().save(owner.original);
        else {
          if (!selected()) owner.view = owner.committed || owner.slots[0]?.id;
          persist(owner, !!selected());
        }
      }
    }
    round = null;
    callbacks.onBusy?.(false);
    refresh();
  }
  async function start(userText) {
    if (preparing) throw new Error('正在准备本轮');
    if (isViewingPending() && !round.slots.some(slot => slot.status === 'done')) throw new Error('请等待首个候选完成');
    if (isViewingPending()) throw new Error('请先选择已完成的候选');
    reset(true);
    const ticket = ++epoch;
    preparing = true;
    callbacks.onBusy?.(true);
    try {
      const original = save().load();
      const prepared = await chat().prepareRound(userText, { reuseExistingRound: false });
      if (ticket !== epoch) return;
      const data = save().load(), id = 'round-' + Date.now() + '-' + (++serial);
      data.messages.push({ role: 'user', content: prepared.cleanUserText, at: Date.now() });
      data.messages.push({ role: 'assistant', content: '', tavernRaw: '', gameTime: '', at: Date.now(), parallelRoundId: id, baseStatSnapshot: prepared.baseStatSnapshot, baseTavernVarsSnapshot: prepared.baseTavernVarsSnapshot, swipes: [], swipeId: 0 });
      save().save(data);
      round = { id, slots: [], view: null, original, prepared, messageIndex: data.messages.length - 1, isNew: true };
      append(cfg.count);
    } finally {
      if (ticket === epoch) { preparing = false; if (!activeCount()) callbacks.onBusy?.(false); }
    }
  }
  async function reroll(count = cfg.count) {
    if (preparing) throw new Error('正在准备本轮');
    if (activeCount()) { append(1, false); return; }
    reset(true);
    const data = save().load(), msg = currentMessage(data);
    if (!msg || !data.messages.some(m => m.role === 'user')) throw new Error('开局剧情无法重新生成');
    const legacy = !Array.isArray(msg.swipes) || !msg.swipes.length;
    save().normalizeAssistantSwipes(msg);
    if (legacy) msg.swipes[0].published = true;
    const ticket = ++epoch;
    preparing = true; callbacks.onBusy?.(true);
    try {
      const prepared = await chat().prepareRound('', { reuseExistingRound: true });
      if (ticket !== epoch) return;
      const id = msg.parallelRoundId || 'round-' + Date.now() + '-' + (++serial);
      msg.parallelRoundId = id;
      msg.baseStatSnapshot = prepared.baseStatSnapshot;
      msg.baseTavernVarsSnapshot = prepared.baseTavernVarsSnapshot;
      const slots = msg.swipes.map(slotFromSwipe);
      slots[msg.swipeId].position = data.galIdx || 0;
      round = { id, slots, view: slots[msg.swipeId].id, committed: slots[msg.swipeId].id, prepared, original: null, messageIndex: data.messages.lastIndexOf(msg) };
      save().save(data);
      append(count);
    } finally {
      if (ticket === epoch) { preparing = false; if (!activeCount()) callbacks.onBusy?.(false); }
    }
  }
  function previewText(raw) {
    const cleaned = String(raw || '')
      .replace(/<(think(?:ing)?|UpdateVariable|variable[s]?|summernight_(?:variables|hook|snapshots|branches))\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
      .replace(/```[\s\S]*?(?:```|$)/g, '')
      .replace(/_\.(?:set|add|assign|insert|remove|append)\s*\([\s\S]*?(?:\)\s*;|$)/g, '')
      .replace(/\[(?:背景|立绘|BGM|时间|音乐|音效|CG|场景)\s*[:：][^\]]*(?:\]|$)/gi, '');
    const data = parser()?.parseGal(cleaned);
    const lines = (data?.modules || []).filter(module => module.type === 'line')
      .map(module => String(module.text || '').trim()).filter(Boolean);
    if (!lines.length) {
      for (const match of cleaned.matchAll(/<([^<>|]+)\|([^<>]+)>/g)) {
        if (/^(?:背景|立绘|BGM|时间|音乐|音效|CG|场景)$/i.test(match[1].trim())) continue;
        const parts = match[2].split('|');
        const text = parts.length > 1 ? parts.slice(1).join('|') : parts[0];
        if (text.trim()) lines.push(text.trim());
      }
    }
    const body = lines.length ? lines.join(' ') : cleaned.replace(/<[^>]*>/g, '').replace(/<[^>]*$/g, '').trim();
    const plain = body.replace(/\s+/g, ' ').trim();
    return { count: Array.from(plain.replace(/\s/g, '')).length, summary: Array.from(lines[0] || plain).slice(0, 44).join('') };
  }

  function refresh() {
    callbacks.onBusy?.(preparing || isViewingPending());
    if (!ui) return;
    const slots = round?.slots || [], index = slots.indexOf(selected()), count = activeCount();
    ui.querySelector('[data-sp="count"]').textContent = cfg.count + '×';
    ui.querySelector('[data-sp="count"]').classList.toggle('is-multi', cfg.count > 1);
    ui.querySelector('[data-sp="page"]').textContent = (index < 0 ? 0 : index + 1) + ' / ' + slots.length;
    ui.querySelector('[data-sp="page"]').classList.toggle('is-running', isViewingPending());
    ui.querySelector('[data-sp="prev"]').disabled = index <= 0;
    ui.querySelector('[data-sp="next"]').disabled = index >= slots.length - 1;
    for (const action of ['add','stop','all']) ui.querySelector('[data-sp="' + action + '"]').hidden = !count;
    ui.querySelector('[data-sp="add"]').disabled = count >= 6;
    ui.querySelector('[data-sp="stop"]').disabled = !isViewingPending();
    const ready = slots.filter(s => s.unreadReady).length;
    const status = ui.querySelector('[data-sp="status"]');
    status.textContent = ready ? (ready === 1 ? '✦ 新候选就绪' : '✦ ' + ready + ' 条新候选') : isViewingPending() ? '● 生成中' : count ? '● 后台 ' + count + ' 路生成中' : '';
    status.classList.toggle('is-ready', !!ready);
    status.hidden = !ready && !count;
    const panel = ui.querySelector('.tq-sp-panel');
    panel.hidden = !open;
    if (!open) return;
    const list = panel.querySelector('.tq-sp-list');
    list.replaceChildren();
    for (const [i, slot] of slots.entries()) {
      const row = document.createElement('div');
      row.className = 'tq-sp-row' + (index === i ? ' is-selected' : '');
      const btn = document.createElement('button');
      const { count: chars, summary } = previewText(slot.swipe?.content || slot.rawText);
      btn.textContent = '#' + (i + 1) + ' · ' + (index === i ? '当前' : slot.unreadReady ? '✦ 新' : slot.status === 'done' ? '就绪' : '生成中…') + ' · ' + chars + '字 ' + (summary || '等待正文…');
      btn.onclick = () => {select(i);open=false;refresh()};
      row.append(btn);
      if (slot.status === 'done' && slots.filter(s => s.status === 'done').length > 1) {
        const del = document.createElement('button');del.textContent='×';del.title='删除候选';del.onclick = () => removeSlot(round,slot);row.append(del);
      }
      if (running(slot)) {
        const cancel = document.createElement('button');
        cancel.textContent = '停止';
        cancel.onclick = () => { const owner = round; abortSlot(slot); removeSlot(owner,slot); settle(owner); };
        row.append(cancel);
      }
      list.append(row);
    }
    panel.querySelectorAll('[data-count]').forEach(btn => btn.classList.toggle('is-selected', Number(btn.dataset.count) === cfg.count));
    panel.querySelectorAll('[data-stagger]').forEach(btn => btn.classList.toggle('is-selected', Number(btn.dataset.stagger) === cfg.staggerMs));
    panel.querySelector('[data-sp="panel-add"]').disabled = preparing || count >= 6 || !save().load().messages.some(msg => msg.role === 'user');
    panel.querySelector('[data-sp="panel-all"]').hidden = !count;
  }
  function bind(opts) {
    callbacks = opts || {};
    const stored = localStorage.getItem(key);
    if (stored) configure(JSON.parse(stored));
    ui = document.getElementById('tq-swipe-bar');
    if (!ui) throw new Error('缺少候选控制栏');
    ui.innerHTML = '<div class="tq-sp-pill"><button data-sp="count">1×</button><button data-sp="prev" aria-label="上一候选">‹</button><button data-sp="page">0 / 0</button><button data-sp="next" aria-label="下一候选">›</button><button data-sp="add" hidden>+1</button><button data-sp="stop" hidden>停止</button><button data-sp="all" hidden>全停</button><button data-sp="status" hidden></button></div><div class="tq-sp-panel" hidden><strong>候选分支速览</strong><div class="tq-sp-list"></div><div class="tq-sp-config"><div class="tq-sp-presets"><span>并发路数</span><button data-count="1">1</button><button data-count="2">2</button><button data-count="3">3</button><button data-count="4">4</button><button data-count="5">5</button><button data-count="6">6</button></div><div class="tq-sp-presets"><span>错峰间隔</span><button data-stagger="0">0ms</button><button data-stagger="150">150ms</button><button data-stagger="300">300ms</button><button data-stagger="500">500ms</button></div><div class="tq-sp-presets"><button data-sp="panel-add">+1 追加一路</button><button data-sp="panel-all" hidden>全部停止</button></div></div></div>';
    ui.addEventListener('click', e => {
      e.stopPropagation();
      const count = e.target.closest('[data-count]')?.dataset.count;
      const delay = e.target.closest('[data-stagger]')?.dataset.stagger;
      if (count !== undefined) configure({ ...cfg, count: Number(count) });
      if (delay !== undefined) configure({ ...cfg, staggerMs: Number(delay) });
      const action = e.target.closest('[data-sp]')?.dataset.sp;
      if (action === 'count') configure({ ...cfg, count: cfg.count >= 4 ? 1 : cfg.count + 1 });
      if (action === 'prev') select(round.slots.indexOf(selected()) - 1);
      if (action === 'next') select(round.slots.indexOf(selected()) + 1);
      if (action === 'page') {open = !open;refresh()}
      if (action === 'add' || action === 'panel-add') reroll(1).catch(report);
      if (action === 'stop') stop(true);
      if (action === 'all' || action === 'panel-all') stop();
      if (action === 'status') {const i = round?.slots.findIndex(s => s.unreadReady);if (i >= 0) select(i);else {open=true;refresh()}}
    });
    for (const event of ['pointerdown','mousedown','touchstart']) ui.addEventListener(event, e => e.stopPropagation());
    document.addEventListener('pointerdown', e => { if (open && !ui.contains(e.target)) { open=false; refresh(); } }, true);
    document.addEventListener('keydown', e => {
      if (e.target.closest?.('input,textarea,select,[contenteditable="true"]') || !round) return;
      const step = e.altKey && e.key === 'ArrowLeft' || e.key === '[' ? -1 : e.altKey && e.key === 'ArrowRight' || e.key === ']' ? 1 : 0;
      if (step) {e.preventDefault();select(round.slots.indexOf(selected()) + step)}
    });
    sync(false);
  }
  window.天青_swipe = { bind, start, reroll, reset, syncFromSave: sync, stop, select, configure, isViewingPending, getState: () => ({ count: cfg.count, running: activeCount(), selected: round?.slots.indexOf(selected()) ?? -1, total: round?.slots.length || 0 }) };
})();
