// [基盤データ管理エンジン] 作業版 Rev.3
/* ==========================================================================
   AIペット データ＆ストレージエンジン (storage_engine.js)
   - 【責務】時間・生活リズム、データ永続化、写真プール、会話ログ、IndexedDB二重物理削除
   - TimeProvider: 朝4:00生活日切り替え・夜20:00案内・リアルタイム日時生成
   - LocalArchiveDB: スマホ内IndexedDB自動退避・完全物理削除・孤立ゴミデータ安全パージ
   - StorageManager: 写真プール1元管理、二重同期削除（LocalStorage + IndexedDB）、
     絵日記、お顔名簿、完全バックアップ＆復元
   - 【マルチキャラクター対応】クロちゃん・シロくん・みーちゅ完全分離・安全隔離
   ========================================================================== */

/* ==========================================================================
   共通キャラクター取得ヘルパー（グローバル純化エクスポート）
   ========================================================================== */
function getCurChar() {
  const id = localStorage.getItem('kuro_active_character') || 'kuro';
  if (id === 'shiro' && window.Character_Shiro) return window.Character_Shiro;
  if (id === 'meechu' && window.Character_Meechu) return window.Character_Meechu;
  return window.Character_Kuro || { id: 'kuro', name: 'クロ', title: 'クロちゃん', ownerCall: 'おやびん' };
}
window.getCurChar = getCurChar;

/* ==========================================================================
   MODULE 0.3: スマホ内IndexedDB自動退避エンジン（LocalArchiveDB）
   ========================================================================== */
const LocalArchiveDB = {
  DB_NAME: 'AIPet_LocalArchive_DB',
  DB_VERSION: 2,
  STORE_LOGS: 'chat_logs_archive',
  STORE_PHOTOS: 'photos_archive',
  dbInstance: null,

  async open() {
    if (this.dbInstance) return this.dbInstance;
    if (!('indexedDB' in window)) return null;

    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(this.DB_NAME, this.DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(this.STORE_LOGS)) {
            db.createObjectStore(this.STORE_LOGS, { keyPath: 'dateKey' });
          }
          if (!db.objectStoreNames.contains(this.STORE_PHOTOS)) {
            db.createObjectStore(this.STORE_PHOTOS, { keyPath: 'dateKey' });
          }
        };
        req.onsuccess = (e) => {
          this.dbInstance = e.target.result;
          resolve(this.dbInstance);
        };
        req.onerror = () => resolve(null);
      } catch(e) {
        resolve(null);
      }
    });
  },

  /* --- 会話ログ退避 --- */
  async archiveDailyLogs(dateKey, logs, charId = 'kuro') {
    if (!dateKey || !Array.isArray(logs) || logs.length === 0) return false;
    const db = await this.open();
    if (!db) return false;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_LOGS, 'readwrite');
        const store = tx.objectStore(this.STORE_LOGS);
        const record = {
          dateKey: `${charId}_${dateKey}`,
          rawDateKey: dateKey,
          charId: charId,
          logs: logs,
          archivedAt: Date.now()
        };
        store.put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch(e) {
        resolve(false);
      }
    });
  },

  async getArchivedDailyLogs(dateKey, charId = 'kuro') {
    const db = await this.open();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_LOGS, 'readonly');
        const store = tx.objectStore(this.STORE_LOGS);
        const req = store.get(`${charId}_${dateKey}`);
        req.onsuccess = () => resolve(req.result ? req.result.logs : null);
        req.onerror = () => resolve(null);
      } catch(e) {
        resolve(null);
      }
    });
  },

  async getAllArchivedDailyLogs(charId = 'kuro') {
    const db = await this.open();
    if (!db) return {};

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_LOGS, 'readonly');
        const store = tx.objectStore(this.STORE_LOGS);
        const req = store.getAll();
        req.onsuccess = () => {
          const results = req.result || [];
          const map = {};
          results.forEach(r => {
            if (r && r.charId === charId && r.rawDateKey && Array.isArray(r.logs)) {
              const fullKey = (charId === 'kuro') ? `kuro_daily_logs_${r.rawDateKey}` : `kuro_daily_logs_${charId}_${r.rawDateKey}`;
              map[fullKey] = r.logs;
            }
          });
          resolve(map);
        };
        req.onerror = () => resolve({});
      } catch(e) {
        resolve({});
      }
    });
  },

  /* --- 写真プール退避 ＆ 物理削除 --- */
  async archiveDailyPhotos(dateKey, photos, charId = 'kuro') {
    if (!dateKey || !Array.isArray(photos) || photos.length === 0) return false;
    const db = await this.open();
    if (!db) return false;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_PHOTOS, 'readwrite');
        const store = tx.objectStore(this.STORE_PHOTOS);
        const record = {
          dateKey: `${charId}_${dateKey}`,
          rawDateKey: dateKey,
          charId: charId,
          photos: photos,
          archivedAt: Date.now()
        };
        store.put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch(e) {
        resolve(false);
      }
    });
  },

  async getArchivedDailyPhotos(dateKey, charId = 'kuro') {
    const db = await this.open();
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_PHOTOS, 'readonly');
        const store = tx.objectStore(this.STORE_PHOTOS);
        const req = store.get(`${charId}_${dateKey}`);
        req.onsuccess = () => resolve(req.result ? req.result.photos : null);
        req.onerror = () => resolve(null);
      } catch(e) {
        resolve(null);
      }
    });
  },

  async removeArchivedPhoto(dateKey, photoIndex, charId = 'kuro') {
    const db = await this.open();
    if (!db) return false;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_PHOTOS, 'readwrite');
        const store = tx.objectStore(this.STORE_PHOTOS);
        const req = store.get(`${charId}_${dateKey}`);
        req.onsuccess = () => {
          const record = req.result;
          if (record && Array.isArray(record.photos)) {
            if (photoIndex >= 0 && photoIndex < record.photos.length) {
              record.photos.splice(photoIndex, 1);
              if (record.photos.length === 0) {
                store.delete(`${charId}_${dateKey}`);
              } else {
                store.put(record);
              }
              tx.oncomplete = () => resolve(true);
              return;
            }
          }
          resolve(false);
        };
        req.onerror = () => resolve(false);
      } catch(e) {
        resolve(false);
      }
    });
  },

  async deleteArchivedPhotoRecord(dateKey, charId = 'kuro') {
    const db = await this.open();
    if (!db) return false;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_PHOTOS, 'readwrite');
        const store = tx.objectStore(this.STORE_PHOTOS);
        store.delete(`${charId}_${dateKey}`);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch(e) {
        resolve(false);
      }
    });
  },

  async getAllArchivedDailyPhotos(charId = 'kuro') {
    const db = await this.open();
    if (!db) return {};

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_PHOTOS, 'readonly');
        const store = tx.objectStore(this.STORE_PHOTOS);
        const req = store.getAll();
        req.onsuccess = () => {
          const results = req.result || [];
          const map = {};
          results.forEach(r => {
            if (r && r.charId === charId && r.rawDateKey && Array.isArray(r.photos)) {
              const fullKey = (charId === 'kuro') ? `kuro_daily_photos_${r.rawDateKey}` : `kuro_daily_photos_${charId}_${r.rawDateKey}`;
              map[fullKey] = r.photos;
            }
          });
          resolve(map);
        };
        req.onerror = () => resolve({});
      } catch(e) {
        resolve({});
      }
    });
  },

  /* --- 孤立ゴミ写真の完全物理パージ（ホワイトリスト保護） --- */
  async purgeOrphanPhotos(validDateKeysMap) {
    const db = await this.open();
    if (!db) return 0;

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(this.STORE_PHOTOS, 'readwrite');
        const store = tx.objectStore(this.STORE_PHOTOS);
        const req = store.getAll();
        let purgedCount = 0;

        req.onsuccess = () => {
          const results = req.result || [];
          results.forEach(record => {
            if (!record || !record.charId || !record.rawDateKey) return;
            const validSet = validDateKeysMap[record.charId];
            if (!validSet || !validSet.has(record.rawDateKey)) {
              store.delete(record.dateKey);
              purgedCount++;
            }
          });
          tx.oncomplete = () => resolve(purgedCount);
        };
        req.onerror = () => resolve(0);
      } catch(e) {
        resolve(0);
      }
    });
  },

  /* --- 2フェーズ自動退避スイーパー --- */
  async sweepOldDataToArchive() {
    try {
      const now = new Date();
      const allKeys = Object.keys(localStorage);

      const photoCutoffTime = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2).getTime();
      let archivedPhotoCount = 0;

      for (const k of allKeys) {
        if (k.startsWith('kuro_daily_photos_')) {
          const match = k.match(/(\d{4}-\d{2}-\d{2})$/);
          if (match) {
            const dateStr = match[1];
            const parts = dateStr.split('-').map(Number);
            const targetDate = new Date(parts[0], parts[1] - 1, parts[2]).getTime();

            if (targetDate < photoCutoffTime) {
              const charId = k.includes('_shiro_') ? 'shiro' : (k.includes('_meechu_') ? 'meechu' : 'kuro');
              const raw = localStorage.getItem(k);
              if (raw) {
                const photos = JSON.parse(raw);
                if (Array.isArray(photos) && photos.length > 0) {
                  const ok = await this.archiveDailyPhotos(dateStr, photos, charId);
                  if (ok) {
                    localStorage.removeItem(k);
                    archivedPhotoCount++;
                  }
                } else {
                  localStorage.removeItem(k);
                }
              }
            }
          }
        }
      }

      if (archivedPhotoCount > 0) {
        Logger.log(`[Archive] 📷 直近3日超過の写真 (${archivedPhotoCount}日分) をスマホ内IndexedDBへ安全退避`, "info");
      }

      const logCutoffTime = now.getTime() - (14 * 24 * 60 * 60 * 1000);
      let archivedLogCount = 0;

      for (const k of allKeys) {
        if (k.startsWith('kuro_daily_logs_')) {
          const match = k.match(/(\d{4}-\d{2}-\d{2})$/);
          if (match) {
            const dateStr = match[1];
            const parts = dateStr.split('-').map(Number);
            const logDate = new Date(parts[0], parts[1] - 1, parts[2]).getTime();

            if (logDate < logCutoffTime) {
              const charId = k.includes('_shiro_') ? 'shiro' : (k.includes('_meechu_') ? 'meechu' : 'kuro');
              const raw = localStorage.getItem(k);
              if (raw) {
                const logs = JSON.parse(raw);
                if (Array.isArray(logs) && logs.length > 0) {
                  const ok = await this.archiveDailyLogs(dateStr, logs, charId);
                  if (ok) {
                    localStorage.removeItem(k);
                    archivedLogCount++;
                  }
                } else {
                  localStorage.removeItem(k);
                }
              }
            }
          }
        }
      }

      if (archivedLogCount > 0) {
        Logger.log(`[Archive] 💬 14日超過ログ (${archivedLogCount}日分) をスマホ内IndexedDBへ安全退避`, "info");
      }
    } catch(err) {
      Logger.log(`[Archive] ⚠️ 退避プロセス待機: ${err.message}`, "warn");
    }
  }
};
window.LocalArchiveDB = LocalArchiveDB;

/* ==========================================================================
   MODULE 0.5: 日時・生活リズム提供エンジン
   ========================================================================== */
const TimeProvider = {
  getCurrentInfo() {
    try {
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1;
      const date = now.getDate();
      const hours = now.getHours();
      const minutes = now.getMinutes();
      const dayNames = ['日', '月', '火', '水', '木', '金', '土'];
      const dayOfWeek = dayNames[now.getDay()];
      const pad = (n) => String(n).padStart(2, '0');
      const clock = `${pad(hours)}:${pad(minutes)}`;
      const logKey = `${year}-${pad(month)}-${pad(date)}`;
      const fullDate = `${year}年${month}月${date}日 (${dayOfWeek})`;

      const topDateDisplay = `${month}/${date} (${dayOfWeek}) ${clock}`;
      const headerDisplay = topDateDisplay;

      const isLateNight = (hours < 4);
      let lifeDateObj = now;
      if (isLateNight) lifeDateObj = new Date(now.getTime() - 24 * 60 * 60 * 1000);

      const lifeYear = lifeDateObj.getFullYear();
      const lifeMonth = lifeDateObj.getMonth() + 1;
      const lifeDate = lifeDateObj.getDate();
      const lifeDayOfWeek = dayNames[lifeDateObj.getDay()];
      const lifeLogKey = `${lifeYear}-${pad(lifeMonth)}-${pad(lifeDate)}`;
      const lifeFullDate = `${lifeYear}年${lifeMonth}月${lifeDate}日 (${lifeDayOfWeek})`;

      const isEvening = (hours >= 20 || isLateNight);

      const curChar = getCurChar();
      let suffix = 'ニャ！';
      let clockSuffix = 'ニャン🐾';

      if (curChar.id === 'shiro') {
        suffix = 'ホ！';
        clockSuffix = 'だホ！';
      } else if (curChar.id === 'meechu') {
        suffix = 'ばい♡';
        clockSuffix = 'ばい♡🐾';
      }

      return {
        now, year, month, date, hours, minutes, dayOfWeek, clock, logKey, fullDate,
        headerDisplay, topDateDisplay,
        spokenClock: `いまは、${hours}時${minutes === 0 ? 'ちょうど' : minutes + '分'}${clockSuffix}`,
        spokenDate: `きょうは、${month}月${date}日、${dayOfWeek}曜日${suffix}`,
        clockDisplay: `いまは ${hours}時${pad(minutes)}分 ${clockSuffix}`,
        dateDisplay: `きょうは ${month}月${date}日 (${dayOfWeek}曜日) ${suffix}`,
        isLateNight, isEvening, lifeLogKey, lifeFullDate
      };
    } catch (e) {
      const fbNow = new Date();
      const fbPad = (n) => String(n).padStart(2, '0');
      const fbClock = `${fbPad(fbNow.getHours())}:${fbPad(fbNow.getMinutes())}`;
      const fbKey = `${fbNow.getFullYear()}-${fbPad(fbNow.getMonth() + 1)}-${fbPad(fbNow.getDate())}`;
      return {
        now: fbNow, year: fbNow.getFullYear(), month: fbNow.getMonth() + 1, date: fbNow.getDate(),
        hours: fbNow.getHours(), minutes: fbNow.getMinutes(), dayOfWeek: "日", clock: fbClock,
        logKey: fbKey, fullDate: `${fbNow.getFullYear()}年${fbNow.getMonth() + 1}月${fbNow.getDate()}日`,
        headerDisplay: `${fbNow.getMonth() + 1}/${fbNow.getDate()} ${fbClock}`,
        topDateDisplay: `${fbNow.getMonth() + 1}/${fbNow.getDate()} ${fbClock}`,
        spokenClock: `いまは、${fbNow.getHours()}時${fbNow.getMinutes()}分だニャン🐾`,
        spokenDate: `きょうは、${fbNow.getMonth() + 1}月${fbNow.getDate()}日だニャ！`,
        clockDisplay: `いまは ${fbNow.getHours()}時${fbPad(fbNow.getMinutes())}分 だニャン🐾`,
        dateDisplay: `きょうは ${fbNow.getMonth() + 1}月${fbNow.getDate()}日 だニャ！`,
        isLateNight: false, isEvening: false, lifeLogKey: fbKey, lifeFullDate: fbKey
      };
    }
  },

  getYesterdayLifeInfo() {
    const cur = this.getCurrentInfo();
    const [y, m, d] = cur.lifeLogKey.split('-').map(Number);
    const baseDate = new Date(y, m - 1, d);
    const yesterdayDate = new Date(baseDate.getTime() - 24 * 60 * 60 * 1000);

    const year = yesterdayDate.getFullYear();
    const month = yesterdayDate.getMonth() + 1;
    const date = yesterdayDate.getDate();
    const dayNames = ['日', '月', '火', '水', '木', '金', '土'];
    const dayOfWeek = dayNames[yesterdayDate.getDay()];
    const pad = (n) => String(n).padStart(2, '0');
    const key = `${year}-${pad(month)}-${pad(date)}`;
    const fullDate = `${year}年${month}月${date}日 (${dayOfWeek})`;

    return { year, month, date, dayOfWeek, key, fullDate };
  },

  formatDateKeyToFull(dateKey) {
    if (!dateKey) return "";
    const parts = dateKey.split('-').map(Number);
    if (parts.length < 3 || isNaN(parts[0])) return dateKey;
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    const dayNames = ['日', '月', '火', '水', '木', '金', '土'];
    return `${parts[0]}年${parts[1]}月${parts[2]}日 (${dayNames[dt.getDay()]})`;
  },

  getAllActiveDateKeys() {
    const dateSet = new Set();
    const cur = this.getCurrentInfo();
    dateSet.add(cur.lifeLogKey);

    const yInfo = this.getYesterdayLifeInfo();
    dateSet.add(yInfo.key);

    const diaries = StorageManager.loadAllDiaries();
    diaries.forEach(d => { if (d && d.dateKey) dateSet.add(d.dateKey); });

    const activeId = getCurChar().id;
    for (let k in localStorage) {
      if (k.startsWith(`kuro_daily_logs_${activeId}_`)) {
        const dateK = k.replace(`kuro_daily_logs_${activeId}_`, '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateK)) dateSet.add(dateK);
      } else if (k.startsWith(`kuro_daily_photos_${activeId}_`)) {
        const dateP = k.replace(`kuro_daily_photos_${activeId}_`, '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateP)) dateSet.add(dateP);
      } else if (activeId === 'kuro') {
        if (k.startsWith('kuro_daily_logs_') && !k.includes('_shiro_') && !k.includes('_meechu_')) {
          const dateK = k.replace('kuro_daily_logs_', '');
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateK)) dateSet.add(dateK);
        } else if (k.startsWith('kuro_daily_photos_') && !k.includes('_shiro_') && !k.includes('_meechu_')) {
          const dateP = k.replace('kuro_daily_photos_', '');
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateP)) dateSet.add(dateP);
        }
      }
    }

    return Array.from(dateSet).sort().reverse();
  }
};
window.TimeProvider = TimeProvider;

/* ==========================================================================
   MODULE 3: ストレージ管理 ＆ 写真プール1元管理 ＆ キーファクトリ
   ========================================================================== */
const DATA_KEYS = {
  MEMORIES: 'kuro_data_memories',
  DIARIES:  'kuro_data_diaries',
  RECENT_LOGS: 'kuro_recent_chat_logs',
  CUSTOM_DICT: 'kuro_custom_dictionary',
  LAST_SHARED_PHOTO: 'kuro_last_shared_photo_cache',
  FACE_DIRECTORY: 'kuro_data_face_directory',
  DAILY_FACE_OBSERVATIONS: 'kuro_daily_face_observations'
};

const DEFAULT_CUSTOM_DICTIONARY = [
  { from: "ジムニー, ジェミニ, じぇみに", to: "Gemini" },
  { from: "チャットGPT, ちゃっとじーぴーてぃー", to: "ChatGPT" },
  { from: "ボイスボックス, ぼいすぼっくす", to: "VOICEVOX" },
  { from: "まんほーる, マンニアル, まんはーる", to: "マンホール" }
];

const StorageManager = {
  defaultGlassesCoordsKuro: {
    idle: { x: 0, y: 120, scale: 1.0, rotate: 0 },
    talking: { x: 0, y: 128, scale: 1.0, rotate: 0 },
    thinking: { x: 0, y: 120, scale: 1.0, rotate: 0 },
    happy: { x: 0, y: 120, scale: 1.0, rotate: 0 }
  },
  defaultEyelidCoordsKuro: { y: 172, x: 0, gap: 28, size: 16, rotate: 0 },

  _getCharSpecificKey(baseKey, charId = null) {
    const curId = charId || getCurChar().id;
    if (curId === 'kuro') return baseKey;
    return `${baseKey}_${curId}`;
  },

  _getDailyPhotosKey(charId, dateKey) {
    const curId = charId || getCurChar().id;
    return curId === 'kuro' ? `kuro_daily_photos_${dateKey}` : `kuro_daily_photos_${curId}_${dateKey}`;
  },

  _getDailyLogsKey(charId, dateKey) {
    const curId = charId || getCurChar().id;
    return curId === 'kuro' ? `kuro_daily_logs_${dateKey}` : `kuro_daily_logs_${curId}_${dateKey}`;
  },

  compressToSlimThumbnail(base64Str, maxDim = 320, quality = 0.5) {
    return new Promise((resolve) => {
      if (!base64Str || typeof base64Str !== 'string' || !base64Str.startsWith('data:image/')) {
        resolve(base64Str);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          canvas.width = Math.max(1, w);
          canvas.height = Math.max(1, h);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const slim = canvas.toDataURL('image/jpeg', quality);
          resolve(slim && slim.length > 100 ? slim : base64Str);
        } catch(e) {
          resolve(base64Str);
        }
      };
      img.onerror = () => resolve(base64Str);
      img.src = base64Str;
    });
  },

  compressFaceThumbnail(base64Str, maxDim = 120, quality = 0.55) {
    return new Promise((resolve) => {
      if (!base64Str || typeof base64Str !== 'string' || !base64Str.startsWith('data:image/')) {
        resolve(base64Str);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let size = Math.min(img.width, img.height);
          let sx = Math.round((img.width - size) / 2);
          let sy = Math.round((img.height - size) / 2);

          canvas.width = maxDim;
          canvas.height = maxDim;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, size, size, 0, 0, maxDim, maxDim);
          const thumb = canvas.toDataURL('image/jpeg', quality);
          resolve(thumb && thumb.length > 100 ? thumb : base64Str);
        } catch(e) {
          resolve(base64Str);
        }
      };
      img.onerror = () => resolve(base64Str);
      img.src = base64Str;
    });
  },

  loadFaceDirectory(charId = null) {
    const key = this._getCharSpecificKey(DATA_KEYS.FACE_DIRECTORY, charId);
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(saved)) return saved;
    } catch(e) {}
    return [];
  },

  saveFaceDirectory(list, charId = null) {
    if (!Array.isArray(list)) return;
    const key = this._getCharSpecificKey(DATA_KEYS.FACE_DIRECTORY, charId);
    localStorage.setItem(key, JSON.stringify(list));
    Logger.log(`[Face] 👥 お顔帳保存完了（${list.length}名登録）`, "info");
  },

  async addFaceEntry(name, relation = 'family', note = '', photoBase64 = null, charId = null) {
    if (!name) return null;
    const list = this.loadFaceDirectory(charId);
    const thumb = photoBase64 ? await this.compressFaceThumbnail(photoBase64, 120, 0.55) : null;
    const newEntry = {
      id: `face_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      name: name.trim(),
      relation: ['family', 'friend', 'colleague'].includes(relation) ? relation : 'family',
      note: (note || '').trim(),
      photo: thumb,
      timestamp: Date.now()
    };
    list.unshift(newEntry);
    this.saveFaceDirectory(list, charId);
    return newEntry;
  },

  removeFaceEntry(id, charId = null) {
    let list = this.loadFaceDirectory(charId);
    const beforeLen = list.length;
    list = list.filter(item => item.id !== id);
    if (list.length !== beforeLen) {
      this.saveFaceDirectory(list, charId);
      return true;
    }
    return false;
  },

  saveDailyFaceObservation(observationSnippet, charId = null) {
    if (!observationSnippet) return;
    const timeInfo = TimeProvider.getCurrentInfo();
    const curId = charId || getCurChar().id;
    const key = this._getCharSpecificKey(`${DATA_KEYS.DAILY_FACE_OBSERVATIONS}_${timeInfo.lifeLogKey}`, curId);
    try {
      let list = JSON.parse(localStorage.getItem(key) || '[]');
      list.push({
        text: observationSnippet.trim(),
        time: timeInfo.clock,
        timestamp: Date.now()
      });
      localStorage.setItem(key, JSON.stringify(list.slice(-5)));
      Logger.log(`[Face] 📝 対面観察メモ記録: 「${observationSnippet.substring(0, 20)}…」`, "info");
    } catch(e) {}
  },

  getTodayFaceObservations(charId = null) {
    const timeInfo = TimeProvider.getCurrentInfo();
    const curId = charId || getCurChar().id;
    const key = this._getCharSpecificKey(`${DATA_KEYS.DAILY_FACE_OBSERVATIONS}_${timeInfo.lifeLogKey}`, curId);
    try {
      return JSON.parse(localStorage.getItem(key)) || [];
    } catch(e) {
      return [];
    }
  },

  cleanChatEntry(e) {
    if (!e || typeof e !== 'object') return null;
    let text = typeof e.text === 'string' ? e.text.trim() : '';

    const hasDataUri = text.startsWith('data:image/') || text.includes(';base64,');
    const isRawBase64Jpeg = text.startsWith('/9j/') || text.startsWith('iVBORw0KGgo');

    let isLongBase64String = false;
    if (text.length >= 300) {
      const nonWhitespace = text.replace(/\s+/g, '');
      const base64Chars = nonWhitespace.replace(/[^A-Za-z0-9+/=]/g, '');
      if (base64Chars.length / nonWhitespace.length > 0.88) {
        isLongBase64String = true;
      }
    }

    if (hasDataUri || isRawBase64Jpeg || isLongBase64String) {
      text = "[📷 写真]";
    } else if (text.length > 500) {
      text = text.substring(0, 400) + '…';
    }

    const hasPhotoFlag = !!(e.hasPhoto || e.photoUrl || e.photo || e.base64 || hasDataUri || isRawBase64Jpeg || isLongBase64String);

    return {
      role: e.role === 'model' ? 'model' : 'user',
      text: text,
      time: e.time || "",
      date: e.date || "",
      mode: e.mode || 'pet',
      hasPhoto: hasPhotoFlag,
      timestamp: e.timestamp || Date.now()
    };
  },

  async setLastSharedPhoto(base64Data) {
    if (!base64Data) return;
    const curId = getCurChar().id;
    const key = this._getCharSpecificKey(DATA_KEYS.LAST_SHARED_PHOTO, curId);
    const slimBase64 = await this.compressToSlimThumbnail(base64Data, 320, 0.5);
    const cacheObj = {
      base64: slimBase64,
      timestamp: Date.now(),
      dateKey: TimeProvider.getCurrentInfo().lifeLogKey
    };
    try {
      localStorage.setItem(key, JSON.stringify(cacheObj));
    } catch(e) {}
  },

  getLastSharedPhoto() {
    try {
      const curId = getCurChar().id;
      const key = this._getCharSpecificKey(DATA_KEYS.LAST_SHARED_PHOTO, curId);
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      if (!saved || !saved.base64 || !saved.timestamp) {
        localStorage.removeItem(key);
        return null;
      }
      const now = Date.now();
      if (now - saved.timestamp <= 30 * 60 * 1000) {
        return saved;
      } else {
        localStorage.removeItem(key);
        return null;
      }
    } catch(e) {
      return null;
    }
  },

  isPhotoRelatedTopic(promptText) {
    if (!promptText) return false;
    const pattern = /(?:写真|写っ|画像|さっきの|これ|この写真|写ってる|何色|誰|どこにある|何が写|見せて|どんな感じ|カメラ)/;
    return pattern.test(promptText);
  },

  getStorageUsage() {
    let totalBytes = 0, photoBytes = 0, chatBytes = 0, metaBytes = 0;
    const allKeys = Object.keys(localStorage);

    try {
      this.getLastSharedPhoto();

      for (const k of allKeys) {
        const val = localStorage.getItem(k) || "";
        const bytes = (val.length + k.length) * 2;
        totalBytes += bytes;

        if (k.startsWith('kuro_daily_photos_')) {
          photoBytes += bytes;
        } else if (k.startsWith('kuro_last_shared_photo_cache')) {
          photoBytes += bytes;
        } else if (k.startsWith('kuro_daily_logs_') || k.startsWith('kuro_recent_chat_logs')) {
          chatBytes += bytes;
        } else if (k.startsWith('kuro_data_face_directory')) {
          try {
            const faces = JSON.parse(val) || [];
            let facePhotoBytes = 0;
            faces.forEach(f => {
              if (f && f.photo && typeof f.photo === 'string' && f.photo.startsWith('data:image/')) {
                facePhotoBytes += (f.photo.length * 2);
              }
            });
            photoBytes += facePhotoBytes;
            metaBytes += Math.max(0, bytes - facePhotoBytes);
          } catch(e) {
            metaBytes += bytes;
          }
        } else {
          metaBytes += bytes;
        }
      }
    } catch(e) {}

    const toMB = (b) => parseFloat((b / (1024 * 1024)).toFixed(2));
    const usedMB = toMB(totalBytes);
    const limitMB = 5.0;
    const percent = Math.min(100, Math.round((totalBytes / (limitMB * 1024 * 1024)) * 100));

    return {
      usedMB, limitMB, percent,
      photoMB: toMB(photoBytes), photoPct: Math.min(100, Math.round((photoBytes / (limitMB * 1024 * 1024)) * 100)),
      chatMB: toMB(chatBytes), chatPct: Math.min(100, Math.round((chatBytes / (limitMB * 1024 * 1024)) * 100)),
      metaMB: toMB(metaBytes), metaPct: Math.min(100, Math.round((metaBytes / (limitMB * 1024 * 1024)) * 100)),
      isWarning: percent >= 75, isDanger: percent >= 90
    };
  },

  loadCustomDictionary() {
    try {
      const saved = JSON.parse(localStorage.getItem(DATA_KEYS.CUSTOM_DICT));
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch(e) {}
    return DEFAULT_CUSTOM_DICTIONARY;
  },

  saveCustomDictionary(dict) {
    if (!Array.isArray(dict)) return;
    localStorage.setItem(DATA_KEYS.CUSTOM_DICT, JSON.stringify(dict));
    Logger.log(`[Dict] 🗣️ 音声認識カスタム辞書を保存（${dict.length}項目）`, "info");
  },

  loadGlassesCoords() {
    const cur = getCurChar();
    const curId = cur.id;
    const defaultCoords = cur.defaultAccessoryCoords || this.defaultGlassesCoordsKuro;
    const key = `kuro_glasses_coords_v5_${curId}`;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved) return saved;
      if (curId === 'kuro') {
        return JSON.parse(localStorage.getItem('kuro_glasses_coords_v5')) || defaultCoords;
      }
      return defaultCoords;
    } catch(e) {
      return defaultCoords;
    }
  },
  saveGlassesCoords(c) {
    const key = `kuro_glasses_coords_v5_${getCurChar().id}`;
    localStorage.setItem(key, JSON.stringify(c));
  },

  loadEyelidCoords() {
    const cur = getCurChar();
    const curId = cur.id;
    const defaultCoords = cur.defaultEyelidCoords || this.defaultEyelidCoordsKuro;
    const key = `kuro_eyelid_coords_v6_${curId}`;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved) return saved;
      if (curId === 'kuro') {
        return JSON.parse(localStorage.getItem('kuro_eyelid_coords_v6')) || defaultCoords;
      }
      return defaultCoords;
    } catch(e) {
      return defaultCoords;
    }
  },
  saveEyelidCoords(c) {
    const key = `kuro_eyelid_coords_v6_${getCurChar().id}`;
    localStorage.setItem(key, JSON.stringify(c));
  },

  loadRecentTimelineLogs() {
    const key = this._getCharSpecificKey(DATA_KEYS.RECENT_LOGS);
    try { return JSON.parse(localStorage.getItem(key)) || []; } catch(e) { return []; }
  },
  clearTimelineDisplayOnly() {
    const key = this._getCharSpecificKey(DATA_KEYS.RECENT_LOGS);
    localStorage.setItem(key, JSON.stringify([]));
  },

  appendChatLog(role, text, photoUrl = null) {
    if (!text) return;
    const timeInfo = TimeProvider.getCurrentInfo();
    let cleanDisplay = TextFormatter.formatDisplayText(text);
    if (!cleanDisplay) return;

    if (cleanDisplay.startsWith('data:image/') || cleanDisplay.includes(';base64,') || cleanDisplay.startsWith('/9j/')) {
      cleanDisplay = "[📷 写真]";
    }

    const isAssistant = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isAssistantMode : false;

    const entry = {
      role: role === 'model' ? 'model' : 'user',
      text: cleanDisplay,
      time: timeInfo.clock,
      date: timeInfo.lifeLogKey,
      mode: isAssistant ? 'assistant' : 'pet',
      hasPhoto: !!photoUrl,
      timestamp: Date.now()
    };
    try {
      const recentKey = this._getCharSpecificKey(DATA_KEYS.RECENT_LOGS);
      const recent = this.loadRecentTimelineLogs();
      recent.push({ ...entry });
      localStorage.setItem(recentKey, JSON.stringify(recent.slice(-30)));

      const curId = getCurChar().id;
      const dailyKey = this._getDailyLogsKey(curId, timeInfo.lifeLogKey);
      const daily = JSON.parse(localStorage.getItem(dailyKey) || '[]');
      daily.push(entry);
      localStorage.setItem(dailyKey, JSON.stringify(daily.slice(-1000)));

      LocalArchiveDB.sweepOldDataToArchive();
    } catch(e) {}
  },

  rollbackLastExchange(includeModelReply = false) {
    try {
      const timeInfo = TimeProvider.getCurrentInfo();
      const curId = getCurChar().id;
      const dailyKey = this._getDailyLogsKey(curId, timeInfo.lifeLogKey);
      const recentKey = this._getCharSpecificKey(DATA_KEYS.RECENT_LOGS);

      let recent = this.loadRecentTimelineLogs();
      let daily = JSON.parse(localStorage.getItem(dailyKey) || '[]');

      let removed = false;

      if (includeModelReply && recent.length > 0 && recent[recent.length - 1].role === 'model') {
        recent.pop();
        if (daily.length > 0 && daily[daily.length - 1].role === 'model') daily.pop();
        removed = true;
      }

      if (recent.length > 0 && recent[recent.length - 1].role === 'user') {
        recent.pop();
        if (daily.length > 0 && daily[daily.length - 1].role === 'user') daily.pop();
        removed = true;
      }

      if (removed) {
        localStorage.setItem(recentKey, JSON.stringify(recent));
        localStorage.setItem(dailyKey, JSON.stringify(daily));
        Logger.log(`[Rollback] ↩️ 直前の発言を取り消しました`, "info");
        return true;
      }
    } catch(e) {
      Logger.log(`[Rollback] ⚠️ ロールバック例外: ${e.message}`, "error");
    }
    return false;
  },

  getDailyLogs(lifeDateKey, charId = null) {
    const curId = charId || getCurChar().id;
    const dailyKey = this._getDailyLogsKey(curId, lifeDateKey);
    try {
      const logs = JSON.parse(localStorage.getItem(dailyKey));
      if (Array.isArray(logs) && logs.length > 0) return logs;
    } catch(e) {}
    return [];
  },

  async getDailyLogsAsync(lifeDateKey, charId = null) {
    const curId = charId || getCurChar().id;
    const localLogs = this.getDailyLogs(lifeDateKey, curId);
    if (localLogs && localLogs.length > 0) return localLogs;

    const archived = await LocalArchiveDB.getArchivedDailyLogs(lifeDateKey, curId);
    if (archived && Array.isArray(archived) && archived.length > 0) {
      return archived;
    }
    return [];
  },

  addPhotoToDailyPool(photoBase64, userComment = "", customDateKey = null, charId = null) {
    if (!photoBase64) return;
    const timeInfo = TimeProvider.getCurrentInfo();
    const targetDateKey = customDateKey || timeInfo.lifeLogKey;
    const curId = charId || getCurChar().id;
    const key = this._getDailyPhotosKey(curId, targetDateKey);
    try {
      let pool = JSON.parse(localStorage.getItem(key) || '[]');
      const exists = pool.some(p => p.base64 === photoBase64);
      if (!exists) {
        pool.push({
          base64: photoBase64,
          comment: userComment,
          time: timeInfo.clock,
          timestamp: Date.now(),
          dateKey: targetDateKey
        });
        localStorage.setItem(key, JSON.stringify(pool.slice(-12)));
        Logger.log(`[Storage] 写真プール保存完了 (${curId} / ${targetDateKey} / 計:${pool.length}枚)`, "info");
      }
      this.setLastSharedPhoto(photoBase64);

      LocalArchiveDB.sweepOldDataToArchive();
    } catch(e) {}
  },

  /* ★ 完全物理削除（LocalStorage + IndexedDBの二重同期消去） */
  async removePhotoFromDailyPool(lifeDateKey, photoIndex, charId = null) {
    const curId = charId || getCurChar().id;
    const key = this._getDailyPhotosKey(curId, lifeDateKey);
    let removed = false;

    try {
      let pool = JSON.parse(localStorage.getItem(key) || '[]');
      if (photoIndex >= 0 && photoIndex < pool.length) {
        pool.splice(photoIndex, 1);
        if (pool.length === 0) {
          localStorage.removeItem(key);
        } else {
          localStorage.setItem(key, JSON.stringify(pool));
        }
        removed = true;
      }
    } catch(e) {}

    try {
      await LocalArchiveDB.removeArchivedPhoto(lifeDateKey, photoIndex, curId);
      removed = true;
    } catch(e) {}

    Logger.log(`[Storage] 🗑️ 写真を完全物理削除 (${curId} / ${lifeDateKey} / インデックス:${photoIndex})`, "info");
    return removed;
  },

  /* ★ 写真プールの順番入れ替え（先頭メイン写真変更） */
  reorderDailyPhotoPool(lifeDateKey, fromIndex, toIndex = 0, charId = null) {
    const curId = charId || getCurChar().id;
    const key = this._getDailyPhotosKey(curId, lifeDateKey);
    try {
      let pool = JSON.parse(localStorage.getItem(key) || '[]');
      if (fromIndex >= 0 && fromIndex < pool.length) {
        const item = pool.splice(fromIndex, 1)[0];
        pool.splice(toIndex, 0, item);
        localStorage.setItem(key, JSON.stringify(pool));
        return true;
      }
    } catch(e) {}
    return false;
  },

  getDailyPhotoPool(lifeDateKey, charId = null) {
    const curId = charId || getCurChar().id;
    const key = this._getDailyPhotosKey(curId, lifeDateKey);
    try {
      let pool = JSON.parse(localStorage.getItem(key)) || [];
      return pool.filter(p => p && p.dateKey === lifeDateKey);
    } catch(e) { return []; }
  },

  async getDailyPhotoPoolAsync(lifeDateKey, charId = null) {
    const curId = charId || getCurChar().id;
    const localPool = this.getDailyPhotoPool(lifeDateKey, curId);
    if (localPool && localPool.length > 0) return localPool;

    const archived = await LocalArchiveDB.getArchivedDailyPhotos(lifeDateKey, curId);
    if (archived && Array.isArray(archived) && archived.length > 0) {
      return archived;
    }
    return [];
  },

  /* ★ 不要ゴミ残骸の完全クリーンアップ（現存絵日記・最新プールをホワイトリスト保護） */
  async purgeOrphanPhotosSafely() {
    const characters = ['kuro', 'shiro', 'meechu'];
    const validDateKeysMap = { kuro: new Set(), shiro: new Set(), meechu: new Set() };

    characters.forEach(cId => {
      const diaries = this.loadAllDiaries(cId);
      diaries.forEach(d => {
        if (d && d.dateKey) validDateKeysMap[cId].add(d.dateKey);
      });
      const allK = Object.keys(localStorage);
      allK.forEach(k => {
        const prefix = cId === 'kuro' ? 'kuro_daily_photos_' : `kuro_daily_photos_${cId}_`;
        if (k.startsWith(prefix)) {
          const dKey = k.replace(prefix, '');
          if (/^\d{4}-\d{2}-\d{2}$/.test(dKey)) validDateKeysMap[cId].add(dKey);
        }
      });
    });

    const purgedCount = await LocalArchiveDB.purgeOrphanPhotos(validDateKeysMap);
    Logger.log(`[Storage] 🧹 孤立したゴミ写真データ（${purgedCount}日分）を安全に物理完全消去しました`, "success");
    return purgedCount;
  },

  loadMemories(defaultMemories, charId = null) {
    const key = this._getCharSpecificKey(DATA_KEYS.MEMORIES, charId);
    try {
      const parsed = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch(e) {}
    const cur = charId 
      ? (charId === 'shiro' ? window.Character_Shiro : (charId === 'meechu' ? window.Character_Meechu : window.Character_Kuro)) 
      : getCurChar();
    const initList = defaultMemories || (cur && cur.defaultMemories) || [];
    this.saveMemories(initList, charId);
    return initList;
  },
  saveMemories(m, charId = null) {
    const key = this._getCharSpecificKey(DATA_KEYS.MEMORIES, charId);
    localStorage.setItem(key, JSON.stringify(m));
  },

  loadAllDiaries(charId = null) {
    const key = this._getCharSpecificKey(DATA_KEYS.DIARIES, charId);
    try {
      const list = JSON.parse(localStorage.getItem(key)) || [];
      const curId = charId || getCurChar().id;

      return list.map(d => {
        if (!d) return d;
        const pool = this.getDailyPhotoPool(d.dateKey, curId);
        d.photo = (pool && pool.length > 0) ? pool[0].base64 : null;
        return d;
      });
    } catch(e) { return []; }
  },

  saveAllDiaries(list, charId = null) {
    const key = this._getCharSpecificKey(DATA_KEYS.DIARIES, charId);
    const slimList = list.map(d => {
      const copy = { ...d };
      copy.hasPhoto = !!copy.photo;
      delete copy.photo;
      return copy;
    });
    localStorage.setItem(key, JSON.stringify(slimList));
  },

  isProperDiary(diary) {
    if (!diary || !diary.content) return false;
    const txt = diary.content.trim();
    if (txt.includes("今日はおやびんと写真を見せ合って楽しかったニャン♪") && txt.length < 50) return false;
    if (txt.includes("今日は助手と写真を見せ合って楽しかったホ！") && txt.length < 50) return false;
    if (txt.includes("今日はあなたと一緒にお写真ば眺めて、温かい時間を過ごしたばい♡") && txt.length < 50) return false;
    return (txt.length >= 30);
  },

  hasDiary(dateKey) {
    const d = this.getDiary(dateKey);
    return this.isProperDiary(d);
  },

  getDiary(dateKey, charId = null) {
    const list = this.loadAllDiaries(charId);
    return list.find(d => d.dateKey === dateKey) || null;
  },

  async saveDiary(entryText, customDateKey = null, customFullDate = null, photoData = null, currentLogCount = null, commentText = null, charId = null) {
    if (!entryText || entryText.length < 15) return false;
    const timeInfo = TimeProvider.getCurrentInfo();
    const dateKey = customDateKey || timeInfo.lifeLogKey;
    const fullDate = customFullDate || (customDateKey ? TimeProvider.formatDateKeyToFull(customDateKey) : timeInfo.lifeFullDate);
    const cur = charId 
      ? (charId === 'shiro' ? window.Character_Shiro : (charId === 'meechu' ? window.Character_Meechu : window.Character_Kuro)) 
      : getCurChar();

    let cleanContent = entryText.replace(/https?:\/\/[^\s]+/gi, '');
    cleanContent = cur.cleanEnding ? cur.cleanEnding(cleanContent) : cleanContent;
    cleanContent = TextFormatter.formatDisplayText(cleanContent);

    let extractedComment = commentText;
    const match = cleanContent.match(/(?:【?(?:クロ|ホウ博士|シロ|みーちゅ|みーちゃん)の(?:ひとこと|一言|メッセージ)[:：]?】?|🐾\s*(?:クロ|みーちゅ)のひとこと[:：]?|クロのひとこと[:：]?|ホウ博士のひとこと[:：]?|みーちゅのひとこと[:：]?|🦉\s*ホウ博士のひとこと[:：]?|💋\s*みーちゅのひとこと[:：]?)\s*([^\n]+)/);
    if (match) {
      if (!extractedComment) extractedComment = match[1].trim();
      cleanContent = cleanContent.replace(/(?:【?(?:クロ|ホウ博士|シロ|みーちゅ|みーちゃん)の(?:ひとこと|一言|メッセージ)[:：]?】?|🐾\s*(?:クロ|みーちゅ)のひとこと[:：]?|クロのひとこと[:：]?|ホウ博士のひとこと[:：]?|みーちゅのひとこと[:：]?|🦉\s*ホウ博士のひとこと[:：]?|💋\s*みーちゅのひとこと[:：]?)\s*[^\n]+$/, '').trim();
    }

    cleanContent = cleanContent.replace(/^【[^】]+】\s*\n*/u, '').trim();
    cleanContent = cleanContent.replace(/^(?:今日|きょう)は[0-9０-９一二三四五六七八九〇]+年[^\n。！？]*[。！？\n]\s*/u, '').trim();

    const weatherStr = LocationProvider.weather || "快晴";
    const tempStr = LocationProvider.temperature !== null ? `${LocationProvider.temperature}℃` : "10℃";
    const unifiedHeader = `【${fullDate} 天気:${weatherStr} 気温:${tempStr}】\n\n`;

    const finalizedContent = unifiedHeader + cleanContent;

    let list = this.loadAllDiaries(cur.id);
    const idx = list.findIndex(d => d.dateKey === dateKey);

    if (idx >= 0 && !extractedComment) {
      extractedComment = list[idx].partnerComment || list[idx].kuroComment || "";
    }

    const recordedLogCount = (currentLogCount !== null) ? currentLogCount : this.getDailyLogs(dateKey, cur.id).length;

    if (photoData && typeof photoData === 'string' && photoData.startsWith('data:image/')) {
      this.addPhotoToDailyPool(photoData, "絵日記メイン写真", dateKey, cur.id);
    }

    const formattedComment = extractedComment ? TextFormatter.formatDisplayText(extractedComment) : "";

    const diaryData = {
      dateKey, fullDate,
      weather: weatherStr, temperature: LocationProvider.temperature,
      content: finalizedContent,
      kuroComment: formattedComment,
      partnerComment: formattedComment,
      hasPhoto: (this.getDailyPhotoPool(dateKey, cur.id).length > 0),
      timestamp: Date.now(),
      logCountAtSave: recordedLogCount
    };

    if (idx >= 0) {
      list[idx] = diaryData;
    } else {
      list.unshift(diaryData);
    }
    this.saveAllDiaries(list, cur.id);
    Logger.log(`[Diary] 📖 絵日記保存完了（写真プール1元管理・Base64非保持）: ${fullDate}`, "success");
    return true;
  },

  async attachPhotoToTodayDiary(photoBase64, slimPhotoBase64 = null) {
    const timeInfo = TimeProvider.getCurrentInfo();
    const cur = getCurChar();

    this.addPhotoToDailyPool(photoBase64, "写真を見せた記録", timeInfo.lifeLogKey, cur.id);

    let list = this.loadAllDiaries(cur.id);
    const idx = list.findIndex(d => d.dateKey === timeInfo.lifeLogKey);
    const defTxt = cur.id === 'shiro'
      ? "今日は助手と写真を見せ合って楽しい時間を過ごしたホ！"
      : (cur.id === 'meechu' 
          ? "今日はあなたと一緒にお写真ば眺めて、温かい時間を過ごしたばい♡" 
          : "今日はおやびんと写真を見せ合って楽しかったニャン♪");

    if (idx >= 0) {
      list[idx].hasPhoto = true;
      this.saveAllDiaries(list, cur.id);
    } else {
      await this.saveDiary(defTxt, timeInfo.lifeLogKey, timeInfo.lifeFullDate, null, 1, null, cur.id);
    }
  },

  getTodayDiary() {
    return this.loadAllDiaries().find(d => d.dateKey === TimeProvider.getCurrentInfo().lifeLogKey) || null;
  },
  getRecentDiariesSummary(count = 3) {
    return this.loadAllDiaries().slice(0, count).map(d => `・【${d.fullDate}】: ${d.content}`).join("\n");
  },
  findRelevantPastDiary(queryText) {
    if (!queryText || !/(?:昔|前|先週|先月|昨日|覚えてる)/.test(queryText)) return null;
    const list = this.loadAllDiaries();
    return list.length > 1 ? list[1] : null;
  },

  async downloadDataPackage() {
    const cur = getCurChar();
    const curId = cur.id;
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const ymd = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;

    const charDailyPhotos = {};
    const charDailyLogs = {};
    const allKeys = Object.keys(localStorage);

    for (const k of allKeys) {
      if (curId === 'kuro') {
        if (k.startsWith('kuro_daily_photos_') && !k.includes('_shiro_') && !k.includes('_meechu_')) {
          try { charDailyPhotos[k] = JSON.parse(localStorage.getItem(k)); } catch(e) {}
        }
        if (k.startsWith('kuro_daily_logs_') && !k.includes('_shiro_') && !k.includes('_meechu_')) {
          try { charDailyLogs[k] = JSON.parse(localStorage.getItem(k)); } catch(e) {}
        }
      } else {
        if (k.startsWith(`kuro_daily_photos_${curId}_`)) {
          try { charDailyPhotos[k] = JSON.parse(localStorage.getItem(k)); } catch(e) {}
        }
        if (k.startsWith(`kuro_daily_logs_${curId}_`)) {
          try { charDailyLogs[k] = JSON.parse(localStorage.getItem(k)); } catch(e) {}
        }
      }
    }

    try {
      const archivedLogs = await LocalArchiveDB.getAllArchivedDailyLogs(curId);
      for (const ak in archivedLogs) {
        if (!charDailyLogs[ak]) {
          charDailyLogs[ak] = archivedLogs[ak];
        }
      }

      const archivedPhotos = await LocalArchiveDB.getAllArchivedDailyPhotos(curId);
      for (const pk in archivedPhotos) {
        if (!charDailyPhotos[pk]) {
          charDailyPhotos[pk] = archivedPhotos[pk];
        }
      }
    } catch(e) {}

    const curVer = (typeof VersionManager !== 'undefined') ? VersionManager.current : "v1.8.0";

    const pkg = {
      format: "kuro_pure_data_package_v4",
      characterId: curId,
      characterName: cur.name,
      characterTitle: cur.title,
      ownerCall: cur.ownerCall,
      version: curVer,
      exportedAt: now.toLocaleString('ja-JP'),
      memories: this.loadMemories([], curId),
      faceDirectory: this.loadFaceDirectory(curId),
      diaries: this.loadAllDiaries(curId),
      recentLogs: this.loadRecentTimelineLogs(),
      dailyPhotoPools: charDailyPhotos,
      dailyChatLogs: charDailyLogs,
      customDictionary: this.loadCustomDictionary(),
      settings: {
        activeCharacter: curId,
        speakerId: localStorage.getItem(`kuro_voice_speaker_id_${curId}`) || localStorage.getItem('kuro_voice_speaker_id') || String(cur.defaultSpeakerId || 10),
        voiceRate: localStorage.getItem('kuro_rate') || String(cur.defaultVoiceRate || 1.05),
        talkLength: localStorage.getItem('kuro_talk_length') || 'auto',
        chatterFrequency: localStorage.getItem('kuro_chatter_frequency') || 'normal',
        buttonFeedback: localStorage.getItem('kuro_button_feedback') || 'voice',
        timerSound: localStorage.getItem('kuro_timer_sound') || 'bell',
        theme: localStorage.getItem('kuro_theme') || 'normal',
        newsCount: localStorage.getItem('kuro_news_count') || '2',
        spotCount: localStorage.getItem('kuro_spot_count') || '2',
        homeCoords: localStorage.getItem('kuro_home_coords') || '',
        workCoords: localStorage.getItem('kuro_work_coords') || '',
        accessoryStyle: localStorage.getItem('kuro_acc_style') || 'both',
        glassesCoords: this.loadGlassesCoords(),
        eyelidCoords: this.loadEyelidCoords()
      }
    };

    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AIペット_${cur.name}_完全バックアップ_${ymd}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    Logger.log(`[Backup] ✅ ${cur.name}専用 完全統合データ書き出し完了`, "success");
  },

  async importAndMergeMemoriesAndDictionaryPackage(data) {
    if (!data || typeof data !== 'object') throw new Error("無効なデータ形式です。");

    const targetCharId = data.characterId || getCurChar().id;
    let updatedMemCount = 0;
    let updatedDictCount = 0;

    if (Array.isArray(data.memories) && data.memories.length > 0) {
      const currentMemories = this.loadMemories([], targetCharId);
      const memorySet = new Set([...data.memories, ...currentMemories]);
      this.saveMemories(Array.from(memorySet), targetCharId);
      updatedMemCount = data.memories.length;
    }

    if (Array.isArray(data.customDictionary) && data.customDictionary.length > 0) {
      const currentDict = this.loadCustomDictionary();
      const dictMap = new Map();
      currentDict.forEach(item => { if (item && item.from) dictMap.set(item.from.trim(), item.to.trim()); });
      data.customDictionary.forEach(item => {
        if (item && item.from && item.to) {
          dictMap.set(item.from.trim(), item.to.trim());
        }
      });
      const mergedDict = Array.from(dictMap.entries()).map(([from, to]) => ({ from, to }));
      this.saveCustomDictionary(mergedDict);
      updatedDictCount = mergedDict.length;
    }

    Logger.log(`[Merge] 📌 記憶帳（${updatedMemCount}件）・音声辞書（${updatedDictCount}件）の安全マージ更新完了`, "success");
    return { success: true, updatedMemCount, updatedDictCount };
  },

  async importAndReplaceDataPackage(data) {
    if (!data || typeof data !== 'object') throw new Error("無効なバックアップデータです。");

    if (data.format === 'kuro_memories_dict_package_v1') {
      return await this.importAndMergeMemoriesAndDictionaryPackage(data);
    }

    const targetCharId = data.characterId || (data.settings && data.settings.activeCharacter) || 'kuro';
    const curActiveId = getCurChar().id;

    if (targetCharId !== curActiveId) {
      const confirmSwitch = window.confirm(`読み込んだデータは【${data.characterName || targetCharId}】のバックアップです。\nパートナーを切り替えて安全に復元しますか？`);
      if (!confirmSwitch) return false;
      localStorage.setItem('kuro_active_character', targetCharId);
    }

    if (Array.isArray(data.memories)) {
      const currentMemories = this.loadMemories([], targetCharId);
      const memorySet = new Set([...data.memories, ...currentMemories]);
      this.saveMemories(Array.from(memorySet), targetCharId);
    }

    if (Array.isArray(data.faceDirectory)) {
      const currentFaces = this.loadFaceDirectory(targetCharId);
      const faceMap = new Map();
      currentFaces.forEach(f => { if (f && f.id) faceMap.set(f.id, f); });
      data.faceDirectory.forEach(f => {
        if (f && (f.id || f.name)) {
          const key = f.id || `face_${f.name}`;
          if (!faceMap.has(key)) faceMap.set(key, f);
        }
      });
      this.saveFaceDirectory(Array.from(faceMap.values()), targetCharId);
    }

    if (Array.isArray(data.customDictionary)) {
      this.saveCustomDictionary(data.customDictionary);
    }

    if (Array.isArray(data.diaries)) {
      const existingDiaries = this.loadAllDiaries(targetCharId);
      const diaryMap = new Map();
      existingDiaries.forEach(d => { if (d && d.dateKey) diaryMap.set(d.dateKey, d); });

      data.diaries.forEach(d => {
        if (!d || !d.dateKey) return;
        if (d.content && !d.content.startsWith('【')) {
          const w = d.weather || "快晴";
          const t = d.temperature !== undefined ? `${d.temperature}℃` : "10℃";
          d.content = `【${d.fullDate || d.dateKey} 天気:${w} 気温:${t}】\n\n` + d.content.replace(/^【[^】]+】\s*\n*/u, '').trim();
        }
        if (!d.partnerComment && d.kuroComment) d.partnerComment = d.kuroComment;
        if (!d.kuroComment && d.partnerComment) d.kuroComment = d.partnerComment;

        if (d.photo && typeof d.photo === 'string' && d.photo.startsWith('data:image/')) {
          this.addPhotoToDailyPool(d.photo, "インポート復元写真", d.dateKey, targetCharId);
          d.hasPhoto = true;
          delete d.photo;
        }

        diaryMap.set(d.dateKey, d);
      });

      const mergedDiaries = Array.from(diaryMap.values()).sort((a, b) => (b.dateKey || '').localeCompare(a.dateKey || ''));
      this.saveAllDiaries(mergedDiaries, targetCharId);
    }

    if (Array.isArray(data.recentLogs)) {
      const recentKey = this._getCharSpecificKey(DATA_KEYS.RECENT_LOGS, targetCharId);
      const cleanedRecent = data.recentLogs.map(l => this.cleanChatEntry(l)).filter(Boolean);
      localStorage.setItem(recentKey, JSON.stringify(cleanedRecent.slice(-30)));
    }

    if (data.settings && typeof data.settings === 'object') {
      const s = data.settings;
      if (s.speakerId) {
        localStorage.setItem(`kuro_voice_speaker_id_${targetCharId}`, s.speakerId);
        localStorage.setItem('kuro_voice_speaker_id', s.speakerId);
      }
      if (s.voiceRate) localStorage.setItem('kuro_rate', s.voiceRate);
      if (s.talkLength) localStorage.setItem('kuro_talk_length', s.talkLength);
      if (s.chatterFrequency) localStorage.setItem('kuro_chatter_frequency', s.chatterFrequency);
      if (s.buttonFeedback) localStorage.setItem('kuro_button_feedback', s.buttonFeedback);
      if (s.timerSound) localStorage.setItem('kuro_timer_sound', s.timerSound);
      if (s.theme) {
        localStorage.setItem('kuro_theme', s.theme);
        if (typeof AppCore !== 'undefined' && AppCore.applyTheme) AppCore.applyTheme(s.theme);
      }
      if (s.newsCount) localStorage.setItem('kuro_news_count', s.newsCount);
      if (s.spotCount) localStorage.setItem('kuro_spot_count', s.spotCount);
      if (s.homeCoords) localStorage.setItem('kuro_home_coords', s.homeCoords);
      if (s.workCoords) localStorage.setItem('kuro_work_coords', s.workCoords);
      if (s.accessoryStyle) localStorage.setItem('kuro_acc_style', s.accessoryStyle);
      if (s.glassesCoords) this.saveGlassesCoords(s.glassesCoords);
      if (s.eyelidCoords) this.saveEyelidCoords(s.eyelidCoords);
    }

    const now = new Date();
    const logCutoffTime = now.getTime() - (14 * 24 * 60 * 60 * 1000);

    if (data.dailyChatLogs) {
      for (let k in data.dailyChatLogs) {
        if (!k.includes(`_${targetCharId}_`) && targetCharId !== 'kuro') continue;
        if (targetCharId === 'kuro' && (k.includes('_shiro_') || k.includes('_meechu_'))) continue;

        const match = k.match(/(\d{4}-\d{2}-\d{2})$/);
        const rawImportLogs = data.dailyChatLogs[k] || [];
        const cleanedImportLogs = rawImportLogs.map(l => this.cleanChatEntry(l)).filter(Boolean);

        if (match) {
          const dateStr = match[1];
          const parts = dateStr.split('-').map(Number);
          const logDate = new Date(parts[0], parts[1] - 1, parts[2]).getTime();

          if (logDate < logCutoffTime) {
            await LocalArchiveDB.archiveDailyLogs(dateStr, cleanedImportLogs, targetCharId);
            localStorage.removeItem(k);
          } else {
            const existingLogs = JSON.parse(localStorage.getItem(k) || '[]').map(l => this.cleanChatEntry(l)).filter(Boolean);
            const mergedLogs = [...existingLogs];
            cleanedImportLogs.forEach(iLog => {
              const exists = mergedLogs.some(eLog => eLog.timestamp === iLog.timestamp && eLog.text === iLog.text);
              if (!exists) mergedLogs.push(iLog);
            });
            mergedLogs.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
            localStorage.setItem(k, JSON.stringify(mergedLogs.slice(-1000)));
          }
        }
      }
    }

    const photoCutoffTime = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2).getTime();

    if (data.dailyPhotoPools) {
      for (let k in data.dailyPhotoPools) {
        if (!k.includes(`_${targetCharId}_`) && targetCharId !== 'kuro') continue;
        if (targetCharId === 'kuro' && (k.includes('_shiro_') || k.includes('_meechu_'))) continue;

        const match = k.match(/(\d{4}-\d{2}-\d{2})$/);
        const importPhotos = data.dailyPhotoPools[k] || [];

        if (match) {
          const dateStr = match[1];
          const parts = dateStr.split('-').map(Number);
          const photoDate = new Date(parts[0], parts[1] - 1, parts[2]).getTime();

          if (photoDate < photoCutoffTime) {
            await LocalArchiveDB.archiveDailyPhotos(dateStr, importPhotos, targetCharId);
            localStorage.removeItem(k);
          } else {
            const existingPhotos = JSON.parse(localStorage.getItem(k) || '[]');
            const mergedPhotos = [...existingPhotos];
            importPhotos.forEach(iP => {
              if (iP && iP.base64 && !mergedPhotos.some(eP => eP.base64 === iP.base64)) {
                mergedPhotos.push(iP);
              }
            });
            localStorage.setItem(k, JSON.stringify(mergedPhotos.slice(-12)));
          }
        }
      }
    }

    LocalArchiveDB.sweepOldDataToArchive();
    Logger.log(`[Backup] ✅ ${targetCharId} の完全バックアップ読み込み＆ハイブリッド振り分け完了`, "success");
    return true;
  }
};
window.StorageManager = StorageManager;

// 起動時：古い絵日記内写真のプール移行＆直近3日ハイブリッド自動退避＆孤立ゴミ写真クリーンアップ
(function() {
  setTimeout(async () => {
    try {
      ['kuro', 'shiro', 'meechu'].forEach(charId => {
        const rawDiaries = localStorage.getItem(charId === 'kuro' ? 'kuro_data_diaries' : `kuro_data_diaries_${charId}`);
        if (rawDiaries && rawDiaries.includes('data:image/')) {
          const list = JSON.parse(rawDiaries);
          let changed = false;
          list.forEach(d => {
            if (d && d.photo && typeof d.photo === 'string' && d.photo.startsWith('data:image/')) {
              StorageManager.addPhotoToDailyPool(d.photo, "絵日記移行写真", d.dateKey, charId);
              d.hasPhoto = true;
              delete d.photo;
              changed = true;
            }
          });
          if (changed) {
            localStorage.setItem(charId === 'kuro' ? 'kuro_data_diaries' : `kuro_data_diaries_${charId}`, JSON.stringify(list));
            Logger.log(`[Migration] 🧹 ${charId}の絵日記内Base64写真を写真プールへ移行完了`, "info");
          }
        }
      });
      await LocalArchiveDB.sweepOldDataToArchive();
      await StorageManager.purgeOrphanPhotosSafely();
    } catch(e) {}
  }, 1000);
})();