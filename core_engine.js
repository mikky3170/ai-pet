
// [作業版 Rev.41] 音声認識Watchdog自動蘇生・カメラ排他制御・プラグイン委譲受け皿実装
/* ==========================================================================
   AIペット 共通対話基盤エンジンOS (core_engine.js)
   - プラグインアーキテクチャ対応（char_kuro.js, char_shiro.js の動的自動ロード）
   - 【マイク無反応（サイレント死）根絶】
     - ステータス駆動型Watchdogタイマー：アイドル待機中（HEARING）でブラウザが内部切断した場合、自動で静かに再接続
     - インカメラ起動時の完全排他制御：カメラ起動直前のマイク安全停止＆ハードウェア解放後のクリーン再開
     - 端末画面復帰時の音声インスタンス自己修復再生成
   - 【キャラクター委譲受け皿（ポリモーフィズム）】まぶた幾何学計算、おやつ、スキンシップをプラグインへ委譲
   - 【写真ライフサイクル1元管理】写真は日別プール（daily_photos）のみに保管。絵日記へのBase64二重保持を完全根絶
   - 【直近3日ハイブリッド写真退避 ＆ 14日会話ログ退避（LocalArchiveDB）】
     - LocalStorageには写真は直近3日分、会話ログは直近14日のみ保持
     - 超過した写真および過去ログはスマホ内巨大IndexedDBへ安全2フェーズで自動退避し、常時1.5MB以下に維持
     - 日記帳閲覧・完全バックアップ出力時は透過的に全期間を非同期合流
   - 【記憶帳・音声辞書 単体安全マージ読込】PCで編集した記憶帳・辞書のみを受け取り、会話や写真に一切触れず安全更新
   - 【インカメラ無音認識（CameraProvider）】WebRTCによる完全無音ビデオストリームキャプチャ
   - 【かぞく・お友達・同僚のお顔名簿】3大区分による顔写真・名前・間柄の超軽量管理
   - 【自然息継ぎ（ブレス）】AIの自然な句読点をそのままVOICEVOXに投入して滑らかな抑揚を両立
   - 【会社GPS判定 ＆ 速度センサー】職場滞在（isAtWork）および高速移動（isMovingFast）を自動検知
   - 【消音マナーモード対応】isMuted時はVOICEVOX通信をスキップし文字表示タイマーで完全同期
   - Gemini連携モデル完全固定（gemini-3.5-flash-lite / gemini-flash-lite-latest）
   ========================================================================== */

/* ★ 本質的テキストフォーマッター（表記とよみの明快な分離＆入口正規化エンジン） */
const TextFormatter = {
  normalizeResponse(rawText) {
    if (!rawText) {
      const cur = getCurChar();
      const ending = cur.id === 'shiro' ? 'ホ！' : 'ニャン🐾';
      return { display: `……${ending}`, speech: "……", game: null };
    }

    let t = typeof rawText === 'string' ? rawText.trim() : String(rawText);
    let display = "";
    let speech = "";
    let game = null;

    if (t.includes('"display"') || t.startsWith('{')) {
      try {
        const cleanJsonStr = t.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const parsed = JSON.parse(cleanJsonStr);
        if (parsed) {
          if (parsed.display) display = String(parsed.display).trim();
          if (parsed.speech) speech = String(parsed.speech).trim();
          if (parsed.game && typeof parsed.game === 'object') game = parsed.game;
        }
      } catch (e) {
        const matchDisplay = t.match(/"display"\s*:\s*"([^"]+)"/);
        const matchSpeech = t.match(/"speech"\s*:\s*"([^"]+)"/);
        if (matchDisplay) display = matchDisplay[1].trim();
        if (matchSpeech) speech = matchSpeech[1].trim();
      }
    }

    if (display && speech) {
      const hasKanjiDisplay = /[\u4e00-\u9faf]/.test(display);
      const hasKanjiSpeech = /[\u4e00-\u9faf]/.test(speech);
      if (!hasKanjiDisplay && hasKanjiSpeech) {
        const temp = display;
        display = speech;
        speech = temp;
      }
    }

    if (!display) display = t;
    if (!speech) speech = display;

    display = this.formatDisplayText(display);
    const cur = getCurChar();
    display = cur.cleanEnding ? cur.cleanEnding(display) : display;
    speech = this.formatSpeechText(speech);

    return { display, speech, game };
  },

  formatDisplayText(rawText) {
    if (!rawText) return "";
    let t = String(rawText);

    if (t.includes('"display"') || t.trim().startsWith('{')) {
      try {
        const cleanJsonStr = t.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const parsed = JSON.parse(cleanJsonStr);
        if (parsed && parsed.display) t = parsed.display;
      } catch (e) {
        const match = t.match(/"display"\s*:\s*"([^"]+)"/);
        if (match) t = match[1];
      }
    }

    t = t.replace(/\[(?:MAP|NEWS|SEARCH)\s*:[^\]]+\]/gi, '').trim();
    t = t.replace(/([『「【《〈][^『「【《〈）)]+)[（(][^）)]+[）)]([』」】》〉])/gu, '$1$2');
    t = t.replace(/[（(][^）)]+[）)]/gu, '').trim();
    t = t.replace(/\\n/g, '\n').replace(/\\"/g, '"');

    const lines = t.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length > 1) {
      const filteredLines = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const hasKanji = /[\u4e00-\u9faf]/.test(line);
        const isPureHira = /^[\u3041-\u3096\s、。！？!?ー・]+$/.test(line);
        if (i > 0 && !hasKanji && isPureHira && line.length >= 8) continue;
        filteredLines.push(line);
      }
      t = filteredLines.join('\n');
    }

    return t.trim();
  },

  formatSpeechText(rawText) {
    if (!rawText) return "";
    let t = String(rawText);

    if (t.includes('"speech"') || t.trim().startsWith('{')) {
      try {
        const cleanJsonStr = t.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const parsed = JSON.parse(cleanJsonStr);
        if (parsed && parsed.speech) t = parsed.speech;
      } catch (e) {
        const match = t.match(/"speech"\s*:\s*"([^"]+)"/);
        if (match) t = match[1];
      }
    }

    t = t.replace(/\[(?:MAP|NEWS|SEARCH)\s*:[^\]]+\]/gi, '').trim();

    const kanaMatch = t.match(/[\u30a1-\u30f6]/g);
    const hiraMatch = t.match(/[\u3041-\u3096]/g);
    const kanaCount = kanaMatch ? kanaMatch.length : 0;
    const hiraCount = hiraMatch ? hiraMatch.length : 0;

    if (kanaCount >= 8 && hiraCount <= 2) {
      t = t.replace(/[\u30a1-\u30f6]/g, m => String.fromCharCode(m.charCodeAt(0) - 0x60));
    }

    t = t.replace(/[『「【《〈][^『「【《〈）)]+[（(]([ぁ-んァ-ヶー\s・\d]+)[）)][』」】》〉]/gu, ' $1 ');
    t = t.replace(/[『「【《〈][^『「【《〈』」】》〉]+[』」】》〉]\s*[（(]([ぁ-んァ-ヶー\s・\d]+)[）)]/gu, ' $1 ');
    t = t.replace(/[A-Za-z0-9ぁ-んァ-ヶ一-龠々ー・×\-\.\s]{2,}\s*[（(]([ぁ-んァ-ヶー\s・\d]{2,})[）)]/gu, ' $1 ');
    t = t.replace(/[『』「」【】《》〈〉]/gu, ' ');
    t = t.replace(/\\n/g, '、').replace(/\\"/g, '');

    t = t.replace(/([！!？\?]+)/g, '$1、');
    t = t.replace(/、+/g, '、');

    return t.replace(/\s+/g, ' ').trim();
  },

  toHiraganaOnly(text) {
    if (!text) return "";
    let t = String(text).trim();
    t = t.replace(/[🐾🐱✨❤️💖🎀🎵🐟💡🦉🌰]/gu, '').replace(/[、。！？!?\s]/gu, '');
    t = t.replace(/[\u30a1-\u30f6]/g, m => String.fromCharCode(m.charCodeAt(0) - 0x60));
    return t;
  }
};
window.TextFormatter = TextFormatter;

/* ★ アクティブキャラクターの安全動的取得（新仕様委譲対応） */
const CurrentCharacterFallback = {
  id: "kuro",
  name: "クロ",
  title: "クロちゃん",
  species: "ノルウェージャンフォレストキャット（1歳の女の子）",
  firstPerson: "クロ",
  ownerCall: "おやびん",
  defaultSpeakerId: 10,
  defaultVoiceRate: 1.05,
  imagePrefix: "",
  snackIcon: "🐟",
  snackName: "おやつ",
  snackPhrases(count) {
    return count >= 3
      ? "ハフハフ…うまうまニャ！お腹いっぱい大満足ニャ〜極楽ニャン♡🐾"
      : "もぐもぐ…ちゅ〜る最高ニャ！🐟🐾";
  },
  petTouchPhrases(ratio) {
    if (ratio < 0.35) return "お耳ピクピク！くすぐったくて気持ちいいニャン♪お膝に乗るニャ！🐾";
    if (ratio < 0.68) return "あたまナデナデ大好きニャ〜おやびんのおなかの上に乗っちゃうニャ〜♡🐾";
    return "そこそこ！あごの下、喉をゴロゴロ鳴らしちゃうニャン😻";
  },
  partnerGreeting: "おやびん、わたしはクロだニャン♪ 今日もよろしくニャ！🐾",
  wakeUpPhrase: "ふぁ〜あ…！おやびん、起きたニャン🐾 なに話すニャ？",
  timeoutPhrase: "うにゃあ…！ちょっと頭がこんがらがっちゃったニャ！もう一回言ってニャン🐾",
  applyEyelidTransform(coords, leftEl, rightEl, shouldClose) {
    if (!leftEl || !rightEl) return;
    const c = coords || { y: 172, x: 0, gap: 28, size: 16, rotate: 0 };
    const halfGap = c.gap / 2;
    const h = Math.round(c.size * 0.75);

    leftEl.style.bottom = `${c.y}px`;
    leftEl.style.left = `calc(50% + ${c.x - halfGap - c.size / 2}px)`;
    leftEl.style.width = `${c.size}px`;
    leftEl.style.height = `${h}px`;
    leftEl.style.transformOrigin = "center center";

    rightEl.style.bottom = `${c.y}px`;
    rightEl.style.left = `calc(50% + ${c.x + halfGap - c.size / 2}px)`;
    rightEl.style.width = `${c.size}px`;
    rightEl.style.height = `${h}px`;
    rightEl.style.transformOrigin = "center center";

    leftEl.style.transform = shouldClose ? `scaleY(1.05)` : `scaleY(0)`;
    rightEl.style.transform = shouldClose ? `scaleY(1.05)` : `scaleY(0)`;
  },
  fillerPhrases: ["そうニャン♪", "えーっとニャ…", "確認するニャ！", "おまかせニャ！", "あそぶニャ♪", "バッチリニャ！", "はーい！"],
  photoUserPrompt: "クロちゃん、この写真見てニャ！",
  photoAiThoughtPrompt: "この写真を見て感想を聞かせてニャン🐾",
  photoThinkingStatus: "📷 写真見てるニャ…",
  photoThinkingBubble: "クロがお写真を見てるニャ…📷✨",
  cleanEnding: (t) => t,
  correctSpeechInput: (t) => t,
  defaultMemories: [],
  defaultEyelidCoords: { y: 172, x: 0, gap: 28, size: 16, rotate: 0 },
  defaultAccessoryCoords: {
    idle: { x: 0, y: 120, scale: 1.0, rotate: 0 },
    talking: { x: 0, y: 128, scale: 1.0, rotate: 0 },
    thinking: { x: 0, y: 120, scale: 1.0, rotate: 0 },
    happy: { x: 0, y: 120, scale: 1.0, rotate: 0 }
  },
  buildSystemPrompt: () => "",
  buildDiaryPrompt: () => "",
  getVectorAvatarSvg: () => "",
  getRealAccessorySvg: () => ""
};

const getCurChar = () => {
  const activeId = localStorage.getItem('kuro_active_character') || 'kuro';
  if (activeId === 'shiro' && window.Character_Shiro) {
    return window.Character_Shiro;
  }
  return window.Character_Kuro || CurrentCharacterFallback;
};
window.getCurChar = getCurChar;

const CurrentCharacter = new Proxy(CurrentCharacterFallback, {
  get(target, prop) {
    const active = getCurChar();
    return active[prop] !== undefined ? active[prop] : target[prop];
  }
});
window.CurrentCharacter = CurrentCharacter;

/* ★ Gemini連携モデル完全固定定数 */
const FIXED_LITE_MODELS = Object.freeze([
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest"
]);
window.FIXED_LITE_MODELS = FIXED_LITE_MODELS;

/* ==========================================================================
   MODULE 0: 診断ロガー ＆ トースト通知
   ========================================================================== */
const Toast = {
  timer: null,
  show(message, type = 'success', duration = 3500) {
    const el = document.getElementById('toast-notification');
    const icon = document.getElementById('toast-icon');
    const msg = document.getElementById('toast-message');
    if (!el) return;
    if (this.timer) clearTimeout(this.timer);
    el.className = `is-show ${type}`;
    icon.textContent = type === 'success' ? '✅' : (type === 'error' ? '⚠️' : 'ℹ️');
    msg.textContent = message;
    el.onclick = () => { el.classList.remove('is-show'); };
    this.timer = setTimeout(() => { el.classList.remove('is-show'); }, duration);
  }
};
window.Toast = Toast;

const Logger = {
  allLogs: [],
  log(message, type = 'info') {
    const panel = document.getElementById('diag-logs');
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0');
    const formatted = `[${timeStr}] ${message}`;
    this.allLogs.push(formatted);
    if (panel) {
      const row = document.createElement('div');
      row.className = `log-row log-${type}`;
      row.textContent = formatted;
      panel.appendChild(row);
      panel.scrollTop = panel.scrollHeight;
    }
    console.log(formatted);
  },
  getEvidenceText() { return this.allLogs.join('\n'); }
};
window.Logger = Logger;

/* ==========================================================================
   MODULE 0.3: スマホ内IndexedDB自動退避エンジン（LocalArchiveDB）
   - 会話ログ（直近14日超）および 写真プール（直近3日超）を安全2フェーズ自動退避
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

  /* --- 写真プール退避（直近3日ハイブリッド） --- */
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

  /* --- 2フェーズ自動退避スイーパー（写真: 4日以前 / 会話: 15日以前） --- */
  async sweepOldDataToArchive() {
    try {
      const now = new Date();
      const allKeys = Object.keys(localStorage);

      // 1. 写真プール退避（直近3日＝今日・昨日・一昨日はLocalStorage保持、それより前はIndexedDBへ）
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
              const charId = k.includes('_shiro_') ? 'shiro' : 'kuro';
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

      // 2. 会話ログ退避（直近14日超）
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
              const charId = k.includes('_shiro_') ? 'shiro' : 'kuro';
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
      const suffix = curChar.id === 'shiro' ? 'ホ！' : 'ニャ！';
      const clockSuffix = curChar.id === 'shiro' ? 'だホ！' : 'ニャン🐾';

      return {
        now, year, month, date, hours, minutes, dayOfWeek, clock, logKey, fullDate,
        headerDisplay, topDateDisplay,
        spokenClock: `いまは、${hours}時${minutes === 0 ? 'ちょうど' : minutes + '分'}だ${clockSuffix}`,
        spokenDate: `きょうは、${month}月${date}日、${dayOfWeek}曜日だ${suffix}`,
        clockDisplay: `いまは ${hours}時${pad(minutes)}分 だ${clockSuffix}`,
        dateDisplay: `きょうは ${month}月${date}日 (${dayOfWeek}曜日) だ${suffix}`,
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
        if (k.startsWith('kuro_daily_logs_') && !k.includes('_shiro_')) {
          const dateK = k.replace('kuro_daily_logs_', '');
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateK)) dateSet.add(dateK);
        } else if (k.startsWith('kuro_daily_photos_') && !k.includes('_shiro_')) {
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
   MODULE 0.8: インカメラ無音対面認識＆キャプチャエンジン（CameraProvider）
   - 【排他制御】カメラストリーム開閉時のマイク安全退避・完全復帰を保証
   ========================================================================== */
const CameraProvider = {
  activeStream: null,

  async startStream(targetVideoEl) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("お使いのブラウザはカメラ機能に対応していません");
    }

    if (typeof AppCore !== 'undefined' && AppCore.audio) {
      AppCore.audio.pauseForExternalHardware();
    }

    this.stopStream();

    const constraints = {
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 480 },
        height: { ideal: 480 }
      }
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.activeStream = stream;
      if (targetVideoEl) {
        targetVideoEl.srcObject = stream;
        await targetVideoEl.play();
      }
      Logger.log(`[Camera] 📷 インカメラストリーム接続完了（完全無音）`, "info");
      return stream;
    } catch(err) {
      if (typeof AppCore !== 'undefined' && AppCore.audio) {
        AppCore.audio.resumeFromExternalHardware();
      }
      Logger.log(`[Camera] ⚠️ インカメラ接続失敗: ${err.message}`, "error");
      throw err;
    }
  },

  stopStream(targetVideoEl = null) {
    if (this.activeStream) {
      this.activeStream.getTracks().forEach(track => {
        try { track.stop(); } catch(e) {}
      });
      this.activeStream = null;
    }
    if (targetVideoEl && targetVideoEl.srcObject) {
      targetVideoEl.srcObject = null;
    }
    Logger.log(`[Camera] 📷 インカメラ停止・解放完了`, "info");

    if (typeof AppCore !== 'undefined' && AppCore.audio) {
      setTimeout(() => {
        AppCore.audio.resumeFromExternalHardware();
      }, 250);
    }
  },

  async captureSnapshotSilent(maxDim = 400, quality = 0.65) {
    const videoEl = document.getElementById('bg-camera-video');
    const canvasEl = document.getElementById('bg-camera-canvas');
    if (!videoEl || !canvasEl) return null;

    try {
      await this.startStream(videoEl);
      await new Promise(r => setTimeout(r, 450));

      let vw = videoEl.videoWidth || 480;
      let vh = videoEl.videoHeight || 480;

      let cw = vw, ch = vh;
      if (cw > maxDim || ch > maxDim) {
        if (cw >= ch) { ch = Math.round((ch * maxDim) / cw); cw = maxDim; }
        else { cw = Math.round((cw * maxDim) / ch); ch = maxDim; }
      }

      canvasEl.width = cw;
      canvasEl.height = ch;
      const ctx = canvasEl.getContext('2d');
      ctx.drawImage(videoEl, 0, 0, cw, ch);
      const dataUrl = canvasEl.toDataURL('image/jpeg', quality);

      this.stopStream(videoEl);
      Logger.log(`[Camera] 👁️ 無音スナップショット撮影成功 (${cw}x${ch})`, "success");
      return dataUrl;
    } catch(err) {
      this.stopStream(videoEl);
      Logger.log(`[Camera] ⚠️ 無音撮影例外: ${err.message}`, "error");
      return null;
    }
  },

  captureFrameFromVideo(videoEl, maxDim = 320, quality = 0.6) {
    if (!videoEl) return null;
    const canvas = document.createElement('canvas');
    let vw = videoEl.videoWidth || 320;
    let vh = videoEl.videoHeight || 320;

    let cw = vw, ch = vh;
    if (cw > maxDim || ch > maxDim) {
      if (cw >= ch) { cw = Math.round((ch * maxDim) / cw); cw = maxDim; }
      else { cw = Math.round((cw * maxDim) / ch); ch = maxDim; }
    }

    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, cw, ch);
    return canvas.toDataURL('image/jpeg', quality);
  }
};
window.CameraProvider = CameraProvider;

/* ==========================================================================
   MODULE 1: 音声合成＆音声認識エンジン
   - 【Watchdog搭載】サイレント死（無音ゾンビセッション）の自動検知＆クリーン再起動
   - 【ハードウェア排他】インカメラ起動時の一時待機と安全復帰
   ========================================================================== */
class AudioSpeechEngine {
  constructor() {
    this.masterAudio = new Audio();
    this.masterAudio.preload = "auto";
    this.fillerAudio = new Audio();
    this.fillerAudio.preload = "auto";
    this.isMasterUnlocked = false;
    this.silentWav = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
    this.audioCtx = null;

    this.rate = parseFloat(localStorage.getItem('kuro_rate') || String(getCurChar().defaultVoiceRate || 1.05));
    this.isSpeaking = false;
    this.isListening = false;
    this.isStarting = false;
    this.isActionButtonLocked = false;
    this.isSpeechProducing = false;
    this.isExternalHardwareActive = false;

    this.isMuted = localStorage.getItem('kuro_is_muted') === 'true';

    this.recognition = null;
    this.restartTimer = null;
    this.lastMicErrorTime = 0;
    this.fixedPhraseMap = new Map();
    this.blobUrlCache = new Map();
    this.recentSpokenTexts = [];
    this.lastSpeechEndTime = 0;

    // Watchdog（マイク監視）管理変数
    this.watchdogTimer = null;
    this.lastSpeechEventTime = Date.now();

    this.rateLimitCooldownUntil = 0;
    this.ttsRequestChain = Promise.resolve();
    this.lastVoicevoxRequestTime = 0;
    this.currentAbortController = null;
    this.isReadingAloud = false;
    this.readingAbortController = null;

    this.onSpeechStart = null;
    this.onSpeechEnd = null;
    this.onSpeechFinal = null;
    this.onListeningStatus = null;
    this.onBargeIn = null;

    this._setupRecognition();
    this._setupInteractionUnlock();
    this._startWatchdogWatcher();
  }

  setRate(r) { this.rate = r; localStorage.setItem('kuro_rate', r); }

  setMuted(muted) {
    this.isMuted = !!muted;
    localStorage.setItem('kuro_is_muted', this.isMuted ? 'true' : 'false');
    if (this.isMuted) {
      this.stopSpeaking();
      this.stopReadingAloud();
    }
    Logger.log(`[Audio] 🔇 消音モード（マナーモード）: ${this.isMuted ? 'ON (消音)' : 'OFF (音声出力)'}`, "info");
  }

  pauseForExternalHardware() {
    this.isExternalHardwareActive = true;
    this.stopListening();
    Logger.log(`[Audio] 🔒 ハードウェア排他待機: カメラ起動のため音声認識を一時保留`, "info");
  }

  resumeFromExternalHardware() {
    this.isExternalHardwareActive = false;
    Logger.log(`[Audio] 🔓 ハードウェア排他解除: 音声認識待機へ復帰可能`, "info");
    if (typeof AppCore !== 'undefined' && AppCore.state && AppCore.state.isRunning && !this.isSpeechProducing && !this.isMuted) {
      this.startListening();
    }
  }

  _ensureAudioContext() {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  unlockMasterAudio() {
    const ctx = this._ensureAudioContext();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (this.isMasterUnlocked) return;
    this.masterAudio.src = this.silentWav;
    this.fillerAudio.src = this.silentWav;
    Promise.all([this.masterAudio.play().catch(() => {}), this.fillerAudio.play().catch(() => {})])
      .then(() => { this.isMasterUnlocked = true; }).catch(() => {});
  }

  _setupInteractionUnlock() {
    const unlock = () => {
      this._ensureAudioContext();
      this.unlockMasterAudio();
    };
    ['pointerdown', 'touchstart', 'click'].forEach(evt => window.addEventListener(evt, unlock, { passive: true, once: true }));
  }

  /* ★ 音声認識Watchdog監視（無音ゾンビセッション自動蘇生機構） */
  _startWatchdogWatcher() {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);

    this.watchdogTimer = setInterval(() => {
      const isRunning = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isRunning : true;
      const isInputLocked = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isProcessingInput : false;
      const isThinking = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isThinking : false;

      // 会話中ではない（休止中、話している最中、思考中、カメラ稼働中、消音中）はWatchdogをスキップ
      if (!isRunning || this.isSpeechProducing || this.isSpeaking || this.isReadingAloud || this.isActionButtonLocked || isInputLocked || isThinking || this.isExternalHardwareActive || this.isMuted) {
        this.lastSpeechEventTime = Date.now();
        return;
      }

      // 「聴いてる」状態（HEARING）のまま一定時間（18秒以上）イベントが一度も発生していない場合、
      // または isListening フラグと実態の不整合がある場合は、ゾンビ化を疑い安全にインスタンスをリフレッシュする
      const elapsedSinceEvent = Date.now() - this.lastSpeechEventTime;
      if (elapsedSinceEvent > 18000) {
        Logger.log(`[Audio Watchdog] 🩺 マイク無音待機超過 (${Math.round(elapsedSinceEvent / 1000)}秒) ➔ マイクセッションを自動リフレッシュ`, "info");
        this.lastSpeechEventTime = Date.now();
        this.forceRefreshRecognitionSession();
      }
    }, 5000);
  }

  forceRefreshRecognitionSession() {
    try {
      if (this.recognition) {
        this.recognition.onstart = null;
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        try { this.recognition.abort(); } catch(e) {}
      }
    } catch(e) {}

    this.isListening = false;
    this.isStarting = false;
    this.recognition = null;
    this._setupRecognition();

    setTimeout(() => {
      const isRunning = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isRunning : true;
      if (isRunning && !this.isSpeechProducing && !this.isSpeaking && !this.isReadingAloud && !this.isActionButtonLocked && !this.isExternalHardwareActive && !this.isMuted) {
        this.startListening();
      }
    }, 250);
  }

  playEffect(type) {
    if (this.isMuted) return;

    const ctx = this._ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => this._executePlayEffect(type, ctx)).catch(() => {});
    } else {
      this._executePlayEffect(type, ctx);
    }
  }

  _executePlayEffect(type, ctx) {
    const now = ctx.currentTime;

    if (type === 'poof') {
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.35, ctx.sampleRate);
      const output = buffer.getChannelData(0);
      for (let i = 0; i < buffer.length; i++) output[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource(); noise.buffer = buffer;
      const filter = ctx.createBiquadFilter(); filter.type = 'bandpass';
      filter.frequency.setValueAtTime(800, now); filter.frequency.exponentialRampToValueAtTime(160, now + 0.32);
      const gain = ctx.createGain(); gain.gain.setValueAtTime(0.45, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      noise.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
      noise.start(now); noise.stop(now + 0.35);

    } else if (type === 'purr') {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const tremoloGain = ctx.createGain();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const masterGain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.linearRampToValueAtTime(162, now + 0.4);
      osc.frequency.linearRampToValueAtTime(180, now + 0.85);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(850, now);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(21, now);

      tremoloGain.gain.setValueAtTime(0.55, now);
      lfoGain.gain.setValueAtTime(0.42, now);
      lfo.connect(lfoGain);
      lfoGain.connect(tremoloGain.gain);

      masterGain.gain.setValueAtTime(0.02, now);
      masterGain.gain.linearRampToValueAtTime(0.72, now + 0.14);
      masterGain.exponentialRampToValueAtTime(0.001, now + 0.96);

      osc.connect(filter);
      filter.connect(tremoloGain);
      tremoloGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.97);
      lfo.stop(now + 0.97);

      if ('vibrate' in navigator) try { navigator.vibrate([40, 50, 40]); } catch(e) {}
      Logger.log(`[Sound] 😻 ノイズゼロ・豊潤リアル喉鳴らし/羽音発音`, "info");

    } else if (type === 'snack') {
      [0, 0.15, 0.3].forEach(d => {
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.type = 'triangle'; osc.frequency.setValueAtTime(440, now + d);
        gain.gain.setValueAtTime(0.35, now + d); gain.gain.exponentialRampToValueAtTime(0.01, now + d + 0.12);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now + d); osc.stop(now + d + 0.12);
      });
      Logger.log(`[Sound] 🐟 おやつ音発音`, "info");

    } else if (type === 'bell') {
      [1568, 2093].forEach((f, idx) => {
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.type = 'sine'; osc.frequency.setValueAtTime(f, now + idx * 0.2);
        gain.gain.setValueAtTime(0.45, now + idx * 0.2); gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.2 + 0.4);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now + idx * 0.2); osc.stop(now + idx * 0.2 + 0.42);
      });

    } else if (type === 'alarm') {
      [0, 0.12, 0.24].forEach(d => {
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.type = 'square'; osc.frequency.setValueAtTime(2093, now + d);
        gain.gain.setValueAtTime(0.35, now + d); gain.gain.exponentialRampToValueAtTime(0.01, now + d + 0.08);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now + d); osc.stop(now + d + 0.085);
      });

    } else if (type === 'idea') {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.setValueAtTime(880, now); osc.frequency.exponentialRampToValueAtTime(1760, now + 0.2);
      gain.gain.setValueAtTime(0.35, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.35);

    } else if (type === 'aizuchi') {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(680, now); osc.frequency.exponentialRampToValueAtTime(920, now + 0.08);
      gain.gain.setValueAtTime(0.24, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.18);

    } else if (type === 'happy_meow') {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.15); osc.frequency.exponentialRampToValueAtTime(640, now + 0.4);
      gain.gain.setValueAtTime(0.28, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.45);
    }
  }

  cleanEndingNenyan(text) {
    if (!text) return "";
    const cur = getCurChar();
    return cur.cleanEnding ? cur.cleanEnding(text) : text;
  }

  correctSpeechInput(text) {
    if (!text) return "";
    const cur = getCurChar();
    let t = cur.correctSpeechInput ? cur.correctSpeechInput(text) : text;

    const customDict = StorageManager.loadCustomDictionary();
    if (Array.isArray(customDict) && customDict.length > 0) {
      customDict.forEach(item => {
        if (item && item.from && item.to) {
          const words = item.from.split(/[,、\s]+/).map(w => w.trim()).filter(Boolean);
          if (words.length > 0) {
            const pattern = new RegExp(`(?:${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gu');
            t = t.replace(pattern, item.to);
          }
        }
      });
    }

    return t;
  }

  _convertAllNumbersToKana(text) {
    if (!text) return "";
    let t = text.replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
    t = t.replace(/余([はがものにもと])/g, 'よ$1').replace(/余/g, 'よ');

    const d = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
    const numToKana = (n) => {
      if (isNaN(n)) return '';
      if (n === 0) return 'ぜろ';
      let res = '';

      if (n >= 10000) {
        const man = Math.floor(n / 10000);
        res += numToKana(man) + 'まん';
        n %= 10000;
      }
      if (n >= 100) {
        const hyaku = Math.floor(n / 100);
        if (hyaku === 1) res += 'ひゃく';
        else if (hyaku === 3) res += 'さんびゃく';
        else if (hyaku === 6) res += 'ろっぴゃく';
        else if (hyaku === 8) res += 'はっぴゃく';
        else res += d[hyaku] + 'ひゃく';
        n %= 100;
      }
      if (n >= 10) {
        const ten = Math.floor(n / 10);
        res += (ten === 1 ? 'じゅう' : d[ten] + 'じゅう');
        n %= 10;
      }
      if (n > 0) {
        res += d[n];
      }
      return res;
    };

    t = t.replace(/(\d{1,4})\s*年/g, (m, y) => `${numToKana(parseInt(y, 10))}ねん`);
    t = t.replace(/(\d{1,2})\s*月/g, (m, mo) => `${numToKana(parseInt(mo, 10))}がつ`);
    t = t.replace(/(\d{1,2})\s*日/g, (m, da) => {
      const dn = parseInt(da, 10);
      const specialDays = { 1: 'ついたち', 2: 'ふつか', 3: 'みっか', 4: 'よっか', 5: 'いつか', 6: 'むいか', 7: 'なのか', 8: 'ようか', 9: 'ここのか', 10: 'とおか', 14: 'じゅうよっか', 20: 'はつか', 24: 'にじゅうよっか' };
      return specialDays[dn] || `${numToKana(dn)}にち`;
    });
    t = t.replace(/(\d{1,2})\s*時/g, (m, h) => `${numToKana(parseInt(h, 10))}じ`);
    t = t.replace(/(\d{1,2})\s*分/g, (m, mi) => `${numToKana(parseInt(mi, 10))}ふん`);
    t = t.replace(/(\d+)\s*(?:度|℃)/g, (m, c) => `${numToKana(parseInt(c, 10))}ど`);
    t = t.replace(/\d+/g, m => numToKana(parseInt(m, 10)));
    return t;
  }

  playImmediateFiller(type = 'general') {
    if (this.isMuted) return;
    this.unlockMasterAudio();
    this.playEffect('aizuchi');
    if (typeof AppCore !== 'undefined' && AppCore.transitionTo) {
      AppCore.transitionTo('THINKING');
    }
  }

  _getVoicevoxBlobUrl(text, speakerId) {
    const key = `${speakerId}_${text}`;
    if (this.blobUrlCache.has(key)) {
      Logger.log(`[TTS] キャッシュヒット: 「${text.substring(0, 15)}…」`, "info");
      return Promise.resolve(this.blobUrlCache.get(key));
    }

    this.ttsRequestChain = this.ttsRequestChain.catch(() => {}).then(async () => {
      if (this.blobUrlCache.has(key)) return this.blobUrlCache.get(key);

      const t0 = performance.now();
      let localBaseUrl = (localStorage.getItem('kuro_local_tts_url') || localStorage.getItem('kuro_ngrok_url') || '').trim().replace(/\/+$/, '');

      if (!localBaseUrl && typeof window !== 'undefined' && window.location && window.location.hostname) {
        const hn = window.location.hostname;
        if (hn && hn !== 'github.io' && !hn.endsWith('.github.io')) {
          localBaseUrl = `http://${hn}:50021`;
        }
      }
      if (!localBaseUrl) localBaseUrl = 'http://localhost:50021';

      if (localBaseUrl) {
        const localAbortCtrl = new AbortController();
        const localTimeoutId = setTimeout(() => localAbortCtrl.abort(), 8500);

        try {
          Logger.log(`[TTS] ⚡ PCローカル直結試行 (${localBaseUrl}, 話者:${speakerId}, 待機:8.5s): 「${text.substring(0, 16)}…」`, "info");

          const qUrl = `${localBaseUrl}/audio_query?text=${encodeURIComponent(text)}&speaker=${speakerId}`;
          const qRes = await fetch(qUrl, { method: 'POST', signal: localAbortCtrl.signal });
          if (!qRes.ok) throw new Error(`Query HTTP ${qRes.status}`);
          const qJson = await qRes.json();

          const sUrl = `${localBaseUrl}/synthesis?speaker=${speakerId}`;
          const sRes = await fetch(sUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(qJson),
            signal: localAbortCtrl.signal
          });

          if (!sRes.ok) throw new Error(`Synth HTTP ${sRes.status}`);
          const blob = await sRes.blob();

          clearTimeout(localTimeoutId);
          const localBlobUrl = URL.createObjectURL(blob);
          this.blobUrlCache.set(key, localBlobUrl);

          const ms = Math.round(performance.now() - t0);
          Logger.log(`[TTS] ⚡ PCローカル合成成功 (${ms}ms) [Tailscale/ローカル直結]`, "success");
          return localBlobUrl;

        } catch (localErr) {
          clearTimeout(localTimeoutId);
          Logger.log(`[TTS] ⚠️ PCローカル未接続/待機超過 (${localErr.message}) ➔ クラウドへ自動切替`, "warn");
        }
      }

      const now = Date.now();
      if (now < this.rateLimitCooldownUntil) {
        const remainingSec = Math.ceil((this.rateLimitCooldownUntil - now) / 1000);
        Logger.log(`[TTS] ⏳ クラウド429クールダウン中（残り${remainingSec}秒）。API呼び出しをスキップします`, "warn");
        throw new Error("TTS_RATE_LIMITED_COOLDOWN");
      }

      const elapsed = now - this.lastVoicevoxRequestTime;
      if (elapsed < 600) await new Promise(r => setTimeout(r, 600 - elapsed));
      this.lastVoicevoxRequestTime = Date.now();

      const vvKey = (localStorage.getItem('kuro_voicevox_key') || '').trim();
      let initUrl = `https://api.tts.quest/v3/voicevox/synthesis?text=${encodeURIComponent(text)}&speaker=${speakerId}`;
      if (vvKey) initUrl += `&key=${encodeURIComponent(vvKey)}`;

      const keyStatusText = vvKey ? "🔑個別キー適用済" : "🆓無料枠";
      Logger.log(`[TTS] ☁️ クラウド音声生成開始 (${keyStatusText}, 話者:${speakerId}): 「${text.substring(0, 16)}…」`, "info");

      let initRes;
      try {
        initRes = await fetch(initUrl);
      } catch (networkErr) {
        Logger.log(`[TTS] クラウドネットワークエラー: ${networkErr.message}`, "error");
        throw networkErr;
      }

      if (initRes.status === 429) {
        this.rateLimitCooldownUntil = Date.now() + 8000;
        Logger.log(`[TTS] ⚠️ クラウド429レート制限検知。8秒間のクールダウン防護壁を展開します`, "warn");
        throw new Error("HTTPエラー 429");
      }

      if (!initRes.ok) {
        Logger.log(`[TTS] クラウドHTTPエラー ${initRes.status}`, "error");
        throw new Error(`HTTPエラー ${initRes.status}`);
      }

      const initData = await initRes.json();
      if (initData.isAudioError) {
        Logger.log(`[TTS] VOICEVOXクラウド生成エラー`, "error");
        throw new Error("VOICEVOX生成エラー");
      }

      let directUrl = initData.mp3StreamingUrl || initData.mp3DownloadUrl;
      if (!directUrl && initData.audioStatusUrl) {
        for (let i = 0; i < 20; i++) {
          await new Promise(r => setTimeout(r, 350));
          const sRes = await fetch(initData.audioStatusUrl);
          if (sRes.ok) {
            const sData = await sRes.json();
            if (sData.isAudioReady) { directUrl = sData.mp3StreamingUrl || sData.mp3DownloadUrl; break; }
          }
        }
      }
      if (!directUrl) {
        Logger.log(`[TTS] 音声生成タイムアウト`, "error");
        throw new Error("音声タイムアウト");
      }

      const aRes = await fetch(directUrl);
      const blob = await aRes.blob();
      const blobUrl = URL.createObjectURL(blob);
      this.blobUrlCache.set(key, blobUrl);
      const ms = Math.round(performance.now() - t0);
      Logger.log(`[TTS] ✅ クラウド音声取得完了 (${ms}ms) [${keyStatusText}]`, "success");
      return blobUrl;
    });

    return this.ttsRequestChain;
  }

  _isSelfEcho(text) {
    if (!text) return true;
    const cleanInput = text.trim();
    const normalizedInput = cleanInput.replace(/[\s、。！？ニャンニャホ🐾🐱✨❤️💖🎀🎵🐟💡🦉🌰]/gu, '');
    
    if (normalizedInput.length < 1) return true;
    if (/^(?:おまかせニャ|あそぶニャ|バッチリニャ|はーい|ちょい待ちニャ|すすめるニャ|フン|計算中ホ|任せるが良いホ|ホウ|バッチリホ|うむ)/.test(cleanInput)) return true;
    if (/^(?:だホ|ホ|ホウ|だニャ|ニャン|ニャ|ホな|ホよ)[！!？\?]*$/.test(cleanInput)) return true;

    const now = Date.now();
    const isVeryRecent = (now - this.lastSpeechEndTime) < 2200;

    for (const spoken of this.recentSpokenTexts) {
      if (!spoken) continue;
      const normalizedSpoken = spoken.replace(/[\s、。！？ニャンニャホ🐾🐱✨❤️💖🎀🎵🐟💡🦉🌰]/gu, '');

      if (normalizedSpoken === normalizedInput) return true;

      if (isVeryRecent && normalizedSpoken.length >= 8) {
        const tail10 = normalizedSpoken.slice(-10);
        const tail15 = normalizedSpoken.slice(-15);
        if (normalizedInput.length >= 2 && (tail10.endsWith(normalizedInput) || tail15.endsWith(normalizedInput) || normalizedSpoken.includes(normalizedInput))) {
          Logger.log(`[Mic] 🛑 自声エコー検知・除外: 「${cleanInput}」 (発話履歴一致)`, "info");
          return true;
        }
      }
    }
    return false;
  }

  async speak(text, speakerIdOverride = null, onStart = null, onEnd = null, cooldownOverride = null, displayTextOverride = null) {
    this.isSpeechProducing = true;
    this.stopSpeaking();
    this.stopListening();
    this.unlockMasterAudio();

    const speakerId = (speakerIdOverride !== null)
      ? speakerIdOverride
      : (typeof AppCore !== 'undefined' && AppCore.getSpeakerId ? AppCore.getSpeakerId() : (getCurChar().defaultSpeakerId || 10));

    let clean = TextFormatter.formatSpeechText(text || '');
    clean = clean.replace(/https?:\/\/[^\s]+/gi, '');
    clean = this._convertAllNumbersToKana(clean);
    clean = clean.replace(/<[^>]*>/g, '').replace(/[*#_~`🐾🐱✨❤️💖🎀🧠⚡🩺💭🎵🍜🥟📍📰🗺️⭐💥📒📖🌐🔷🔴🌤️🛍️💡🐟📷🏠🔮🦉🌰]/gu, '').trim();

    const dispClean = displayTextOverride ? TextFormatter.formatDisplayText(displayTextOverride) : TextFormatter.formatDisplayText(text || '');
    if (dispClean) this.recentSpokenTexts.unshift(dispClean);
    if (clean) this.recentSpokenTexts.unshift(clean);
    if (this.recentSpokenTexts.length > 8) this.recentSpokenTexts.length = 8;

    let dynamicCooldown = (cooldownOverride !== null) ? cooldownOverride : (clean.length > 60 ? 500 : 350);

    if (!clean) {
      this.isSpeechProducing = false;
      this.isSpeaking = false;
      if (onStart) onStart();
      if (onEnd) onEnd();
      if (this.onSpeechEnd) this.onSpeechEnd();
      setTimeout(() => {
        if (typeof AppCore !== 'undefined' && AppCore.state && AppCore.state.isRunning && !this.isActionButtonLocked && !this.isExternalHardwareActive) this.startListening();
      }, dynamicCooldown);
      return;
    }

    if (this.isMuted) {
      Logger.log(`[TTS] 🔇 消音モード中: 音声通信をスキップし文字表示とアニメーションのみ実行`, "info");
      this.isSpeaking = true;
      if (this.onSpeechStart) this.onSpeechStart();
      if (onStart) onStart();

      const pseudoReadingDuration = Math.min(3000, Math.max(1000, clean.length * 65));

      setTimeout(() => {
        this.isSpeaking = false;
        this.lastSpeechEndTime = Date.now();
        if (onEnd) onEnd();
        if (this.onSpeechEnd) this.onSpeechEnd();

        setTimeout(() => {
          this.isSpeechProducing = false;
          if (typeof AppCore !== 'undefined' && AppCore.state) {
            if (AppCore.state.isRunning && !this.isSpeaking && !this.isReadingAloud && !this.isActionButtonLocked && !AppCore.state.isThinking && !AppCore.state.isProcessingInput && !this.isExternalHardwareActive) {
              this.startListening();
            }
          }
        }, 200);
      }, pseudoReadingDuration);
      return;
    }

    try {
      const blobAudioUrl = await this._getVoicevoxBlobUrl(clean, speakerId);
      this.masterAudio.src = blobAudioUrl;
      this.masterAudio.playbackRate = this.rate;

      this.masterAudio.onplaying = () => {
        this.isSpeaking = true;
        if (this.onSpeechStart) this.onSpeechStart();
        if (onStart) onStart();
      };

      this.masterAudio.onended = () => {
        this.isSpeaking = false;
        this.lastSpeechEndTime = Date.now();
        if (onEnd) onEnd();
        if (this.onSpeechEnd) this.onSpeechEnd();
        
        setTimeout(() => {
          this.isSpeechProducing = false;
          if (typeof AppCore !== 'undefined' && AppCore.state) {
            if (AppCore.state.isRunning && !this.isSpeaking && !this.isReadingAloud && !this.isActionButtonLocked && !AppCore.state.isThinking && !AppCore.state.isProcessingInput && !this.isExternalHardwareActive) {
              this.startListening();
            }
          }
        }, dynamicCooldown);
      };

      this.masterAudio.onerror = (e) => {
        Logger.log(`[Audio] 再生エラー発生`, "error");
        this.isSpeaking = false;
        if (onStart) onStart();
        if (onEnd) onEnd();
        if (this.onSpeechEnd) this.onSpeechEnd();
        setTimeout(() => {
          this.isSpeechProducing = false;
          if (typeof AppCore !== 'undefined' && AppCore.state && AppCore.state.isRunning && !this.isExternalHardwareActive) {
            this.startListening();
          }
        }, dynamicCooldown);
      };

      await this.masterAudio.play();

    } catch(err) {
      Logger.log(`[TTS] ⚠️ 音声スキップ発話 (安全復帰): ${err.message}`, "warn");
      this.isSpeaking = false;
      if (onStart) onStart();
      if (onEnd) onEnd();
      if (this.onSpeechEnd) this.onSpeechEnd();

      setTimeout(() => {
        this.isSpeechProducing = false;
        this.lastSpeechEndTime = Date.now();
        if (typeof AppCore !== 'undefined' && AppCore.state && AppCore.state.isRunning && !this.isActionButtonLocked && !AppCore.state.isThinking && !this.isExternalHardwareActive) {
          this.startListening();
        }
      }, dynamicCooldown);
    }
  }

  async readDiarySeamless(diaryContentOnly, speakerIdOverride = null, onSentenceStart = null, onComplete = null) {
    this.isSpeechProducing = true;
    this.stopSpeaking();
    this.stopListening();
    this.unlockMasterAudio();
    this.isReadingAloud = true;
    this.readingAbortController = new AbortController();
    const speakerId = (speakerIdOverride !== null)
      ? speakerIdOverride
      : (typeof AppCore !== 'undefined' && AppCore.getSpeakerId ? AppCore.getSpeakerId() : (getCurChar().defaultSpeakerId || 10));

    Logger.log(`[Diary] 朗読モード開始`, "info");

    let readBody = (diaryContentOnly || '').replace(/^【[^】]+】\s*\n*/u, '').trim();
    readBody = readBody.replace(/(?:【?(?:クロ|ホウ博士|シロ)の(?:ひとこと|一言|メッセージ)[:：]?】?|🐾\s*クロのひとこと[:：]?|クロのひとこと[:：]?|ホウ博士のひとこと[:：]?|🦉\s*ホウ博士のひとこと[:：]?)\s*[^\n]+$/u, '').trim();

    if (!readBody) readBody = diaryContentOnly || "";

    let sentences = readBody
      .split(/([。！？!\?\n]+)/)
      .reduce((acc, cur, i, arr) => {
        if (i % 2 === 0 && cur.trim()) acc.push((cur + (arr[i+1]||'')).trim());
        return acc;
      }, []).filter(s => s.length > 0);

    if (sentences.length === 0 && readBody.trim()) {
      sentences = [readBody.trim()];
    }

    if (typeof AppCore !== 'undefined' && AppCore.transitionTo) {
      AppCore.transitionTo('SPEAKING', '📖 朗読中♪');
    }

    for (let i = 0; i < sentences.length; i++) {
      const isStillRunning = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isRunning : true;
      if (!this.isReadingAloud || !isStillRunning) break;
      let clean = TextFormatter.formatSpeechText(sentences[i] || '').replace(/https?:\/\/[^\s]+/gi, '');
      clean = this._convertAllNumbersToKana(clean).trim();
      if (!clean) continue;
      if (onSentenceStart) onSentenceStart(i, sentences[i]);

      if (this.isMuted) {
        await new Promise(r => setTimeout(r, Math.min(2000, Math.max(800, clean.length * 60))));
        continue;
      }

      try {
        const blobUrl = await this._getVoicevoxBlobUrl(clean, speakerId);
        if (!this.isReadingAloud || (typeof AppCore !== 'undefined' && AppCore.state && !AppCore.state.isRunning)) break;
        await new Promise(resolve => {
          this.masterAudio.src = blobUrl;
          this.masterAudio.playbackRate = this.rate;
          this.isSpeaking = true;
          if (typeof AppCore !== 'undefined' && AppCore.avatar && AppCore.state && AppCore.state.isRunning) {
            AppCore.avatar.setEmotion('talking');
          }
          this.masterAudio.onended = () => { this.isSpeaking = false; resolve(); };
          this.masterAudio.onerror = () => { this.isSpeaking = false; resolve(); };
          this.masterAudio.play().catch(() => resolve());
        });
      } catch(e) {
        await new Promise(r => setTimeout(r, 600));
      }
    }

    this.isReadingAloud = false;
    this.isSpeaking = false;
    this.lastSpeechEndTime = Date.now();
    if (typeof AppCore !== 'undefined') {
      if (AppCore.avatar && AppCore.state && AppCore.state.isRunning) AppCore.avatar.setEmotion('idle');
      if (AppCore.transitionTo) AppCore.transitionTo('HEARING');
    }
    if (onComplete) onComplete();

    setTimeout(() => {
      this.isSpeechProducing = false;
      if (typeof AppCore !== 'undefined' && AppCore.state && AppCore.state.isRunning && !this.isExternalHardwareActive) this.startListening();
    }, 500);
  }

  stopReadingAloud() {
    this.isReadingAloud = false;
    this.isSpeechProducing = false;
    this.isSpeaking = false;
    if (this.readingAbortController) { this.readingAbortController.abort(); this.readingAbortController = null; }
    this.stopSpeaking();
  }

  stopSpeaking() {
    this.isSpeaking = false;
    this.masterAudio.pause(); this.masterAudio.currentTime = 0;
    this.fillerAudio.pause(); this.fillerAudio.currentTime = 0;
  }

  _setupRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      Logger.log(`[Mic] ⚠️ Web Speech API非対応ブラウザです`, "warn");
      return;
    }
    this.recognition = new SpeechRec();
    this.recognition.lang = 'ja-JP';
    this.recognition.continuous = true;
    this.recognition.interimResults = false;

    this.recognition.onstart = () => {
      this.lastSpeechEventTime = Date.now();
      if (this.isSpeechProducing || this.isSpeaking || this.isReadingAloud || this.isExternalHardwareActive) {
        try { this.recognition.abort(); } catch(e) {}
        this.isListening = false;
        this.isStarting = false;
        return;
      }
      this.isListening = true;
      this.isStarting = false;
      Logger.log(`[Mic] 👂 マイク待機開始（エメラルドグリーン点灯）`, "info");
      if (this.onListeningStatus) this.onListeningStatus(true);
    };

    this.recognition.onresult = (event) => {
      this.lastSpeechEventTime = Date.now();
      const isInputLocked = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isProcessingInput : false;
      if (this.isSpeechProducing || this.isSpeaking || this.isReadingAloud || this.isActionButtonLocked || isInputLocked || this.isExternalHardwareActive) return;
      const lastIdx = event.results.length - 1;
      let rawText = event.results[lastIdx]?.[0]?.transcript?.trim() || '';
      if (!rawText) return;

      const resultText = this.correctSpeechInput(rawText);
      Logger.log(`[Mic] 🎤 音声認識：「${rawText}」➔ 辞書補正後:「${resultText}」`, "info");

      if (/(?:ストップ|やめて|とまって|止めて|タイマー.*(?:止めて|やめて|消して)|アラーム.*(?:止めて|消して))/.test(resultText)) {
        if (typeof AppCore !== 'undefined' && AppCore.cancelKitchenTimer) AppCore.cancelKitchenTimer(true);
        this.stopReadingAloud(); this.stopSpeaking();
        if (this.onBargeIn) this.onBargeIn();
        return;
      }

      if (this._isSelfEcho(resultText)) {
        Logger.log(`[Mic] 自声エコー除外: 「${resultText}」`, "info");
        return;
      }
      if (this.onSpeechFinal) this.onSpeechFinal(resultText);
    };

    this.recognition.onerror = (e) => {
      this.lastSpeechEventTime = Date.now();
      this.isStarting = false;
      this.lastMicErrorTime = Date.now();
      Logger.log(`[Mic] エラー: ${e.error}`, "warn");

      if (e.error === 'not-allowed' || e.error === 'network') {
        this.isListening = false;
      }
    };

    this.recognition.onend = () => {
      this.lastSpeechEventTime = Date.now();
      this.isListening = false;
      this.isStarting = false;
      if (this.onListeningStatus) this.onListeningStatus(false);

      const isRunning = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isRunning : true;
      const isInputLocked = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isProcessingInput : false;
      if (!isRunning || this.isSpeechProducing || this.isSpeaking || this.isReadingAloud || this.isActionButtonLocked || isInputLocked || this.isExternalHardwareActive) return;

      if (this.restartTimer) clearTimeout(this.restartTimer);

      const timeSinceLastError = Date.now() - this.lastMicErrorTime;
      const restartDelay = (timeSinceLastError < 3000) ? 1500 : 350;

      this.restartTimer = setTimeout(() => {
        const canRestart = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isRunning : true;
        if (canRestart && !this.isSpeechProducing && !this.isSpeaking && !this.isListening && !this.isExternalHardwareActive) {
          this.startListening();
        }
      }, restartDelay);
    };
  }

  startListening() {
    const isRunning = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isRunning : true;
    if (!this.recognition || !isRunning || this.isSpeechProducing || this.isSpeaking || this.isReadingAloud || this.isActionButtonLocked || this.isListening || this.isStarting || this.isExternalHardwareActive) return;
    try {
      this.isStarting = true;
      this.lastSpeechEventTime = Date.now();
      this.recognition.start();
    } catch(e) {
      this.isStarting = false;
    }
  }

  stopListening() {
    this.isListening = false;
    this.isStarting = false;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    if (this.recognition) {
      try { this.recognition.abort(); } catch(e) {}
    }
    if (this.onListeningStatus) this.onListeningStatus(false);
  }
}
window.AudioSpeechEngine = AudioSpeechEngine;

/* ==========================================================================
   MODULE 2: オンデマンドGPS ＆ 自宅・会社・移動中速度センサー
   ========================================================================== */
const LocationProvider = {
  lat: null, lon: null,
  homeLat: null, homeLon: null,
  workLat: null, workLon: null,
  cityArea: "東村山市", detailedAddress: "東京都東村山市本町付近",
  townLevelArea: "東村山市本町付近", cleanCityOnly: "東村山市", detailedTownArea: "東村山市本町付近",
  nearbySpots: [], weather: "快晴", temperature: "10",
  isAtHome: true,
  isAtWork: false,
  isMovingFast: false,
  speedKmh: 0,
  lastPosLat: null,
  lastPosLon: null,
  lastPosTime: 0,

  calcDistanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  },

  initWatcher() {
    this._loadCoordsFromStorage();
    this.fetchLocationOnDemand(false);
  },

  _loadCoordsFromStorage() {
    const homeVal = (localStorage.getItem('kuro_home_coords') || '').trim();
    if (!homeVal) {
      this.homeLat = 35.7582; this.homeLon = 139.4678;
    } else {
      const match = homeVal.match(/([-+]?\d+\.\d+)\s*,\s*([-+]?\d+\.\d+)/);
      if (match) {
        this.homeLat = parseFloat(match[1]);
        this.homeLon = parseFloat(match[2]);
      } else {
        this.homeLat = 35.7582; this.homeLon = 139.4678;
      }
    }

    const workVal = (localStorage.getItem('kuro_work_coords') || '').trim();
    if (workVal) {
      const matchW = workVal.match(/([-+]?\d+\.\d+)\s*,\s*([-+]?\d+\.\d+)/);
      if (matchW) {
        this.workLat = parseFloat(matchW[1]);
        this.workLon = parseFloat(matchW[2]);
        Logger.log(`[GPS] 会社拠点座標読込完了: ${this.workLat}, ${this.workLon}`, "info");
      }
    }
  },

  async fetchLocationOnDemand(fetchSpots = true) {
    this._loadCoordsFromStorage();
    if (!('geolocation' in navigator)) { await this._applyHomeFallback(); return false; }
    return new Promise(resolve => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          this.lat = pos.coords.latitude;
          this.lon = pos.coords.longitude;

          this._calculateSpeedAndTransit(pos);

          await this._reverseGeocode(this.lat, this.lon);
          this._checkLocationSensors();
          await this._fetchWeather(this.lat, this.lon);

          const locType = this.isAtHome ? '🏠 お家' : (this.isAtWork ? '🏢 会社' : (this.isMovingFast ? '🚆 移動中' : '🐾 お外'));
          Logger.log(`[GPS] 📍 測位完了: ${this.detailedTownArea} (${locType}, 速度:${this.speedKmh.toFixed(1)}km/h)`, "info");

          if (typeof AppCore !== 'undefined' && AppCore.updateTopHeaderClockWeatherUI) {
            AppCore.updateTopHeaderClockWeatherUI();
          }
          resolve(true);
        },
        async () => {
          await this._applyHomeFallback();
          if (typeof AppCore !== 'undefined' && AppCore.updateTopHeaderClockWeatherUI) {
            AppCore.updateTopHeaderClockWeatherUI();
          }
          resolve(false);
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 10000 }
      );
    });
  },

  _calculateSpeedAndTransit(pos) {
    const now = Date.now();
    let speed = pos.coords.speed;

    if (speed !== null && !isNaN(speed) && speed >= 0) {
      this.speedKmh = speed * 3.6;
    } else if (this.lastPosLat !== null && this.lastPosLon !== null && this.lastPosTime > 0) {
      const elapsedSec = (now - this.lastPosTime) / 1000;
      if (elapsedSec >= 5 && elapsedSec <= 600) {
        const distM = this.calcDistanceMeters(this.lastPosLat, this.lastPosLon, this.lat, this.lon);
        this.speedKmh = (distM / elapsedSec) * 3.6;
      } else {
        this.speedKmh = 0;
      }
    } else {
      this.speedKmh = 0;
    }

    this.lastPosLat = this.lat;
    this.lastPosLon = this.lon;
    this.lastPosTime = now;

    this.isMovingFast = (this.speedKmh >= 15.0);
  },

  _checkLocationSensors() {
    if (this.homeLat !== null && this.homeLon !== null && this.lat !== null && this.lon !== null) {
      const distHome = this.calcDistanceMeters(this.lat, this.lon, this.homeLat, this.homeLon);
      this.isAtHome = (distHome <= 150);
    } else {
      this.isAtHome = true;
    }

    if (this.workLat !== null && this.workLon !== null && this.lat !== null && this.lon !== null && !this.isAtHome) {
      const distWork = this.calcDistanceMeters(this.lat, this.lon, this.workLat, this.workLon);
      this.isAtWork = (distWork <= 200);
    } else {
      this.isAtWork = false;
    }
  },

  async _applyHomeFallback() {
    this._loadCoordsFromStorage();
    this.lat = this.homeLat;
    this.lon = this.homeLon;
    this.isAtHome = true;
    this.isAtWork = false;
    this.isMovingFast = false;
    this.speedKmh = 0;
    await this._reverseGeocode(this.lat, this.lon);
    await this._fetchWeather(this.lat, this.lon);
    if (!this.detailedTownArea || this.detailedTownArea === "東村山市付近") {
      this.detailedTownArea = "東村山市本町付近";
      this.cleanCityOnly = "東村山市";
    }
  },

  async _fetchWeather(lat, lon) {
    try {
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`);
      if (res.ok) {
        const data = await res.json();
        if (data.current_weather) {
          this.temperature = Math.round(data.current_weather.temperature);
          const c = data.current_weather.weathercode || 0;
          this.weather = (c <= 1) ? "快晴" : (c <= 3 ? "くもり" : (c >= 71 ? "雪" : "雨"));
          Logger.log(`[Weather] 🌤️ 天気取得: ${this.weather} (${this.temperature}℃)`, "info");
        }
      }
    } catch(e) {}
  },

  async _reverseGeocode(lat, lon) {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1&accept-language=ja`);
      if (res.ok) {
        const a = (await res.json()).address || {};
        const pref = a.province || a.state || "";
        const city = a.city || a.ward || a.town || a.village || "";
        const sub = a.suburb || a.quarter || a.neighbourhood || a.city_district || "";
        
        this.cleanCityOnly = city ? city.trim() : (pref.includes("東京") ? "東村山市" : "市内");
        this.cityArea = `${pref}${city}`.trim() || "東京都東村山市";
        this.detailedTownArea = sub ? `${this.cleanCityOnly}${sub}付近` : `${this.cleanCityOnly}付近`;
        this.townLevelArea = this.detailedTownArea;
        this.detailedAddress = [pref, city, sub].filter(Boolean).join("") || "東京都東村山市本町";
      }
    } catch(e) {
      this.cleanCityOnly = "東村山市";
      this.detailedTownArea = "東村山市本町付近";
      this.townLevelArea = "東村山市本町付近";
    }
  }
};
window.LocationProvider = LocationProvider;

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

  removePhotoFromDailyPool(lifeDateKey, photoIndex, charId = null) {
    const curId = charId || getCurChar().id;
    const key = this._getDailyPhotosKey(curId, lifeDateKey);
    try {
      let pool = JSON.parse(localStorage.getItem(key) || '[]');
      if (photoIndex < 0 || photoIndex >= pool.length) return false;
      pool.splice(photoIndex, 1);
      localStorage.setItem(key, JSON.stringify(pool));
      return true;
    } catch(e) { return false; }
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

  loadMemories(defaultMemories, charId = null) {
    const key = this._getCharSpecificKey(DATA_KEYS.MEMORIES, charId);
    try {
      const parsed = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch(e) {}
    const cur = charId ? (charId === 'shiro' ? window.Character_Shiro : window.Character_Kuro) : getCurChar();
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
    const cur = charId ? (charId === 'shiro' ? window.Character_Shiro : window.Character_Kuro) : getCurChar();

    let cleanContent = entryText.replace(/https?:\/\/[^\s]+/gi, '');
    cleanContent = cur.cleanEnding ? cur.cleanEnding(cleanContent) : cleanContent;
    cleanContent = TextFormatter.formatDisplayText(cleanContent);

    let extractedComment = commentText;
    const match = cleanContent.match(/(?:【?(?:クロ|ホウ博士|シロ)の(?:ひとこと|一言|メッセージ)[:：]?】?|🐾\s*クロのひとこと[:：]?|クロのひとこと[:：]?|ホウ博士のひとこと[:：]?|🦉\s*ホウ博士のひとこと[:：]?)\s*([^\n]+)/);
    if (match) {
      if (!extractedComment) extractedComment = match[1].trim();
      cleanContent = cleanContent.replace(/(?:【?(?:クロ|ホウ博士|シロ)の(?:ひとこと|一言|メッセージ)[:：]?】?|🐾\s*クロのひとこと[:：]?|クロのひとこと[:：]?|ホウ博士のひとこと[:：]?|🦉\s*ホウ博士のひとこと[:：]?)\s*[^\n]+$/, '').trim();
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
      : "今日はおやびんと写真を見せ合って楽しかったニャン♪";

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
        if (k.startsWith('kuro_daily_photos_') && !k.includes('_shiro_')) {
          try { charDailyPhotos[k] = JSON.parse(localStorage.getItem(k)); } catch(e) {}
        }
        if (k.startsWith('kuro_daily_logs_') && !k.includes('_shiro_')) {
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

    const curVer = (typeof VersionManager !== 'undefined') ? VersionManager.current : "v1.6.4";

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
        if (targetCharId === 'kuro' && k.includes('_shiro_')) continue;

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
        if (targetCharId === 'kuro' && k.includes('_shiro_')) continue;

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

// 起動時：古い絵日記内写真のプール移行＆直近3日ハイブリッド自動退避
(function() {
  setTimeout(() => {
    try {
      ['kuro', 'shiro'].forEach(charId => {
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
      LocalArchiveDB.sweepOldDataToArchive();
    } catch(e) {}
  }, 1000);
})();
