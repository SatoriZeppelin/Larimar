/**
 * 生成管线：按 ST 顺序组装 messages → 调 API → 解析 summernight / Gal
 * 对外：window.天青_chat
 */
(function () {
  function logAiReply(raw, data, meta) {
    meta = meta || {};
    var source = meta.source || '主线';
    var lines = Array.isArray(data && data.modules) ? data.modules.length : 0;
    var choices = Array.isArray(data && data.choices) ? data.choices.length : 0;
    var title = '[SummerNight Plus] AI 回复 · ' + source;
    if (data && data.format) title += ' · format=' + data.format;
    if (data && data.modules) title += ' · lines=' + lines + ' · choices=' + choices;
    if (meta.summary) title += ' · ' + meta.summary;
    if (data && data.snapshot) title += ' · snapshot';

    /* 分组折叠：一眼能看清完整原文与解析摘要 */
    if (typeof console.groupCollapsed === 'function') {
      console.groupCollapsed(title);
      console.info('—— AI 原文 ——');
      console.log(String(raw == null ? '' : raw));
      if (data && data.snapshot) {
        console.info('—— snapshots ——');
        console.log(data.snapshot);
      }
      if (data && data.choices && data.choices.length) {
        console.info('—— branches ——');
        console.log(data.choices);
      }
      if (data && Array.isArray(data.modules)) {
        console.info('—— 解析 modules（摘要）——');
        console.log(
          (data.modules || []).map(function (m, i) {
            if (!m) return i + ': (empty)';
            if (m.type === 'line') {
              return (
                i +
                ': [' +
                (m.who || '') +
                (m.expr && m.expr !== '-' ? '|' + m.expr : '') +
                '] ' +
                String(m.text || '').slice(0, 80)
              );
            }
            return i + ': ' + m.type + ' ' + JSON.stringify(m).slice(0, 80);
          }),
        );
      }
      if (meta.detail != null) {
        console.info('—— 解析结果 ——');
        console.log(meta.detail);
      }
      console.groupEnd();
      return;
    }

    console.info(title);
    console.log(String(raw == null ? '' : raw));
  }

  async function generate(userText, opts) {
    opts = opts || {};
    if (!window.天青_api || !window.天青_parse) {
      throw new Error('核心模块未加载');
    }
    if (!window.天青_prompt_builder || !window.天青_prompt_builder.buildChatMessages) {
      throw new Error('提示词组装模块未加载');
    }

    if (window.天青_tokens && window.天青_tokens.ensureReady) {
      try {
        var model =
          window.天青_api && window.天青_api.resolveConfig
            ? window.天青_api.resolveConfig('main').model
            : window.天青_api && window.天青_api.loadConfig
              ? window.天青_api.loadConfig().model
              : '';
        await window.天青_tokens.ensureReady(model);
      } catch (e) {
        console.warn('[SummerNight Plus] tokenizer 预加载失败，历史裁剪将使用粗估', e);
      }
    }

    var helper = window.天青_tavernHelper;
    var stopped;
    var notifyStopped = () => stopped ??= Promise.resolve().then(() => emit('GENERATION_STOPPED'));
    var emit = (name, ...args) => helper?.TavernHelper.eventEmit(helper.tavern_events[name], ...args);
    try {
      var userLine = userText || '（继续）';
      if (window.天青_regex?.applyUserInput) userLine = window.天青_regex.applyUserInput(userLine);
      var hist = window.天青_save.load().messages;
      var messages = window.天青_prompt_builder.buildChatMessages({
        userText: userText ? userLine : '（请根据当前状态继续演出下一轮）',
        history: hist,
      });

      var nextId = hist.length;
      await emit('MESSAGE_SENT', nextId);
      await emit('GENERATION_STARTED', 'normal');
      var prompt = { chat: messages, dryRun: false };
      await emit('CHAT_COMPLETION_PROMPT_READY', prompt);

      /* 成功后再写入会话，避免失败污染历史 */
      var raw = await window.天青_api.chat({
        messages: prompt.chat,
        signal: opts.signal,
        notifyStopped: notifyStopped,
        route: 'main',
        onDelta: typeof opts.onDelta === 'function' ? opts.onDelta : undefined,
      });
      var parsed = parseCandidateRaw(raw);
      raw = parsed.content;
      var tavernRaw = parsed.tavernRaw;
      var data = parsed.data;

      window.天青_save.push('user', userLine);
      window.天青_save.push('assistant', raw, { tavernRaw });

      logAiReply(raw, data, { source: '主线' });

      if (data && data.variablesRaw && window.天青_variable_commands) {
        window.天青_variable_commands.applyRaw(data.variablesRaw);
      }
      window.天青_save.setLastRaw(raw, window.天青_phone_line?.readGameParts());
      if (window.天青_phone_twitter && typeof window.天青_phone_twitter.decayTrendsForMainLine === 'function') {
        window.天青_phone_twitter.decayTrendsForMainLine();
      }

      if (window.天青_hooks && window.天青_hooks.dispatchFromRaw) {
        window.天青_hooks.dispatchFromRaw(raw).catch(function (e) {
          console.warn('[SummerNight Plus] 钩子执行失败', e);
        });
      }

      await emit('MESSAGE_RECEIVED', nextId + 1);
      await emit('GENERATION_ENDED', nextId + 1);
      return { raw: raw, data: data };
    } catch (error) {
      await notifyStopped();
      throw error;
    }
  }

  function copySnapshot(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function currentStatSnapshot() {
    return window.天青_settings_variable?.getSnapshot?.() ?? null;
  }

  function currentTavernSnapshot() {
    return copySnapshot(window.天青_save.getTavernVars());
  }

  function applyCandidateSnapshots(swipe) {
    if (!swipe || typeof swipe !== 'object') throw new TypeError('缺少候选快照');
    if (swipe.statSnapshot != null) window.天青_settings_variable.restoreSnapshot(swipe.statSnapshot);
    if (swipe.tavernVarsSnapshot != null) window.天青_save.setTavernVars(copySnapshot(swipe.tavernVarsSnapshot));
  }

  function withRoundBaseline(prepared, work) {
    var previous = { statSnapshot: currentStatSnapshot(), tavernVarsSnapshot: currentTavernSnapshot() };
    try {
      applyCandidateSnapshots({ statSnapshot: prepared.baseStatSnapshot, tavernVarsSnapshot: prepared.baseTavernVarsSnapshot });
      return work();
    } finally {
      applyCandidateSnapshots(previous);
    }
  }

  function emitRoundEvent(name, ...args) {
    var helper = window.天青_tavernHelper;
    return helper?.TavernHelper.eventEmit(helper.tavern_events[name], ...args);
  }

  async function prepareRound(userText, opts = {}) {
    var saved = window.天青_save.load();
    var history = saved.messages;
    var cleanUserText = userText || '（继续）';
    var promptText = userText ? cleanUserText : '（请根据当前状态继续演出下一轮）';
    var baseStatSnapshot = currentStatSnapshot();
    var baseTavernVarsSnapshot = currentTavernSnapshot();
    if (opts.reuseExistingRound) {
      var userIndex = history.findLastIndex(msg => msg.role === 'user');
      if (userIndex < 0) throw new Error('没有可重新生成的玩家输入');
      cleanUserText = history[userIndex].content;
      promptText = cleanUserText;
      var assistant = history[userIndex + 1];
      if (assistant?.role === 'assistant') {
        if (assistant.baseStatSnapshot != null) baseStatSnapshot = copySnapshot(assistant.baseStatSnapshot);
        if (assistant.baseTavernVarsSnapshot != null) baseTavernVarsSnapshot = copySnapshot(assistant.baseTavernVarsSnapshot);
      }
      history = history.slice(0, userIndex);
    } else if (window.天青_regex?.applyUserInput) {
      cleanUserText = window.天青_regex.applyUserInput(cleanUserText);
      if (userText) promptText = cleanUserText;
    }
    var prepared = { cleanUserText, baseStatSnapshot, baseTavernVarsSnapshot };
    var build = () => window.天青_prompt_builder.buildChatMessages({ userText: promptText, history: copySnapshot(history) });
    var messages = opts.reuseExistingRound ? withRoundBaseline(prepared, build) : build();
    await emitRoundEvent('MESSAGE_SENT', history.length);
    await emitRoundEvent('GENERATION_STARTED', 'normal');
    var prompt = { chat: copySnapshot(messages), dryRun: false };
    await emitRoundEvent('CHAT_COMPLETION_PROMPT_READY', prompt);
    if (!Array.isArray(prompt.chat)) throw new TypeError('生成提示词必须是消息数组');
    return { ...prepared, messages: copySnapshot(prompt.chat) };
  }

  function parseCandidateRaw(raw) {
    var api = window.天青_api;
    var tavernRaw = window.天青_regex?.applyAiOutput ? window.天青_regex.applyAiOutput(raw) : raw;
    var content = api.hasXmlPair(tavernRaw, 'summernight') && !/<(?:choices|sumUp)\b/i.test(tavernRaw)
      ? tavernRaw : window.天青_parse.normalizeToSummerNight(tavernRaw);
    var data = window.天青_parse.parseGal(content);
    data.tavernRaw = tavernRaw;
    if (!(data.modules || []).some(m => m && (m.type === 'line' || m.type === 'cg'))) {
      throw api.makeFormatError ? api.makeFormatError('主线', '<summernight_maintext> 可演出内容', content) : new Error('主线：无可演出内容');
    }
    return { content, tavernRaw, data };
  }

  async function generateCandidate(prepared, opts = {}) {
    if (!prepared || !Array.isArray(prepared.messages)) throw new TypeError('候选缺少已准备的提示词');
    var raw = await window.天青_api.chat({
      messages: copySnapshot(prepared.messages),
      route: 'main',
      signal: opts.signal,
      onDelta: opts.onDelta,
      notifyStopped: opts.notifyStopped,
    });
    opts.signal?.throwIfAborted();
    return withRoundBaseline(prepared, function () {
      var parsed = parseCandidateRaw(raw);
      if (parsed.data.variablesRaw && window.天青_variable_commands) window.天青_variable_commands.applyRaw(parsed.data.variablesRaw);
      return {
        content: parsed.content,
        tavernRaw: parsed.tavernRaw,
        raw: parsed.content,
        gameTime: window.天青_phone_line?.readGameParts() ?? '',
        at: Date.now(),
        statSnapshot: currentStatSnapshot(),
        tavernVarsSnapshot: currentTavernSnapshot(),
      };
    });
  }

  async function publishCandidate(swipe, messageId) {
    var data = window.天青_parse.parseGal(swipe.content);
    logAiReply(swipe.content, data, { source: '主线' });
    if (window.天青_phone_twitter?.decayTrendsForMainLine) window.天青_phone_twitter.decayTrendsForMainLine();
    if (window.天青_hooks?.dispatchFromRaw) await window.天青_hooks.dispatchFromRaw(swipe.content);
    await emitRoundEvent('MESSAGE_RECEIVED', messageId);
    await emitRoundEvent('GENERATION_ENDED', messageId);
  }

  function continueWith(choiceText) {
    return generate(choiceText);
  }

  window.天青_chat = {
    generate: generate,
    continueWith: continueWith,
    logAiReply: logAiReply,
    prepareRound: prepareRound,
    generateCandidate: generateCandidate,
    applyCandidateSnapshots: applyCandidateSnapshots,
    publishCandidate: publishCandidate,
  };
})();
