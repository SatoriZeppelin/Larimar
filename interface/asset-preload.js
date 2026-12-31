/**
 * 启动资源预加载：Cache API 检查完整性 → 补齐下载（不做立绘预热）
 * 对外：window.天青_asset_preload
 */
(function () {
  var CACHE_NAME = 'tq-plus-assets-v2';
  var MANIFEST_KEY = 'tq_plus_asset_manifest_v2';
  var CONCURRENCY = 5;
  var blobUrlMap = new Map();
  var stickerUrls = new Set();
  var mediaTypes = new Map();

  function resolveUrl(url) {
    return blobUrlMap.get(url) || url;
  }

  function expectedBlobType(url) {
    return stickerUrls.has(url) ? 'image/' : mediaTypes.get(url);
  }

  function validateAssetBlob(url, blob) {
    var expected = expectedBlobType(url);
    if (!blob.size || (expected && !blob.type.toLowerCase().startsWith(expected))) {
      throw new Error('资源类型或内容无效: ' + url);
    }
  }

  function rememberAssetBlob(url, blob) {
    if (!expectedBlobType(url) || blobUrlMap.has(url)) return;
    validateAssetBlob(url, blob);
    blobUrlMap.set(url, URL.createObjectURL(blob));
  }

  function uniqueUrls(list) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (u) {
      u = String(u || '').trim();
      if (!u || seen[u]) return;
      seen[u] = true;
      out.push(u);
    });
    return out;
  }

  function urlsFromMap(map) {
    if (!map || typeof map !== 'object') return [];
    return Object.keys(map)
      .map(function (k) {
        return map[k];
      })
      .filter(function (u) {
        return typeof u === 'string' && /^https?:\/\//i.test(u);
      });
  }

  /** 启动必载：立绘 + 背景 + 主菜单图 + 表情包 */
  function collectAssetUrls() {
    var urls = [];
    urls = urls.concat(urlsFromMap(window.天青_expressions));
    urls = urls.concat(urlsFromMap(window.天青_backgrounds));
    stickerUrls = new Set(urlsFromMap(window.天青_stickers));
    urls = urls.concat(Array.from(stickerUrls));
    if (window.天青_system && window.天青_system.titleBackground) {
      urls.push(window.天青_system.titleBackground);
    }
    if (window.天青_system && window.天青_system.icon) {
      urls.push(window.天青_system.icon);
    }
    mediaTypes = new Map();
    if (window.天青_system) {
      if (window.天青_system.communityQr) mediaTypes.set(window.天青_system.communityQr, 'image/png');
      if (window.天青_system.titleBgm) mediaTypes.set(window.天青_system.titleBgm, 'audio/mpeg');
    }
    urls = urls.concat(Array.from(mediaTypes.keys()));
    return uniqueUrls(urls);
  }

  function formatMb(bytes) {
    var n = Number(bytes) || 0;
    return (n / (1024 * 1024)).toFixed(1);
  }

  function supportsCache() {
    return typeof caches !== 'undefined' && !!caches.open;
  }

  function readManifest() {
    try {
      return JSON.parse(localStorage.getItem(MANIFEST_KEY) || 'null');
    } catch (e) {
      return null;
    }
  }

  function writeManifest(urls) {
    localStorage.setItem(
      MANIFEST_KEY,
      JSON.stringify({
        cache: CACHE_NAME,
        count: urls.length,
        urls: urls.slice(),
        updatedAt: Date.now(),
      }),
    );
  }

  async function openCache() {
    if (!supportsCache()) throw new Error('当前环境不支持 CacheStorage');
    return caches.open(CACHE_NAME);
  }

  async function cachedUrlSet(cache, urls) {
    var have = {};
    await mapPool(urls, CONCURRENCY, async function (url) {
      var hit = await cache.match(url, { ignoreSearch: false });
      if (!hit) return;
      if (expectedBlobType(url) && !blobUrlMap.has(url)) {
        rememberAssetBlob(url, await hit.blob());
      }
      have[url] = true;
    });
    return have;
  }

  async function fetchIntoCache(cache, url) {
    var res = await fetch(url, {
      mode: 'cors',
      credentials: 'omit',
      cache: 'default',
    });
    if (!res.ok) throw new Error('资源下载失败 HTTP ' + res.status + ': ' + url);
    var blob = await res.blob();
    validateAssetBlob(url, blob);
    await cache.put(url, new Response(blob, { status: 200, headers: res.headers }));
    rememberAssetBlob(url, blob);
    return { bytes: blob.size };
  }

  function mapPool(items, limit, worker) {
    var i = 0;
    var results = new Array(items.length);
    var n = Math.min(limit, items.length) || 1;
    return Promise.all(
      Array.from({ length: n }, function () {
        return (async function run() {
          while (i < items.length) {
            var idx = i++;
            results[idx] = await worker(items[idx], idx);
          }
        })();
      }),
    ).then(function () {
      return results;
    });
  }

  /**
   * @param {{ onProgress?: function }} opts
   * onProgress({ pct, loadedBytes, totalBytes, done, total, phase, label })
   */
  async function ensureAssets(opts) {
    opts = opts || {};
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
    var urls = collectAssetUrls();
    var total = urls.length;

    function emit(partial) {
      onProgress(
        Object.assign(
          {
            pct: 0,
            loadedBytes: 0,
            totalBytes: 0,
            done: 0,
            total: total,
            phase: 'check',
            label: '检查本地资源…',
          },
          partial,
        ),
      );
    }

    if (!total) {
      emit({ pct: 100, done: 0, total: 0, phase: 'done', label: '无需下载' });
      return { total: 0, missing: 0, cached: 0 };
    }

    emit({ pct: 0, phase: 'check', label: '检查本地资源…' });

    var cache = await openCache();
    var have = await cachedUrlSet(cache, urls);
    var missing = urls.filter(function (u) {
      return !have[u];
    });
    var cachedCount = total - missing.length;
    var manifest = readManifest();
    var manifestOk =
      manifest &&
      manifest.cache === CACHE_NAME &&
      Array.isArray(manifest.urls) &&
      manifest.count === total &&
      manifest.urls.length === total &&
      urls.every(function (url) { return manifest.urls.indexOf(url) >= 0; });

    /* 本地已齐：直接完成，不再预热立绘 */
    if (!missing.length && manifestOk) {
      emit({
        pct: 100,
        done: total,
        total: total,
        loadedBytes: 0,
        totalBytes: 0,
        phase: 'done',
        label: '加载完成',
      });
      return { total: total, missing: 0, cached: cachedCount };
    }

    var done = cachedCount;
    var loadedBytes = 0;
    var failures = [];

    function reportDownload() {
      /* 百分比 = 已就绪条目 / 全部条目（含启动时已在缓存里的） */
      var pct = total ? Math.round((done / total) * 100) : 100;
      if (pct > 100) pct = 100;
      if (done < total && pct > 99) pct = 99;
      emit({
        pct: pct,
        done: done,
        total: total,
        loadedBytes: loadedBytes,
        totalBytes: 0,
        phase: 'download',
        label: '资源下载中',
      });
    }

    reportDownload();

    await mapPool(missing, CONCURRENCY, async function (url) {
      try {
        var r = await fetchIntoCache(cache, url);
        loadedBytes += r.bytes;
        done += 1;
        reportDownload();
      } catch (e) {
        failures.push(e);
        console.warn('[SummerNight Plus] 资源缓存失败', url, e);
      }
    });
    if (failures.length) {
      throw new AggregateError(failures, failures.length + ' 个资源缓存失败，请重试');
    }

    writeManifest(urls);
    emit({
      pct: 100,
      done: total,
      total: total,
      loadedBytes: loadedBytes,
      totalBytes: 0,
      phase: 'done',
      label: '加载完成',
    });
    return { total: total, missing: missing.length, cached: cachedCount };
  }

  function bindLoaderUi() {
    var root = document.getElementById('boot-loader');
    if (!root) return null;
    var pctEl = root.querySelector('.boot-loader-pct');
    var barEl = root.querySelector('.boot-loader-bar-fill');
    var statusEl = root.querySelector('.boot-loader-status');
    return {
      root: root,
      update: function (p) {
        var pct = Math.max(0, Math.min(100, Math.round(p.pct || 0)));
        if (pctEl) pctEl.textContent = pct + '%';
        if (barEl) barEl.style.width = pct + '%';
        if (statusEl) {
          if (p.phase === 'download' && p.totalBytes) {
            statusEl.textContent =
              (p.label || '资源下载中') +
              ' ' +
              formatMb(p.loadedBytes) +
              '/' +
              formatMb(p.totalBytes) +
              ' MB';
          } else if (p.phase === 'download') {
            statusEl.textContent = (p.label || '资源下载中') + ' ' + (p.done || 0) + '/' + (p.total || 0);
          } else {
            statusEl.textContent = p.label || '';
          }
        }
      },
      hide: function () {
        root.classList.add('is-done');
        root.setAttribute('aria-hidden', 'true');
        root.setAttribute('inert', '');
        setTimeout(function () {
          root.setAttribute('hidden', '');
        }, 420);
      },
      show: function () {
        root.removeAttribute('hidden');
        root.removeAttribute('inert');
        root.setAttribute('aria-hidden', 'false');
        root.classList.remove('is-done');
      },
    };
  }

  async function runBootPreload() {
    var ui = bindLoaderUi();
    if (ui) ui.show();
    try {
      var result = await ensureAssets({
        onProgress: function (p) {
          if (ui) ui.update(p);
        },
      });
      console.info(
        '[SummerNight Plus] 资源预加载完成',
        'total=' + result.total,
        'missing=' + result.missing,
        'cached=' + result.cached,
      );
      return result;
    } catch (e) {
      console.warn('[SummerNight Plus] 资源预加载失败，继续进入', e);
      if (ui) {
        ui.update({ phase: 'error', label: '部分资源缓存失败，请刷新重试' });
      }
      throw e;
    } finally {
      if (ui) ui.hide();
    }
  }

  window.天青_asset_preload = {
    resolveUrl: resolveUrl,
    collectAssetUrls: collectAssetUrls,
    ensureAssets: ensureAssets,
    runBootPreload: runBootPreload,
  };
})();
