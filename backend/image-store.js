/**
 * 文生图本地图片存储（IndexedDB + 内存 ObjectURL 缓存）
 * 对外：window.天青_image_store
 */
(function () {
  var DB_NAME = 'tq_plus_images_db';
  var DB_VERSION = 1;
  var STORE_NAME = 'images';

  var dbPromise = null;
  var urlCache = Object.create(null);

  function hasIdb() {
    return typeof indexedDB !== 'undefined';
  }

  function openDb() {
    if (!hasIdb()) {
      return Promise.reject(new Error('当前环境不支持 IndexedDB'));
    }
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      try {
        var req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            var store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            store.createIndex('mainMsgIndex', 'mainMsgIndex', { unique: false });
            store.createIndex('scene', 'scene', { unique: false });
            store.createIndex('createdAt', 'createdAt', { unique: false });
          }
        };
        req.onsuccess = function (e) {
          resolve(e.target.result);
        };
        req.onerror = function (e) {
          dbPromise = null;
          reject((e && e.target && e.target.error) || new Error('打开图片数据库失败'));
        };
      } catch (err) {
        dbPromise = null;
        reject(err);
      }
    });
    return dbPromise;
  }

  function revokeUrl(id) {
    if (!id) return;
    var u = urlCache[id];
    if (u) {
      try {
        URL.revokeObjectURL(u);
      } catch (e) {}
      delete urlCache[id];
    }
  }

  function revokeAllUrls() {
    Object.keys(urlCache).forEach(function (id) {
      revokeUrl(id);
    });
  }
  async function putImage(id, blob, meta) {
    if (!id || !blob) throw new Error('无效的图片存储参数');
    var m = meta || {};
    var record = {
      id: String(id),
      blob: blob,
      mimeType: blob.type || m.mimeType || 'image/png',
      size: blob.size || 0,
      scene: String(m.scene || 'cg'),
      provider: String(m.provider || ''),
      ratio: String(m.ratio || ''),
      prompt: String(m.prompt || ''),
      title: String(m.title || ''),
      savedToGallery: m.savedToGallery !== false,
      mainMsgIndex: typeof m.mainMsgIndex === 'number' ? m.mainMsgIndex : -1,
      createdAt: Date.now(),
    };

    var db = await openDb();
    await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readwrite');
      var store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = function () {
        resolve();
      };
      tx.onerror = function (e) {
        reject((e && e.target && e.target.error) || new Error('写入图片失败'));
      };
    });

    revokeUrl(id);
    var url = URL.createObjectURL(blob);
    urlCache[record.id] = url;
    return { record: record, url: url };
  }

  async function listImages(opts) {
    if (!hasIdb()) return [];
    var o = opts || {};
    var sceneFilter = o.scene && o.scene !== 'all' ? String(o.scene) : '';
    var savedOnly = !!o.savedOnly;
    var db = await openDb();
    return new Promise(function (resolve, reject) {
      var list = [];
      var tx = db.transaction(STORE_NAME, 'readonly');
      var req = tx.objectStore(STORE_NAME).openCursor();
      req.onsuccess = function (e) {
        var cursor = e.target.result;
        if (!cursor) return;
        var v = cursor.value;
        if (v && v.blob) {
          var matchSaved = !savedOnly || v.savedToGallery !== false;
          var matchScene = !sceneFilter || v.scene === sceneFilter;
          if (matchSaved && matchScene) {
            var url = urlCache[v.id];
            if (!url) {
              url = URL.createObjectURL(v.blob);
              urlCache[v.id] = url;
            }
            list.push({
              id: v.id,
              url: url,
              scene: v.scene || 'cg',
              provider: v.provider || '',
              ratio: v.ratio || '',
              prompt: v.prompt || '',
              title: v.title || '',
              savedToGallery: v.savedToGallery !== false,
              mainMsgIndex: typeof v.mainMsgIndex === 'number' ? v.mainMsgIndex : -1,
              createdAt: v.createdAt || 0,
              size: v.size || v.blob.size || 0,
            });
          }
        }
        cursor.continue();
      };
      tx.oncomplete = function () {
        list.sort(function (a, b) {
          return (b.createdAt || 0) - (a.createdAt || 0);
        });
        resolve(list);
      };
      tx.onerror = function (e) {
        reject((e && e.target && e.target.error) || new Error('读取图片列表失败'));
      };
    });
  }
  async function getImageRecord(id) {
    if (!id) return null;
    if (!hasIdb()) return null;
    var db = await openDb();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readonly');
      var store = tx.objectStore(STORE_NAME);
      var req = store.get(String(id));
      req.onsuccess = function (e) {
        resolve(e.target.result || null);
      };
      req.onerror = function (e) {
        reject((e && e.target && e.target.error) || new Error('读取图片失败'));
      };
    });
  }

  async function getImageUrl(id) {
    if (!id) return '';
    if (urlCache[id]) return urlCache[id];
    var rec = await getImageRecord(id);
    if (!rec || !rec.blob) return '';
    var url = URL.createObjectURL(rec.blob);
    urlCache[id] = url;
    return url;
  }

  async function deleteImage(id) {
    if (!id || !hasIdb()) return;
    revokeUrl(id);
    var db = await openDb();
    await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(String(id));
      tx.oncomplete = function () {
        resolve();
      };
      tx.onerror = function (e) {
        reject((e && e.target && e.target.error) || new Error('删除图片失败'));
      };
    });
  }

  async function deleteImages(ids) {
    if (!Array.isArray(ids) || !ids.length || !hasIdb()) return 0;
    var uniq = [];
    var seen = Object.create(null);
    for (var i = 0; i < ids.length; i++) {
      var sid = ids[i] == null ? '' : String(ids[i]);
      if (!sid || seen[sid]) continue;
      seen[sid] = true;
      uniq.push(sid);
    }
    if (!uniq.length) return 0;
    uniq.forEach(function (sid) {
      revokeUrl(sid);
    });
    var db = await openDb();
    await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readwrite');
      var store = tx.objectStore(STORE_NAME);
      uniq.forEach(function (sid) {
        store.delete(sid);
      });
      tx.oncomplete = function () {
        resolve();
      };
      tx.onerror = function (e) {
        reject((e && e.target && e.target.error) || new Error('批量删除图片失败'));
      };
    });
    return uniq.length;
  }

  /** 剧情回退或删楼后，清理 mainMsgIndex > maxIndex 的图片 */
  async function trimAfterMainMsgIndex(maxIndex) {
    if (!hasIdb()) return 0;
    var limit = typeof maxIndex === 'number' ? maxIndex : -1;
    var db = await openDb();
    return new Promise(function (resolve, reject) {
      var removed = 0;
      var tx = db.transaction(STORE_NAME, 'readwrite');
      var store = tx.objectStore(STORE_NAME);
      var req = store.openCursor();
      req.onsuccess = function (e) {
        var cursor = e.target.result;
        if (!cursor) return;
        var val = cursor.value;
        if (val && typeof val.mainMsgIndex === 'number' && val.mainMsgIndex > limit) {
          revokeUrl(val.id);
          cursor.delete();
          removed += 1;
        }
        cursor.continue();
      };
      tx.oncomplete = function () {
        resolve(removed);
      };
      tx.onerror = function (e) {
        reject((e && e.target && e.target.error) || new Error('清理回退图片失败'));
      };
    });
  }

  async function clearAll() {
    revokeAllUrls();
    if (!hasIdb()) return;
    var db = await openDb();
    await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = function () {
        resolve();
      };
      tx.onerror = function (e) {
        reject((e && e.target && e.target.error) || new Error('清空图片缓存失败'));
      };
    });
  }

  async function getStats() {
    if (!hasIdb()) return { count: 0, totalBytes: 0 };
    var db = await openDb();
    return new Promise(function (resolve, reject) {
      var count = 0;
      var totalBytes = 0;
      var tx = db.transaction(STORE_NAME, 'readonly');
      var req = tx.objectStore(STORE_NAME).openCursor();
      req.onsuccess = function (e) {
        var cursor = e.target.result;
        if (!cursor) return;
        count += 1;
        var v = cursor.value;
        if (v && typeof v.size === 'number') totalBytes += v.size;
        else if (v && v.blob && typeof v.blob.size === 'number') totalBytes += v.blob.size;
        cursor.continue();
      };
      tx.oncomplete = function () {
        resolve({ count: count, totalBytes: totalBytes });
      };
      tx.onerror = function (e) {
        reject((e && e.target && e.target.error) || new Error('统计图片缓存失败'));
      };
    });
  }

  window.天青_image_store = {
    putImage: putImage,
    listImages: listImages,
    getImageRecord: getImageRecord,
    getImageUrl: getImageUrl,
    deleteImage: deleteImage,
    deleteImages: deleteImages,
    trimAfterMainMsgIndex: trimAfterMainMsgIndex,
    clearAll: clearAll,
    getStats: getStats,
    revokeUrl: revokeUrl,
    revokeAllUrls: revokeAllUrls,
  };
})();
