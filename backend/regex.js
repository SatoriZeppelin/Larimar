/**
 * SillyTavern 风格正则脚本执行
 * 对外：window.天青_regex
 */
(function () {
  /** 与 ST regex_placement 对齐 */
  var PLACEMENT = {
    USER_INPUT: 1,
    AI_OUTPUT: 2,
    SLASH_COMMAND: 3,
    WORLD_INFO: 5,
    REASONING: 6,
  };

  var PLACEMENT_LABELS = {
    1: '用户输入',
    2: 'AI回复',
    3: '斜杠命令',
    5: '世界书',
    6: '推理',
  };

  function regexFromString(input) {
    var raw = String(input || '').trim();
    if (!raw) return null;
    try {
      if (raw[0] === '/') {
        var last = raw.lastIndexOf('/');
        if (last > 0) {
          var body = raw.slice(1, last);
          var flags = raw.slice(last + 1);
          return new RegExp(body, flags);
        }
      }
      return new RegExp(raw);
    } catch (e) {
      console.warn('[天青 正则] 无效表达式', raw, e);
      return null;
    }
  }

  function filterTrim(match, trimStrings) {
    var out = String(match == null ? '' : match);
    (trimStrings || []).forEach(function (t) {
      if (t) out = out.split(String(t)).join('');
    });
    return out;
  }

  function runScript(script, rawString) {
    if (!script || script.disabled || !script.findRegex || typeof rawString !== 'string') {
      return rawString;
    }
    var pattern = script.findRegex;
    if (script.substituteRegex && window.天青_tavernMacros) {
      pattern = window.天青_tavernMacros.substitute(pattern, { escapeRegex: Number(script.substituteRegex) === 2 });
    }
    var findRegex = regexFromString(pattern);
    if (!findRegex) return rawString;

    return rawString.replace(findRegex, function (match) {
      var args = Array.prototype.slice.call(arguments);
      var groups = args[args.length - 1];
      var named = groups && typeof groups === 'object';
      var captureCount = args.length - (named ? 4 : 3);
      var offset = args[args.length - (named ? 3 : 2)];
      var replaceString = String(script.replaceString == null ? '' : script.replaceString);
      return replaceString.replace(/\{\{match\}\}|\$(\$|&|`|'|\d{1,2}|<[^>]+>)/gi, function (token, ref) {
        if (ref === '$') return '$';
        if (ref === '`') return rawString.slice(0, offset);
        if (ref === "'") return rawString.slice(offset + match.length);
        if (token.toLowerCase() === '{{match}}' || ref === '&' || ref === '0') return filterTrim(match, script.trimStrings);
        if (ref[0] === '<') return named ? filterTrim(groups[ref.slice(1, -1)], script.trimStrings) : token;
        var index = Number(ref);
        if (index <= captureCount) return filterTrim(args[index], script.trimStrings);
        if (ref.length === 2 && Number(ref[0]) > 0 && Number(ref[0]) <= captureCount) {
          return filterTrim(args[Number(ref[0])], script.trimStrings) + ref[1];
        }
        return token;
      });
    });
  }

  /**
   * @param {string} raw
   * @param {number} placement
   * @param {object[]} [scripts]
   */
  function apply(raw, placement, scripts) {
    return runScripts(raw, scripts, { placement: placement });
  }

  function matchDepth(script, depth) {
    if (depth == null || !Number.isFinite(depth)) return true;
    if (script.minDepth != null && script.minDepth !== '' && depth < Number(script.minDepth)) return false;
    if (script.maxDepth != null && script.maxDepth !== '' && depth > Number(script.maxDepth)) return false;
    return true;
  }

  function runScripts(raw, scripts, context) {
    if (typeof raw !== 'string' || !raw) return raw || '';
    var ctx = Object.assign({ placement: 2, isPrompt: false, isMarkdown: false, isEdit: false, depth: null, evaluateMacros: false }, context || {});
    var list = scripts;
    if (!list) {
      var p = window.天青_preset && window.天青_preset.load ? window.天青_preset.load() : null;
      list = (p && p.regexScripts) || [];
    }
    var out = raw;
    (list || []).forEach(function (script) {
      if (!script || script.disabled) return;
      if (ctx.isPrompt ? script.markdownOnly && !script.promptOnly :
        ctx.isMarkdown ? script.promptOnly && !script.markdownOnly : script.markdownOnly || script.promptOnly) return;
      if (ctx.isEdit && !script.runOnEdit) return;
      var places = Array.isArray(script.placement) ? script.placement : [];
      if (places.indexOf(ctx.placement) === -1 || !matchDepth(script, ctx.depth)) return;
      out = runScript(script, out);
      if (ctx.evaluateMacros && window.天青_tavernMacros) out = window.天青_tavernMacros.substitute(out);
    });
    if (ctx.evaluateMacros && window.天青_tavernMacros) out = window.天青_tavernMacros.substitute(out);
    return out;
  }

  function applyAiOutput(raw, scripts) {
    return apply(raw, PLACEMENT.AI_OUTPUT, scripts);
  }

  function placementLabel(n) {
    return PLACEMENT_LABELS[n] || String(n);
  }

  function placementSummary(script) {
    var places = (script && script.placement) || [];
    if (!places.length) return '未指定作用域';
    return places
      .map(placementLabel)
      .filter(Boolean)
      .join(' · ');
  }

  window.天青_regex = {
    PLACEMENT: PLACEMENT,
    PLACEMENT_LABELS: PLACEMENT_LABELS,
    regexFromString: regexFromString,
    runScript: runScript,
    apply: apply,
    applyAiOutput: applyAiOutput,
    matchDepth: matchDepth,
    runScripts: runScripts,
    applyUserInput: function (text, scripts) { return apply(text, PLACEMENT.USER_INPUT, scripts); },
    applyPromptMessage: function (text, role, depth) {
      return runScripts(text, null, { placement: role === 'user' ? 1 : 2, isPrompt: true, depth: depth, evaluateMacros: true });
    },
    applyWorldInfo: function (text, isPrompt) { return runScripts(text, null, { placement: 5, isPrompt: !!isPrompt }); },
    applyMarkdownDisplay: function (text, role, depth) {
      return runScripts(text, null, { placement: role === 'user' ? 1 : 2, isMarkdown: true, depth: depth });
    },
    placementLabel: placementLabel,
    placementSummary: placementSummary,
  };
})();
