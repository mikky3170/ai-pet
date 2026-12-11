// [五感・入出力デバイスエンジン] 作業版 Rev.7
/* ==========================================================================
   AIペット 入出力＆ハードウェアデバイスエンジン (io_engine.js)
   - 【責務】音声合成・音声認識・インカメラ・GPS・気象予報・自然息継ぎテキスト整形
   - TextFormatter: 画面表示用漢字仮名文 と VOICEVOX用ひらがな文の分離・正規化
   - AudioSpeechEngine: VOICEVOX再生、Web Speech APIマイク認識、効果音、Watchdog自動蘇生
   - CameraProvider: WebRTCインカメラ無音フレームキャプチャ、ハードウェア排他制御
   - LocationProvider: オンデマンドGPS、気象高精度予報、現在〜夜降水確率、天候推移動的堅牢パーサー
   ========================================================================== */

/* ==========================================================================
   MODULE 0.1: 本質的テキストフォーマッター（表記とよみの明快な分離）
   ========================================================================== */
const TextFormatter = {
  normalizeResponse(rawText) {
    if (!rawText) {
      const cur = getCurChar();
      const ending = cur.id === 'shiro' ? 'ホ！' : (cur.id === 'meechu' ? 'よ♡' : 'ニャン🐾');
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
    t = t.replace(/[（\(][^）\)]+[）\)]/gu, '').trim();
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

    // 波ダッシュ・全角チルダを長音記号「ー」へ正規化（伸びる音の分断・欠落防止）
    t = t.replace(/[〜～]/g, 'ー');

    // 「ちゅ〜る」等の発音最適化（VOICEVOX専用に可愛く自然に伸びる「ちゅーーる」へ変換）
    t = t.replace(/(?:ちゅ[ー]る|チュール)/g, 'ちゅーーる');

    const kanaMatch = t.match(/[\u30a1-\u30f6]/g);
    const hiraMatch = t.match(/[\u3041-\u3096]/g);
    const kanaCount = kanaMatch ? kanaMatch.length : 0;
    const hiraCount = hiraMatch ? hiraMatch.length : 0;

    if (kanaCount >= 8 && hiraCount <= 2) {
      t = t.replace(/[\u30a1-\u30f6]/g, m => String.fromCharCode(m.charCodeAt(0) - 0x60));
    }

    t = t.replace(/[『「【《〈][^『「【《〈』」】》〉（）\(\)]+[（\(]([ぁ-んァ-ヶー\s・\d]+)[）\)][』」】》〉]/gu, ' $1 ');
    t = t.replace(/[『「【《〈][^『「【《〈』」】》〉]+[』」】》〉]\s*[（\(]([ぁ-んァ-ヶー\s・\d]+)[）\)]/gu, ' $1 ');
    t = t.replace(/[A-Za-z0-9ぁ-んァ-ヶ一-龠々ー・×\-\.\s]{2,}\s*[（\(]([ぁ-んァ-ヶー\s・\d]{2,})[）\)]/gu, ' $1 ');
    t = t.replace(/[『』「」【】《》〈〉]/gu, ' ');
    t = t.replace(/\\n/g, '、').replace(/\\"/g, '');

    t = t.replace(/([！!？\?]+)/g, '$1、');
    t = t.replace(/、+/g, '、');

    return t.replace(/\s+/g, ' ').trim();
  },

  toHiraganaOnly(text) {
    if (!text) return "";
    let t = String(text).trim();
    t = t.replace(/[🐾🐱✨❤️💖🎀🎵🐟💡🦉🌰💋]/gu, '').replace(/[、。！？!?\s]/gu, '');
    t = t.replace(/[\u30a1-\u30f6]/g, m => String.fromCharCode(m.charCodeAt(0) - 0x60));
    return t;
  }
};
window.TextFormatter = TextFormatter;

/* ★ アクティブキャラクターの安全動的取得 */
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

var getCurChar = window.getCurChar || function() {
  const activeId = localStorage.getItem('kuro_active_character') || 'kuro';
  if (activeId === 'shiro' && window.Character_Shiro) return window.Character_Shiro;
  if (activeId === 'meechu' && window.Character_Meechu) return window.Character_Meechu;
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
   MODULE 0.2: 診断ロガー ＆ トースト通知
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
   MODULE 0.8: インカメラ無音対面認識＆キャプチャエンジン（CameraProvider）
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
      if (cw >= ch) { cw = Math.round((cw * maxDim) / cw); cw = maxDim; }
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
   MODULE 1: 音声合成＆音声認識エンジン（Watchdog自動蘇生機構搭載）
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

  _startWatchdogWatcher() {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);

    this.watchdogTimer = setInterval(() => {
      const isRunning = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isRunning : true;
      const isInputLocked = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isProcessingInput : false;
      const isThinking = (typeof AppCore !== 'undefined' && AppCore.state) ? AppCore.state.isThinking : false;

      if (!isRunning || this.isSpeechProducing || this.isSpeaking || this.isReadingAloud || this.isActionButtonLocked || isInputLocked || isThinking || this.isExternalHardwareActive || this.isMuted) {
        this.lastSpeechEventTime = Date.now();
        return;
      }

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

    if (typeof StorageManager !== 'undefined') {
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
    const normalizedInput = cleanInput.replace(/[\s、。！？ニャンニャホ🐾🐱✨❤️💖🎀🎵🐟💡🦉🌰💋]/gu, '');
    
    if (normalizedInput.length < 1) return true;
    if (/^(?:おまかせニャ|あそぶニャ|バッチリニャ|はーい|ちょい待ちニャ|すすめるニャ|フン|計算中ホ|任せるが良いホ|ホウ|バッチリホ|うむ)/.test(cleanInput)) return true;
    if (/^(?:だホ|ホ|ホウ|だニャ|ニャン|ニャ|ホな|ホよ)[！!？\?]*$/.test(cleanInput)) return true;

    const now = Date.now();
    const isVeryRecent = (now - this.lastSpeechEndTime) < 2200;

    for (const spoken of this.recentSpokenTexts) {
      if (!spoken) continue;
      const normalizedSpoken = spoken.replace(/[\s、。！？ニャンニャホ🐾🐱✨❤️💖🎀🎵🐟💡🦉🌰💋]/gu, '');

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
    clean = clean.replace(/<[^>]*>/g, '').replace(/[*#_~`🐾🐱✨❤️💖🎀🧠⚡🩺💭🎵🍜🥟📍📰🗺️⭐💥📒📖🌐🔷🔴🌤️🛍️💡🐟📷🏠🔮🦉🌰💋]/gu, '').trim();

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
        if (typeof AppCore !== 'undefined' && AppCore.state && AppCore.state.isRunning && !this.isActionButtonLocked && !AppCore.state.isThinking && !AppCore.state.isExternalHardwareActive) {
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
    readBody = readBody.replace(/(?:【|\n|\s)*(?:🐾|🦉|💋\s*)?(?:クロ|クロちゃん|ホウ博士|シロ|みーちゅ)の(?:ひとこと|一言|ひ言|ひ討|ひと言|メッセージ)[:：]?\s*[\s\S]*$/iu, '').trim();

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
   MODULE 2: オンデマンドGPS ＆ 自宅・会社・移動中速度・気象予報センサー
   ========================================================================== */
const LocationProvider = {
  lat: null, lon: null,
  homeLat: null, homeLon: null,
  workLat: null, workLon: null,
  cityArea: "東村山市", detailedAddress: "東京都東村山市本町付近",
  townLevelArea: "東村山市本町付近", cleanCityOnly: "東村山市", detailedTownArea: "東村山市本町付近",
  nearbySpots: [],
  weather: "くもり",
  currentWeather: "くもり",
  temperature: 10,
  tempMax: 13,
  tempMin: 6,
  precipProb: 20,
  weatherTransition: "終日くもり",
  weatherForecast: "最高13℃ / 最低6℃ / 降水確率20% (終日くもり)",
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
          Logger.log(`[GPS] 📍 測位完了: ${this.detailedTownArea} (${locType}, 速度:${this.speedKmh.toFixed(1)}km/h, 天気:${this.weather} ${this.temperature}℃ 予報:[${this.weatherForecast}])`, "info");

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

  _codeToWeatherName(code) {
    if (code === null || code === undefined || isNaN(code)) return "くもり";
    const c = Number(code);
    if (c === 0) return "快晴";
    if (c === 1) return "晴れ";
    if (c === 2) return "くもり";
    if (c === 3) return "くもり";
    if (c === 45 || c === 48) return "くもり";
    if (c >= 71 && c <= 86) return "雪";
    if (c >= 51 && c <= 67) return "雨";
    if (c >= 80 && c <= 99) return "雨";
    return "くもり";
  },

  _formatLocalYYYYMMDD(d) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  },

  _findArrayByKeywords(obj, kw1, kw2 = null) {
    if (!obj || typeof obj !== 'object') return [];
    for (const key in obj) {
      const lk = key.toLowerCase();
      if (lk.includes(kw1) && (!kw2 || lk.includes(kw2))) {
        if (Array.isArray(obj[key]) && obj[key].length > 0) return obj[key];
      }
    }
    return [];
  },

  async _fetchWeather(lat, lon) {
    try {
      const endpoint = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max&hourly=weathercode,precipitation_probability,temperature_2m&timezone=auto`;
      const res = await fetch(endpoint);
      if (res.ok) {
        const data = await res.json();
        const now = new Date();
        const todayStr = this._formatLocalYYYYMMDD(now);
        const currentHour = now.getHours();

        let currentCode = null;
        if (data.current_weather) {
          if (data.current_weather.temperature !== undefined && data.current_weather.temperature !== null) {
            this.temperature = Math.round(data.current_weather.temperature);
          }
          if (data.current_weather.weathercode !== undefined && data.current_weather.weathercode !== null) {
            currentCode = data.current_weather.weathercode;
          } else if (data.current_weather.weather_code !== undefined && data.current_weather.weather_code !== null) {
            currentCode = data.current_weather.weather_code;
          }
        }

        let targetDailyIdx = 0;
        const dailyTimes = this._findArrayByKeywords(data.daily, 'time');
        if (dailyTimes.length > 0) {
          const foundIdx = dailyTimes.indexOf(todayStr);
          if (foundIdx !== -1) targetDailyIdx = foundIdx;
        }

        const maxArr = this._findArrayByKeywords(data.daily, 'max', 'temp');
        const minArr = this._findArrayByKeywords(data.daily, 'min', 'temp');

        let rawMax = (maxArr.length > targetDailyIdx && maxArr[targetDailyIdx] !== null && maxArr[targetDailyIdx] !== undefined)
          ? maxArr[targetDailyIdx] : null;
        let rawMin = (minArr.length > targetDailyIdx && minArr[targetDailyIdx] !== null && minArr[targetDailyIdx] !== undefined)
          ? minArr[targetDailyIdx] : null;

        const hourlyTimes = this._findArrayByKeywords(data.hourly, 'time');
        const hourlyTemps = this._findArrayByKeywords(data.hourly, 'temp');
        const hourlyPops = this._findArrayByKeywords(data.hourly, 'precip');
        const hourlyCodes = this._findArrayByKeywords(data.hourly, 'code');

        const todayTemps = [];
        const futurePopsToday = [];
        const dayWeatherCodes = [];
        const nightWeatherCodes = [];

        if (hourlyTimes.length > 0) {
          for (let i = 0; i < hourlyTimes.length; i++) {
            const tStr = hourlyTimes[i];
            if (!tStr.startsWith(todayStr)) continue;

            const hourPart = parseInt(tStr.split('T')[1] || "0", 10);

            if (hourlyTemps.length > i && hourlyTemps[i] !== null && hourlyTemps[i] !== undefined) {
              todayTemps.push(hourlyTemps[i]);
            }

            if (currentCode === null && hourPart === currentHour && hourlyCodes.length > i) {
              currentCode = hourlyCodes[i];
            }

            if (hourPart >= currentHour) {
              if (hourlyPops.length > i && hourlyPops[i] !== null && hourlyPops[i] !== undefined) {
                futurePopsToday.push(Math.round(hourlyPops[i]));
              }
            }

            if (hourlyCodes.length > i && hourlyCodes[i] !== null && hourlyCodes[i] !== undefined) {
              if (hourPart >= 6 && hourPart < 18) {
                dayWeatherCodes.push(hourlyCodes[i]);
              } else {
                nightWeatherCodes.push(hourlyCodes[i]);
              }
            }
          }
        }

        if (rawMax === null && todayTemps.length > 0) {
          rawMax = Math.max(...todayTemps);
        }
        if (rawMin === null && todayTemps.length > 0) {
          rawMin = Math.min(...todayTemps);
        }

        if (rawMax !== null) {
          this.tempMax = Math.round(rawMax);
        } else {
          this.tempMax = (this.temperature !== null) ? this.temperature + 3 : 13;
        }

        if (rawMin !== null) {
          this.tempMin = Math.round(rawMin);
        } else {
          this.tempMin = (this.temperature !== null) ? Math.max(0, this.temperature - 4) : 6;
        }

        if (this.tempMax < this.tempMin) {
          const swap = this.tempMax;
          this.tempMax = this.tempMin;
          this.tempMin = swap;
        }

        let remainingMaxPop = 0;
        if (futurePopsToday.length > 0) {
          remainingMaxPop = Math.max(...futurePopsToday);
        } else {
          const dailyPops = this._findArrayByKeywords(data.daily, 'precip');
          if (dailyPops.length > targetDailyIdx && dailyPops[targetDailyIdx] !== null && dailyPops[targetDailyIdx] !== undefined) {
            remainingMaxPop = Math.round(dailyPops[targetDailyIdx]);
          } else {
            remainingMaxPop = 20;
          }
        }

        this.currentWeather = this._codeToWeatherName(currentCode !== null ? currentCode : 2);
        this.weather = this.currentWeather;

        const getMostFrequentCode = (arr) => {
          if (!arr || arr.length === 0) return null;
          const count = {};
          arr.forEach(c => { count[c] = (count[c] || 0) + 1; });
          let best = arr[0], maxC = 0;
          for (const c in count) { if (count[c] > maxC) { maxC = count[c]; best = Number(c); } }
          return best;
        };

        const dayRepCode = getMostFrequentCode(dayWeatherCodes);
        const nightRepCode = getMostFrequentCode(nightWeatherCodes);

        const dayName = (dayRepCode !== null) ? this._codeToWeatherName(dayRepCode) : this.currentWeather;
        const nightName = (nightRepCode !== null) ? this._codeToWeatherName(nightRepCode) : this.currentWeather;

        if (this.currentWeather.includes("晴") && remainingMaxPop > 40) {
          const hasRainInFuture = hourlyTimes.some((tStr, idx) => {
            if (!tStr.startsWith(todayStr)) return false;
            const h = parseInt(tStr.split('T')[1] || "0", 10);
            const c = (hourlyCodes.length > idx) ? hourlyCodes[idx] : 0;
            return h >= currentHour && c >= 50;
          });
          if (!hasRainInFuture) {
            remainingMaxPop = Math.min(30, remainingMaxPop);
          }
        }

        this.precipProb = remainingMaxPop;

        if (dayName === nightName) {
          this.weatherTransition = (dayName === "快晴" || dayName === "晴れ") ? `終日${dayName}` : `終日${dayName}`;
        } else {
          this.weatherTransition = `${dayName}のち${nightName}`;
        }

        this.weatherForecast = `最高${this.tempMax}℃ / 最低${this.tempMin}℃ / 降水確率${this.precipProb}% (${this.weatherTransition})`;
        Logger.log(`[Weather] 🌤️ 天気＆予報取得成功: ${this.weather} (現在:${this.temperature}℃, 予報:${this.weatherForecast})`, "info");
      }
    } catch(e) {
      if (this.tempMax === null) this.tempMax = (this.temperature !== null) ? this.temperature + 3 : 13;
      if (this.tempMin === null) this.tempMin = (this.temperature !== null) ? Math.max(0, this.temperature - 4) : 6;
      if (this.precipProb === null) this.precipProb = 20;
      if (!this.weatherTransition) this.weatherTransition = "終日くもり";
      this.weather = this.weather || "くもり";
      this.currentWeather = this.weather;
      this.weatherForecast = `最高${this.tempMax}℃ / 最低${this.tempMin}℃ / 降水確率${this.precipProb}% (${this.weatherTransition})`;
      Logger.log(`[Weather] ⚠️ 天気取得例外（安全フォールバック適用）: ${e.message}`, "warn");
    }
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