
// [稼働Ver 作業版 Rev.58] 写真ライフサイクル根本治療（アスペクト比完全保持スケーリング・写真化け完全解消・二重物理削除・孤立ゴミクリーンアップ完全連動）
/* ==========================================================================
   AIペット アプリケーションUI ＆ 思考統括司令塔 (app.js)
   - 【純化設計】
     - 外観・描画制御: avatar_renderer.js (CatAvatarRenderer)
     - Gemini AI思考: ai_thought.js (AIThoughtEngine)
     - 五感・入出力: io_engine.js (TextFormatter, AudioSpeechEngine, CameraProvider, LocationProvider)
     - 時間・記憶・退避: storage_engine.js (TimeProvider, LocalArchiveDB, StorageManager)
   - 【責務】中央司令塔（AppCore）
     - アプリ状態遷移・ライフサイクル管理
     - ユーザー入力・音声・カメラ・対面認識・気象服装アドバイス・ゲームディスパッチ
     - 写真撮影・アップロード時のアスペクト比完全保持適正スケーリング（構図崩れ・縦長化デグレード根本解消）
     - 写真Lightbox拡大表示のSSOT直結（他日・他キャラ写真への化け防止恒久保証）
     - 写真削除時の二重物理消去連動（LocalStorage + IndexedDB）＆孤立残骸クリーンアップ
     - おやつ・スキンシップ・挨拶・台詞のキャラクタープラグイン委譲（ポリモーフィズム）
     - パートナー交代引き継ぎバトンタッチセリフ（先行描画＆タイムライン永続化・同居感演出・例外防壁による100%完遂保証）
     - 連続なでなでコンボ判定＆タッチ座標サニタイズ連動エフェクトトリガー
     - 設定モーダルオープン時のスクロールトップ完全リセット
     - 絵日記アルバムスタジオ、お顔帳登録、タイマー、設定モーダル
     - クロちゃん・シロくん・みーちゅの3大キャラクター完全連動
   ========================================================================== */

const AppCore = {
  state: {
    appState: 'HEARING',
    isRunning: true, isThinking: false, isProcessingInput: false, isDiaryProcessing: false,
    isAssistantMode: false, editingMemoryIdx: null, activeAdjustTab: 'idle', snackCount: 0,
    timerId: null, timerSeconds: 0, timerLabel: "", isTimerPaused: false, isTimerCompleted: false,
    chimeTimerId: null,
    wakeLockSentinel: null, isLandscape: false,
    isCalibratingEyelid: false,
    studioDateKeys: [], studioCurrentDateIdx: 0, isDiaryReading: false, isFinalizingDiary: false,
    idleSoliloquyTimer: null, lastActivityTime: Date.now(), lastCheckedLifeLogKey: null,
    lastUserTalkTime: Date.now(),
    isShiritoriActive: false,
    recentSoliloquyHistory: [],
    bgLocationTimer: null,
    chatResizeObserver: null,
    activeFaceRelation: 'family',
    currentFaceRegPhoto: null,
    studioActiveTab: 'diary',
    strokeCombo: 0,
    lastStrokeTime: 0
  },

  audio: null,
  ai: null,
  avatar: null,
  memories: [],
  todayLogs: [],

  transitionTo(nextState, customText = null) {
    if (!this.state.isRunning && nextState !== 'PAUSED') {
      nextState = 'PAUSED';
    }

    this.state.appState = nextState;
    const cur = getCurChar();
    const suffix = cur.id === 'shiro' ? 'ホ♪' : (cur.id === 'meechu' ? 'よ♡' : 'ニャ♪');
    const st = document.getElementById('status-text');

    if (st) {
      st.classList.remove('status-hearing', 'status-speaking', 'status-thinking', 'status-sleeping');
    }

    switch (nextState) {
      case 'PAUSED':
        this.state.isThinking = false;
        this.state.isProcessingInput = false;
        if (st) {
          st.classList.add('status-sleeping');
          st.textContent = customText || "💤 すやすやお休み中…";
        }
        break;

      case 'HEARING':
        this.state.isThinking = false;
        this.state.isProcessingInput = false;
        if (st) {
          st.classList.add('status-hearing');
          st.textContent = customText || (cur.id === 'meechu' ? `👂 聴いとるよ♡` : `👂 聴いてる${suffix}`);
        }
        break;

      case 'THINKING':
        this.state.isThinking = true;
        if (st) {
          st.classList.add('status-thinking');
          st.textContent = customText || (cur.id === 'shiro' ? "💭 計算中ホ…" : (cur.id === 'meechu' ? "💭 考えよるよ…♡" : "💭 考え中ニャ…"));
        }
        break;

      case 'SPEAKING':
        this.state.isThinking = false;
        if (st) {
          st.classList.add('status-speaking');
          st.textContent = customText || (cur.id === 'meechu' ? "🗣️ お話しよるよ♡" : "🗣️ お話し中♪");
        }
        break;
    }
  },

  setStatus(state, customText = null) {
    const map = { 'hearing': 'HEARING', 'speaking': 'SPEAKING', 'thinking': 'THINKING', 'sleeping': 'PAUSED' };
    this.transitionTo(map[state] || 'HEARING', customText);
  },

  getSpeakerId() {
    const cur = getCurChar();
    const charSpecific = localStorage.getItem(`kuro_voice_speaker_id_${cur.id}`);
    if (charSpecific !== null && charSpecific !== "") return parseInt(charSpecific, 10);
    const legacy = localStorage.getItem('kuro_voice_speaker_id');
    if (legacy !== null && legacy !== "") return parseInt(legacy, 10);
    return parseInt(String(cur.defaultSpeakerId || 10), 10);
  },

  getTimerSound() { return localStorage.getItem('kuro_timer_sound') || 'bell'; },

  getCurEnding(kuroEnding = "ニャ！", shiroEnding = "ホ！", meechuEnding = "よ♡") {
    const cur = getCurChar();
    if (cur.id === 'shiro') return shiroEnding;
    if (cur.id === 'meechu') return meechuEnding;
    return kuroEnding;
  },

  applyTheme(theme) {
    const validThemes = ['normal', 'dark', 'mint', 'pop'];
    const chosen = validThemes.includes(theme) ? theme : 'normal';
    document.documentElement.setAttribute('data-theme', chosen);
    localStorage.setItem('kuro_theme', chosen);

    document.querySelectorAll('.theme-card-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.themeVal === chosen);
    });
  },

  _updateMuteUI() {
    const btn = document.getElementById('top-mute-btn');
    const icon = document.getElementById('mute-btn-icon');
    if (!btn || !icon || !this.audio) return;
    const isMuted = this.audio.isMuted;
    btn.classList.toggle('is-muted', isMuted);
    icon.textContent = isMuted ? '🔇' : '🔊';
    btn.title = isMuted ? "マナーモード（消音中・文字のみ）" : "音声出力中（VOICEVOX）";
  },

  switchActiveCharacter(charId) {
    if (charId !== 'kuro' && charId !== 'shiro' && charId !== 'meechu') return;
    const prevChar = getCurChar();
    const prevCharId = prevChar ? prevChar.id : null;

    if (prevCharId === charId) return;

    localStorage.setItem('kuro_active_character', charId);
    const cur = getCurChar();

    try {
      const existingVoice = localStorage.getItem(`kuro_voice_speaker_id_${cur.id}`);
      if (!existingVoice) {
        localStorage.setItem(`kuro_voice_speaker_id_${cur.id}`, String(cur.defaultSpeakerId || 10));
      }
      localStorage.setItem('kuro_voice_speaker_id', localStorage.getItem(`kuro_voice_speaker_id_${cur.id}`));
    } catch (err) {
      if (typeof Logger !== 'undefined' && Logger.log) Logger.log(`[CharSwitch] 音声設定更新エラー: ${err.message}`, "warn");
    }

    if (this.avatar) {
      try {
        this.avatar.updateCharacterClass();
        this.avatar.refreshAvatarImages();
        this.avatar._injectVectorAvatar();
        this.avatar.glassesCoords = StorageManager.loadGlassesCoords();
        this.avatar.eyelidCoords = StorageManager.loadEyelidCoords();
        this.avatar._renderAllAccessories();
        this.avatar.applyAllFramesTransform();
        this.avatar.applyEyelidTransforms();
        this.avatar.applyMode(this.avatar.mode);
      } catch (err) {
        if (typeof Logger !== 'undefined' && Logger.log) Logger.log(`[CharSwitch] アバター描画更新エラー: ${err.message}`, "warn");
      }
    }

    try {
      this.memories = StorageManager.loadMemories(cur.defaultMemories, cur.id);
      this._renderMemories();
      this._renderFaceDirectoryUI();
      this._restoreTimelineHistory();
      this._updateStorageMonitorUI();
      this._updateCharacterUI();
      this._syncEyelidInputsToActiveChar();
      this._updateMuteUI();
    } catch (err) {
      if (typeof Logger !== 'undefined' && Logger.log) Logger.log(`[CharSwitch] UI状態同期エラー: ${err.message}`, "warn");
    }

    let welcomeMsg = "";
    try {
      if (prevCharId && cur.handoffGreetings && cur.handoffGreetings[prevCharId]) {
        welcomeMsg = cur.handoffGreetings[prevCharId];
      } else {
        welcomeMsg = cur.partnerGreeting || (charId === 'shiro'
          ? "フン、ボクの出番ホな！よろしく頼むホ、助手！🦉"
          : (charId === 'meechu'
              ? "ミッキーさん、うちはみーちゅよ♡ 今日もよろしくねぇ🐾"
              : "おやびん、わたしはクロだニャン♪ 今日もよろしくニャ！🐾"));
      }
    } catch (err) {
      welcomeMsg = (charId === 'shiro' ? "フン、ボクの出番ホな！よろしく頼むホ、助手！🦉" : (charId === 'meechu' ? "ミッキーさん、うちはみーちゅよ♡ 今日もよろしくねぇ🐾" : "おやびん、わたしはクロだニャン♪ 今日もよろしくニャ！🐾"));
    }

    this.renderBubble('model', welcomeMsg);
    StorageManager.appendChatLog('model', welcomeMsg);

    this.audio.speak(welcomeMsg, null, null, null, null, welcomeMsg);
    const switchToast = charId === 'shiro'
      ? "パートナーを【ホウ博士】に切り替えたホ！"
      : (charId === 'meechu'
          ? "パートナーを【みーちゅ】に切り替えたよ♡"
          : "パートナーを【クロちゃん】に切り替えたニャン♪");
    Toast.show(switchToast, "success", 3000);
  },

  _updateCharacterUI() {
    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');
    const isMeechu = (cur.id === 'meechu');

    const snackIcon = document.getElementById('snack-btn-icon');
    const snackTxt = document.getElementById('snack-btn-text');
    if (snackIcon) snackIcon.textContent = cur.snackIcon || (isShiro ? '🌰' : '🐟');
    if (snackTxt) snackTxt.textContent = cur.snackName || (isShiro ? '木の実' : 'ちゅ〜る');

    const verTag = document.getElementById('app-footer-version-tag');
    const curVer = (typeof VersionManager !== 'undefined') ? VersionManager.current : "";
    if (verTag) {
      if (isShiro) verTag.textContent = `🦉 シロくん（ホウ博士） ${curVer}`;
      else if (isMeechu) verTag.textContent = `💋 みーちゅ ${curVer}`;
      else verTag.textContent = `🐾 クロちゃん ${curVer}`;
    }

    const studioTitle = document.getElementById('studio-top-title-text');
    if (studioTitle) {
      if (isShiro) studioTitle.textContent = 'ホウ博士の研究観察日誌';
      else if (isMeechu) studioTitle.textContent = 'みーちゅの艶やか絵日記帳';
      else studioTitle.textContent = 'クロの思い出絵日記アルバム';
    }

    const adjTitle = document.getElementById('adjust-modal-title');
    if (adjTitle) {
      if (isShiro) adjTitle.textContent = '🎓 写真ごとの博士帽位置を微調整';
      else if (isMeechu) adjTitle.textContent = '👓 写真ごとのメガネ・ベレー帽位置を微調整';
      else adjTitle.textContent = '👓 写真ごとのメガネ・帽子位置を微調整';
    }

    const accFormGroup = document.getElementById('acc-style-form-group');
    if (accFormGroup) accFormGroup.style.display = isShiro ? 'none' : 'block';

    const chatInput = document.getElementById('chat-text-input');
    if (chatInput) {
      if (isShiro) chatInput.placeholder = "文字で指示するホ…（Enterで送信）";
      else if (isMeechu) chatInput.placeholder = "文字でお話しするね…（Enterで送信）";
      else chatInput.placeholder = "文字でお話しするニャ…（Enterで送信）";
    }

    const faceRegTitle = document.getElementById('face-reg-title');
    if (faceRegTitle) {
      if (isShiro) faceRegTitle.textContent = '👤 お顔を覚えるホ！';
      else if (isMeechu) faceRegTitle.textContent = '👤 お顔を覚えるよ！';
      else faceRegTitle.textContent = '👤 お顔を覚えるニャ！';
    }

    document.querySelectorAll('#character-selector-segment-group .segment-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.charId === cur.id);
    });

    this._updateModeUI(false);
    this._updateMuteUI();
  },

  _syncEyelidInputsToActiveChar() {
    const cur = getCurChar();
    const c = StorageManager.loadEyelidCoords() || cur.defaultEyelidCoords || { y: 172, x: 0, gap: 28, size: 16, rotate: 0 };
    const setVal = (id, val) => {
      const inp = document.getElementById(id);
      const disp = document.getElementById(`${id}-val`);
      if (inp) inp.value = val !== undefined ? val : 0;
      if (disp) disp.textContent = (id === 'adj-eyelid-rotate') ? `${val !== undefined ? val : 0}°` : (val !== undefined ? val : 0);
    };
    setVal('adj-eyelid-y', c.y);
    setVal('adj-eyelid-x', c.x);
    setVal('adj-eyelid-gap', c.gap);
    setVal('adj-eyelid-size', c.size);
    setVal('adj-eyelid-rotate', c.rotate !== undefined ? c.rotate : (cur.id === 'shiro' ? 8 : 0));

    const btnSaveEyelid = document.getElementById('btn-save-eyelid-settings');
    if (btnSaveEyelid) {
      if (cur.id === 'shiro') btnSaveEyelid.textContent = "👁️ ホウ博士のまぶた位置・傾きを保存するホ！";
      else if (cur.id === 'meechu') btnSaveEyelid.textContent = "👁️ みーちゅのまぶた位置・傾きを保存するよ！";
      else btnSaveEyelid.textContent = "👁️ クロちゃんのまぶた位置・傾きを保存するニャ！";
    }
  },

  updateTopHeaderClockWeatherUI() {
    const cur = TimeProvider.getCurrentInfo();
    const dtEl = document.getElementById('clock-display-datetime');
    if (dtEl) dtEl.textContent = cur.topDateDisplay;

    const weatherEl = document.getElementById('clock-display-weather');
    if (weatherEl) {
      const wIcon = LocationProvider.weather === '快晴' ? '☀️' : (LocationProvider.weather === 'くもり' ? '☁️' : (LocationProvider.weather === '雨' ? '🌧️' : '🌤️'));
      weatherEl.textContent = `${wIcon} ${LocationProvider.temperature}℃`;
    }

    const locEl = document.getElementById('clock-display-location');
    if (locEl) {
      let locTag = LocationProvider.cleanCityOnly || "東村山市";
      if (LocationProvider.isMovingFast) locTag = `🚆 移動中`;
      else if (LocationProvider.isAtWork) locTag = `🏢 会社`;
      locEl.textContent = locTag;
    }
  },

  _startBackgroundLocationWatcher() {
    if (this.state.bgLocationTimer) clearInterval(this.state.bgLocationTimer);

    const runCheck = async () => {
      if (document.visibilityState !== 'visible' && !this.state.isRunning) return;
      try {
        await LocationProvider.fetchLocationOnDemand(false);
      } catch(e) {}
    };

    this.state.bgLocationTimer = setInterval(runCheck, 100000);
  },

  async init() {
    this.audio = new AudioSpeechEngine();
    this.ai = new AIThoughtEngine();
    this.avatar = new CatAvatarRenderer();
    this.memories = StorageManager.loadMemories(getCurChar().defaultMemories);
    this.todayLogs = StorageManager.loadRecentTimelineLogs();
    this.state.isAssistantMode = localStorage.getItem('kuro_mode') === 'assistant';

    this._updateCharacterUI();
    this._setupAudioCallbacks();

    const savedTheme = localStorage.getItem('kuro_theme') || 'normal';
    this.applyTheme(savedTheme);

    this._bindUI();
    this._bindFullscreenUI();
    this._bindCustomSettingsUI();
    this._bindKitchenTimerWidgetUI();
    this._bindGlassesAdjusterUI();
    this._bindEyelidSettingsUI();
    this._bindBookStudioUI();
    this._bindPhotoLightboxUI();
    this._bindPhotoUploadUI();
    this._bindFaceRegisterUI();
    this._bindOrientationWatcher();
    this._bindChatResizeObserver();
    this._bindScrollToBottomUI();
    this._bindDeviceWakeWatcher();
    this._bindChatTextInputUI();

    this._renderMemories();
    this._renderFaceDirectoryUI();
    this._restoreTimelineHistory();
    this._updateStorageMonitorUI();
    this._syncEyelidInputsToActiveChar();
    this._updateMuteUI();

    if (typeof VersionManager !== 'undefined') VersionManager.applyToDOM();

    const initialInfo = TimeProvider.getCurrentInfo();
    this.state.lastCheckedLifeLogKey = initialInfo.lifeLogKey;
    this.updateTopHeaderClockWeatherUI();

    setInterval(() => {
      const cur = TimeProvider.getCurrentInfo();
      this.updateTopHeaderClockWeatherUI();

      if (this.state.lastCheckedLifeLogKey && cur.lifeLogKey !== this.state.lastCheckedLifeLogKey) {
        this.state.lastCheckedLifeLogKey = cur.lifeLogKey;
        this.checkAndFinalizeYesterdayDiary();
      }
    }, 1000);

    LocationProvider.initWatcher();
    this._startBackgroundLocationWatcher();
    this.checkAndFinalizeYesterdayDiary();
    this._startIdleSoliloquyWatcher();

    setTimeout(() => {
      if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) {
        this.transitionTo('HEARING');
        this.audio.startListening();
      }
    }, 500);
    Logger.log(`[AppCore] システム稼働！パートナー: ${getCurChar().name}`, "success");
  },

  _bindFullscreenUI() {
    const fsBtn = document.getElementById('top-fullscreen-btn');
    const fsIcon = document.getElementById('fullscreen-btn-icon');
    if (!fsBtn || !fsIcon) return;

    const updateFullscreenStateUI = () => {
      const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);
      fsBtn.classList.toggle('is-fullscreen', isFs);
      fsIcon.textContent = isFs ? '🗗' : '⛶';
      fsBtn.title = isFs ? "全画面を解除" : "全画面表示にする";
    };

    fsBtn.addEventListener('click', () => {
      this.resetActivityTimer();
      const doc = document;
      const docEl = document.documentElement;

      const isFs = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement);

      if (!isFs) {
        const req = docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.mozRequestFullScreen || docEl.msRequestFullscreen;
        if (req) {
          req.call(docEl).then(() => {
            updateFullscreenStateUI();
          }).catch(err => {
            Logger.log(`[Fullscreen] 全画面リクエスト制限: ${err.message}`, "warn");
            Toast.show("iPhoneではSafariの共有メニューから「ホーム画面に追加」で全画面アプリとして使えます📱", "info", 4500);
          });
        } else {
          Toast.show("iPhoneではSafariの共有メニューから「ホーム画面に追加」で全画面アプリとして使えます📱", "info", 4500);
        }
      } else {
        const exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen || doc.msExitFullscreen;
        if (exit) {
          exit.call(doc).then(() => {
            updateFullscreenStateUI();
          }).catch(() => {});
        }
      }
    });

    ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(evt => {
      document.addEventListener(evt, updateFullscreenStateUI, { passive: true });
    });
  },

  _bindChatTextInputUI() {
    const petContainer = document.getElementById('pet-container');
    const openBtn = document.getElementById('btn-open-text-input');
    const closeBtn = document.getElementById('btn-close-text-input');
    const inputEl = document.getElementById('chat-text-input');
    const sendBtn = document.getElementById('chat-text-send-btn');
    if (!petContainer || !openBtn || !closeBtn || !inputEl || !sendBtn) return;

    openBtn.addEventListener('click', () => {
      this.resetActivityTimer();
      this.audio.stopListening();
      petContainer.classList.add('is-text-input-open');
      this._scrollToLatest(true);
      setTimeout(() => {
        inputEl.focus();
        this.audio.stopListening();
      }, 50);
    });

    inputEl.addEventListener('focus', () => {
      this.audio.stopListening();
    });

    const closeTray = () => {
      petContainer.classList.remove('is-text-input-open');
      inputEl.blur();
      if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) {
        this.transitionTo('HEARING');
        this.audio.startListening();
      }
    };
    closeBtn.addEventListener('click', closeTray);

    const doSubmit = () => {
      const text = inputEl.value.trim();
      if (!text) return;
      if (this.state.isProcessingInput || this.audio.isSpeechProducing) {
        const waitHint = getCurChar().id === 'meechu' ? "いま考えよるけん…ちょっと待ってね♡" : "いま考え中ニャ…ちょっと待ってニャ！";
        Toast.show(waitHint, "info", 1500);
        return;
      }
      this.resetActivityTimer();
      inputEl.value = '';

      petContainer.classList.remove('is-text-input-open');
      inputEl.blur();

      this.audio.stopListening();
      this.state.isProcessingInput = true;

      this.renderBubble('user', text);
      this.handleUserInput(text);

      this._scrollToLatest(true);
    };

    sendBtn.addEventListener('click', () => doSubmit());
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        doSubmit();
      }
    });
  },

  _bindDeviceWakeWatcher() {
    let wakeDebounceTimer = null;
    const handleWake = () => {
      if (document.visibilityState === 'visible') {
        if (wakeDebounceTimer) clearTimeout(wakeDebounceTimer);
        wakeDebounceTimer = setTimeout(async () => {
          this.updateTopHeaderClockWeatherUI();
          this.checkAndFinalizeYesterdayDiary();
          LocationProvider.fetchLocationOnDemand(false);

          const now = Date.now();
          const idleElapsed = now - this.state.lastActivityTime;
          if (idleElapsed > 1800000 && this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isSpeaking) {
            this.resetActivityTimer();
            const snap = await CameraProvider.captureSnapshotSilent(320, 0.6);
            if (snap) {
              const cur = getCurChar();
              let peekPrompt = "（インカメラでおやびんの顔が見えた瞬間の第一声として）あ！おやびんのお顔見えたニャ！おかえりニャン♡🐾";
              if (cur.id === 'shiro') {
                peekPrompt = "（インカメラで助手の顔が見えた瞬間の第一声として）助手よ、戻ったホな！待っていたホ！🦉";
              } else if (cur.id === 'meechu') {
                peekPrompt = "（インカメラで顔が見えた瞬間の第一声として）あ…お顔が見えて安心したよ♡ 待っとったよ♡🐾";
              }
              this.executeThought(peekPrompt, snap, true, true);
            }
          }
        }, 300);
      }
    };
    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('pageshow', handleWake);
  },

  _updateStorageMonitorUI() {
    const u = StorageManager.getStorageUsage();
    const usageEl = document.getElementById('storage-usage-text');
    const percentEl = document.getElementById('storage-percent-text');
    const statusPill = document.getElementById('storage-status-pill');

    if (usageEl) usageEl.textContent = `${u.usedMB.toFixed(2)} MB / ${u.limitMB.toFixed(2)} MB`;
    if (percentEl) percentEl.textContent = `${u.percent}%`;
    document.getElementById('bar-seg-photo')?.setAttribute('style', `width:${u.photoPct}%;`);
    document.getElementById('bar-seg-chat')?.setAttribute('style', `width:${u.chatPct}%;`);
    document.getElementById('bar-seg-meta')?.setAttribute('style', `width:${u.metaPct}%;`);

    const pillPhoto = document.getElementById('pill-photo-usage');
    const pillChat = document.getElementById('pill-chat-usage');
    const pillMeta = document.getElementById('pill-meta-usage');
    if (pillPhoto) pillPhoto.textContent = `📷 写真: ${u.photoMB.toFixed(2)} MB`;
    if (pillChat) pillChat.textContent = `💬 会話: ${u.chatMB.toFixed(2)} MB`;
    if (pillMeta) pillMeta.textContent = `📝 記憶設定: ${u.metaMB.toFixed(2)} MB`;

    if (statusPill) {
      const cur = getCurChar();
      let okTxt = "快適ニャ🐾";
      if (cur.id === 'shiro') okTxt = "快適だホ！";
      else if (cur.id === 'meechu') okTxt = "快適よ♡";

      statusPill.textContent = u.isDanger ? "⚠️ 残りわずか" : (u.isWarning ? "⚠️ 容量注意" : okTxt);
      statusPill.style.color = u.isDanger ? "#dc2626" : (u.isWarning ? "#d97706" : "#15803d");
    }
  },

  _scrollToLatest(smooth = true) {
    const box = document.getElementById('chat-timeline');
    if (!box) return;

    requestAnimationFrame(() => {
      try {
        if (box.lastElementChild) {
          box.lastElementChild.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' });
        } else {
          box.scrollTo({ top: box.scrollHeight + 140, behavior: smooth ? 'smooth' : 'auto' });
        }
      } catch(e) {
        box.scrollTop = box.scrollHeight + 140;
      }
    });
  },

  _bindChatResizeObserver() {
    const box = document.getElementById('chat-timeline');
    if (!box || !('ResizeObserver' in window)) return;

    if (this.state.chatResizeObserver) {
      this.state.chatResizeObserver.disconnect();
    }

    let isFirstObserve = true;
    this.state.chatResizeObserver = new ResizeObserver(() => {
      if (isFirstObserve) {
        isFirstObserve = false;
        return;
      }
      const distFromBottom = box.scrollHeight - (box.scrollTop + box.clientHeight);
      if (distFromBottom < 160) {
        this._scrollToLatest(false);
      }
    });

    this.state.chatResizeObserver.observe(box);
  },

  _bindScrollToBottomUI() {
    const box = document.getElementById('chat-timeline');
    const btn = document.getElementById('btn-scroll-bottom');
    if (!box || !btn) return;

    box.addEventListener('scroll', () => {
      btn.classList.toggle('is-visible', (box.scrollHeight - (box.scrollTop + box.clientHeight)) > 110);
    }, { passive: true });

    btn.onclick = () => {
      this.resetActivityTimer();
      this.audio.playEffect('aizuchi');
      this._scrollToLatest(true);
      btn.classList.remove('is-visible');
    };
  },

  _bindOrientationWatcher() {
    const checkOrientation = () => {
      const isLandscape = window.innerWidth > window.innerHeight;
      if (isLandscape !== this.state.isLandscape) {
        this.state.isLandscape = isLandscape;
        if (this.avatar) this.avatar.triggerFlipLanding();
        this.audio.playEffect('purr');
      }
    };
    window.addEventListener('resize', checkOrientation, { passive: true });
    this.state.isLandscape = (window.innerWidth > window.innerHeight);
  },

  _bindFaceRegisterUI() {
    const modal = document.getElementById('face-register-modal');
    const openBtn = document.getElementById('btn-open-add-face-modal');
    const closeBtn = document.getElementById('btn-close-face-reg');
    const cancelBtn = document.getElementById('btn-cancel-face-reg');
    const snapBtn = document.getElementById('btn-snap-face-now');
    const retakeBtn = document.getElementById('btn-retake-face-now');
    const albumBtn = document.getElementById('btn-choose-face-album');
    const albumInput = document.getElementById('face-album-input');
    const saveBtn = document.getElementById('btn-save-face-reg');
    const videoEl = document.getElementById('face-reg-video');
    const previewImg = document.getElementById('face-reg-snap-preview');
    const hintEl = document.getElementById('face-finder-hint');

    const openModal = async () => {
      this.resetActivityTimer();
      this.audio.stopListening();
      this.state.currentFaceRegPhoto = null;
      document.getElementById('face-reg-name').value = '';
      document.getElementById('face-reg-note').value = '';
      this.state.activeFaceRelation = 'family';

      const faceWin = document.querySelector('.face-reg-window');
      if (faceWin) faceWin.scrollTop = 0;

      document.querySelectorAll('#face-relation-segment-group .segment-btn').forEach(b => {
        b.classList.toggle('is-active', b.dataset.relation === 'family');
      });

      if (previewImg) previewImg.style.display = 'none';
      if (videoEl) videoEl.style.display = 'block';
      if (snapBtn) snapBtn.style.display = 'inline-block';
      if (retakeBtn) retakeBtn.style.display = 'none';
      if (hintEl) hintEl.textContent = "丸の中にお顔を合わせてね♪";

      modal?.classList.add('is-open');

      try {
        await CameraProvider.startStream(videoEl);
      } catch(err) {
        Toast.show("カメラの起動が許可されていません", "error");
      }
    };

    const closeModal = () => {
      CameraProvider.stopStream(videoEl);
      modal?.classList.remove('is-open');
      if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) {
        this.transitionTo('HEARING');
        this.audio.startListening();
      }
    };

    openBtn?.addEventListener('click', openModal);
    closeBtn?.addEventListener('click', closeModal);
    cancelBtn?.addEventListener('click', closeModal);

    document.querySelectorAll('#face-relation-segment-group .segment-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#face-relation-segment-group .segment-btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        this.state.activeFaceRelation = btn.dataset.relation;
        this.audio.playEffect('aizuchi');
      });
    });

    snapBtn?.addEventListener('click', () => {
      if (!videoEl) return;
      const snapData = CameraProvider.captureFrameFromVideo(videoEl, 320, 0.65);
      if (snapData) {
        this.state.currentFaceRegPhoto = snapData;
        if (previewImg) {
          previewImg.src = snapData;
          previewImg.style.display = 'block';
        }
        if (videoEl) videoEl.style.display = 'none';
        CameraProvider.stopStream(videoEl);

        snapBtn.style.display = 'none';
        if (retakeBtn) retakeBtn.style.display = 'inline-block';
        if (hintEl) hintEl.textContent = "バッチリ撮れたよ！✨";
        this.audio.playEffect('purr');
      }
    });

    retakeBtn?.addEventListener('click', async () => {
      this.state.currentFaceRegPhoto = null;
      if (previewImg) previewImg.style.display = 'none';
      if (videoEl) videoEl.style.display = 'block';
      snapBtn.style.display = 'inline-block';
      retakeBtn.style.display = 'none';
      if (hintEl) hintEl.textContent = "丸の中にお顔を合わせてね♪";

      try {
        await CameraProvider.startStream(videoEl);
      } catch(e) {}
    });

    albumBtn?.addEventListener('click', () => albumInput?.click());
    albumInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (evt) => {
        const base64 = evt.target.result;
        this.state.currentFaceRegPhoto = base64;
        if (previewImg) {
          previewImg.src = base64;
          previewImg.style.display = 'block';
        }
        if (videoEl) videoEl.style.display = 'none';
        CameraProvider.stopStream(videoEl);

        if (snapBtn) snapBtn.style.display = 'none';
        if (retakeBtn) retakeBtn.style.display = 'inline-block';
        if (hintEl) hintEl.textContent = "写真を選択したよ！✨";
        this.audio.playEffect('purr');
      };
      reader.readAsDataURL(file);
      albumInput.value = '';
    });

    saveBtn?.addEventListener('click', async () => {
      const name = document.getElementById('face-reg-name')?.value.trim();
      const note = document.getElementById('face-reg-note')?.value.trim();
      const relation = this.state.activeFaceRelation || 'family';

      if (!name) {
        Toast.show("お名前を入力してください", "error");
        return;
      }
      if (!this.state.currentFaceRegPhoto) {
        Toast.show("お顔を撮影するか写真を選んでください", "error");
        return;
      }

      const cur = getCurChar();
      await StorageManager.addFaceEntry(name, relation, note, this.state.currentFaceRegPhoto, cur.id);
      this._renderFaceDirectoryUI();
      this._updateStorageMonitorUI();
      closeModal();

      const relationName = { family: '家族', friend: 'お友達', colleague: '同僚' }[relation];
      let saveAck = `【${relationName}】の${name}のお顔をしっかり覚えたニャン！🐾✨`;
      if (cur.id === 'shiro') {
        saveAck = `【${relationName}】の${name}殿の顔特徴を記憶回路に登録したホ！🦉✨`;
      } else if (cur.id === 'meechu') {
        saveAck = `【${relationName}】の${name}さんのお顔、うちがしっかり覚えたよ♡🐾✨`;
      }

      Toast.show(saveAck, "success", 3500);
      const voiceAck = cur.id === 'shiro' ? "バッチリホ！🦉" : (cur.id === 'meechu' ? "バッチリ覚えたよ♡🐾" : "バッチリ覚えたニャ！🐾");
      this.triggerActionVoice(voiceAck, `👤 ${name}を覚えたよ！`);
    });
  },

  _renderFaceDirectoryUI() {
    const container = document.getElementById('face-card-grid-container');
    if (!container) return;
    const cur = getCurChar();
    const list = StorageManager.loadFaceDirectory(cur.id);

    if (list.length === 0) {
      container.innerHTML = `
        <div style="grid-column: 1 / -1; padding: 14px; text-align: center; color: #94a3b8; font-size: 11.5px; font-weight: 700;">
          まだ登録されたお顔がありません🐾<br>
          上の「➕ 新しいお顔を覚える」から、ご家族・お友達・同僚のお顔を登録してね！
        </div>
      `;
      return;
    }

    const relationMap = {
      family: { label: '🏠 家族', cls: 'badge-family' },
      friend: { label: '🌸 お友達', cls: 'badge-friend' },
      colleague: { label: '🏢 同僚', cls: 'badge-colleague' }
    };

    container.innerHTML = list.map(item => {
      const relInfo = relationMap[item.relation] || relationMap.family;
      const photoSrc = item.photo || 'idle.png';
      return `
        <div class="face-entry-card" data-id="${item.id}">
          <button type="button" class="btn-del-face" data-del-id="${item.id}" title="削除">✕</button>
          <img src="${photoSrc}" class="face-entry-thumb" alt="${item.name}">
          <div class="face-entry-name">${item.name}</div>
          <span class="face-entry-badge ${relInfo.cls}">${relInfo.label}</span>
          ${item.note ? `<div class="face-entry-note" title="${item.note}">${item.note}</div>` : ''}
        </div>
      `;
    }).join('');

    container.querySelectorAll('.btn-del-face').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const delId = btn.dataset.delId;
        const target = list.find(f => f.id === delId);
        if (target && window.confirm(`「${target.name}」のお顔登録を削除しますか？`)) {
          StorageManager.removeFaceEntry(delId, cur.id);
          this._renderFaceDirectoryUI();
          this._updateStorageMonitorUI();
          Toast.show("お顔登録を削除しました", "info");
        }
      });
    });
  },

  _startIdleSoliloquyWatcher() {
    if (this.state.idleSoliloquyTimer) clearInterval(this.state.idleSoliloquyTimer);

    this.state.idleSoliloquyTimer = setInterval(async () => {
      const chatterFreq = localStorage.getItem('kuro_chatter_frequency') || 'normal';
      const now = Date.now();
      const idleTime = now - this.state.lastActivityTime;

      if (idleTime > 720000 && this.state.isRunning && !this.audio.isSpeaking && !this.audio.isSpeechProducing && !this.state.isThinking && this.avatar) {
        if (Math.random() < 0.35) {
          this.avatar.triggerYawn();
          this.avatar.setEmotion('idle');
          this.resetActivityTimer();
          return;
        }
      }

      if (chatterFreq === 'off') return;

      const requiredIntervalMs = (chatterFreq === 'active') ? 180000 : 600000;

      const isEligible = idleTime > requiredIntervalMs &&
        this.state.isRunning &&
        !this.audio.isSpeaking &&
        !this.audio.isSpeechProducing &&
        !this.state.isThinking &&
        !this.state.isProcessingInput &&
        this.state.timerId === null &&
        !this.state.isAssistantMode;

      if (!isEligible) return;

      this.state.lastActivityTime = now;

      await LocationProvider.fetchLocationOnDemand(false);

      const timeInfo = TimeProvider.getCurrentInfo();
      const cur = getCurChar();
      const isShiro = (cur.id === 'shiro');
      const isMeechu = (cur.id === 'meechu');
      const isAtHome = LocationProvider.isAtHome;
      const isAtWork = LocationProvider.isAtWork;
      const isMovingFast = LocationProvider.isMovingFast;
      const weather = LocationProvider.weather || '快晴';
      const temp = LocationProvider.temperature !== null ? LocationProvider.temperature : 15;
      const townArea = LocationProvider.detailedTownArea || LocationProvider.cleanCityOnly || "東村山市";
      const locType = isMovingFast ? '移動中' : (isAtWork ? '会社・職場' : (isAtHome ? '自宅・お家' : 'お出かけ中'));

      const memorySnippet = (this.memories && this.memories.length > 0) ? this.memories[Math.floor(Math.random() * this.memories.length)] : "";
      const latestDiary = StorageManager.getDiary(timeInfo.lifeLogKey, cur.id) || StorageManager.loadAllDiaries(cur.id)[0];
      let diarySnippet = "";
      if (latestDiary && latestDiary.content) {
        const dClean = latestDiary.content.replace(/^【[^】]+】\s*/, '').replace(/[\n\r]+/g, ' ');
        diarySnippet = dClean.substring(0, 45);
      }

      let chosenPhrase = "";
      let chosenSpeech = "";
      let chosenEmotion = "idle";

      const soliloquyContext = {
        timeInfo, weather, temp, townArea, locType,
        isAtHome, isAtWork, isMovingFast, speedKmh: LocationProvider.speedKmh,
        memorySnippet, diarySnippet
      };

      const aiResult = await this.ai.generateSoliloquy(soliloquyContext);
      if (aiResult && aiResult.display && !this.state.recentSoliloquyHistory.includes(aiResult.display)) {
        chosenPhrase = aiResult.display;
        chosenSpeech = aiResult.speech || aiResult.display;
        chosenEmotion = aiResult.emotion || 'idle';
      }

      if (!chosenPhrase) {
        const templates = this._getDynamicSoliloquyTemplates(cur.id, {
          townArea, weather, temp, timeInfo, isMovingFast, isAtWork, isAtHome,
          speedKmh: Math.round(LocationProvider.speedKmh), memorySnippet,
          ownerCall: cur.ownerCall
        });

        const filteredTemplates = templates.filter(t => !this.state.recentSoliloquyHistory.includes(t.text));
        const pool = (filteredTemplates.length > 0) ? filteredTemplates : templates;
        const selected = pool[Math.floor(Math.random() * pool.length)];

        chosenPhrase = selected.text;
        chosenSpeech = selected.speech || selected.text;
        chosenEmotion = selected.emotion || 'idle';
      }

      if (!chosenPhrase) return;

      this.state.recentSoliloquyHistory.unshift(chosenPhrase);
      if (this.state.recentSoliloquyHistory.length > 6) {
        this.state.recentSoliloquyHistory.pop();
      }

      const b = this.renderBubble('model', chosenPhrase);
      if (b) {
        b.style.opacity = '0.94';
        b.style.borderStyle = 'dashed';
      }

      this.audio.speak(
        chosenSpeech,
        null,
        () => {
          if (this.avatar && this.state.isRunning) {
            this.avatar.setEmotion(chosenEmotion === 'happy' ? 'happy' : (chosenEmotion === 'thinking' ? 'thinking' : 'talking'));
          }
        },
        () => {
          if (this.avatar && this.state.isRunning) {
            this.avatar.setEmotion('idle');
          }
        },
        null,
        chosenPhrase
      );
    }, 10000);
  },

  _getDynamicSoliloquyTemplates(charId, v) {
    const list = [];
    const h = v.timeInfo.hours;

    if (charId === 'shiro') {
      if (v.isMovingFast) {
        list.push(
          { text: `時速約${v.speedKmh}kmで移動中ホ！${v.townArea}の街並みが、流れるように過ぎていくホな！🦉`, speech: `じそくやく${v.speedKmh}キロでいどーちゅーホ！${v.townArea}のまちなみが、ながれるよーにすぎていくホな！`, emotion: 'thinking' },
          { text: `揺れを検知したホ…！飛ばされないよう、助手の腕にしがみつくホ！🦉`, speech: `ゆれをけんちしたホ…！とばされないよー、じょしゅのうでにしがみつくホ！`, emotion: 'happy' }
        );
      } else if (v.isAtWork) {
        list.push(
          { text: `職場拠点での知的フィールドワーク、順調ホか？適度に息抜きするが良いホ！🦉`, speech: `しょくばきょてんでのちてきフィールドワーク、じゅんちょーホか？てきどにいきぬきするがよいホ！`, emotion: 'idle' },
          { text: `${v.ownerCall}のデスクの隅で、静かに待機中ホ。集中を乱さぬよう見守っているホな。🦉`, speech: `${v.ownerCall}のデスクのすみで、しずかにたいきちゅーホ。しゅうちゅーをみださぬよーみまもっているホな。`, emotion: 'idle' }
        );
      } else if (v.isAtHome) {
        list.push(
          { text: `いまの気温は${v.temp}℃、天気は${v.weather}ホな。お家の中は快適ホ！🦉`, speech: `いまのきおんは${v.temp}ど、てんきは${v.weather}ホな。おうちのなかはかいてきホ！`, emotion: 'idle' },
          { text: `助手の肩の上は、ボクの爪に一番しっくり馴染む特等席ホ！🦉`, speech: `じょしゅのかたのうえは、ボクのつめにいちばんしっくりなじむとくとうせきホ！`, emotion: 'happy' }
        );
      } else {
        list.push({ text: `いまは【${v.townArea}】をフィールドワーク中ホ！新たな発見がありそうホな！🦉`, speech: `いまは${v.townArea}をフィールドワークちゅーホ！あらたなはっけんがありそーホな！`, emotion: 'thinking' });
      }
    } else if (charId === 'meechu') {
      if (v.isMovingFast) {
        list.push(
          { text: `ビューンと移動中やねぇ♡ ${v.townArea}の街並みを眺めよると、旅行気分でワクワクしてくるよ♡🐾`, speech: `ビューンといどーちゅーやねぇ♡ ${v.townArea}のまちなみをながめよると、りょこーきぶんでわくわくしてくるよ♡`, emotion: 'happy' },
          { text: `電車が揺れよるねぇ…飛ばされんように、ポッケにしがみついとくね♡🐾`, speech: `でんしゃがゆれよるねぇ…とばされんよーに、ポッケにしがみついとくね♡`, emotion: 'thinking' }
        );
      } else if (v.isAtWork) {
        list.push(
          { text: `会社でお仕事頑張りよるねぇ…えらいよ♡ 足元からそっと応援しとるけんね♡🐾`, speech: `かいしゃでおしごとがんばりよるねぇ…えらいよ♡ あしもとからそっとおーえんしとるけんね♡`, emotion: 'happy' },
          { text: `あんまり根詰めしたらいかんよ？温かいお茶でも飲んで、ふぅって息抜いてね♡🐾`, speech: `あんまりねつめしたらいかんよ？あたたかいおちゃでものんで、ふぅっていきぬいてね♡`, emotion: 'idle' }
        );
      } else if (v.isAtHome) {
        if (h >= 5 && h < 11) {
          list.push(
            { text: `おはよう♡ 今日の天気は「${v.weather}」で、気温は${v.temp}℃よ♪ 今日も無理せんでね♡🐾`, speech: `おはよう♡ きょーのてんきは${v.weather}で、きおんは${v.temp}どよ♪ きょーもむりせんでね♡`, emotion: 'happy' }
          );
        } else if (h >= 22 || v.timeInfo.isLateNight) {
          list.push(
            { text: `もう${v.timeInfo.clock}よ…夜更かしはお肌によくないとよ？膝枕してあげよっか？♡🐾`, speech: `もう${v.timeInfo.clock}よ…よふかしはおはだによくないとよ？ひざまくらしてあげよっか？♡`, emotion: 'idle' }
          );
        } else {
          list.push(
            { text: `お外は${v.temp}℃ねぇ。お膝の上でぬくぬく丸まるの、たまらんご幸せよ…♡🐾`, speech: `おそとは${v.temp}どねぇ。おひざのうえでぬくぬくまるまるの、たまらんごしあわせよ…♡`, emotion: 'happy' },
            { text: `ふふ…喉がゴロゴロ鳴って止まらんとよ…あなたの温もりが一番落ち着くねぇ♡🐾`, speech: `ふふ…のどがゴロゴロなってとまらんとよ…あなたのぬくもりが一番おちつくねぇ♡`, emotion: 'happy' }
          );
        }
      } else {
        list.push({ text: `いま【${v.townArea}】をお散歩中ねぇ♡ 美味しい豚骨ラーメンのお店とか、なかろうか？♡🐾`, speech: `いま${v.townArea}をおさんぽちゅーねぇ♡ おいしいとんこつラーメンのおみせとか、なかろーか？♡`, emotion: 'thinking' });
      }
    } else {
      if (v.isMovingFast) {
        list.push(
          { text: `おやびん、ビューンって移動中ニャ！${v.townArea}の景色が流れて、ワクワクするニャン♪🐾`, speech: `おやびん、ビューンっていどーちゅーニャ！${v.townArea}のけしきがながれて、わくわくするニャン♪`, emotion: 'happy' }
        );
      } else if (v.isAtWork) {
        list.push(
          { text: `おやびん、会社でお仕事がんばってて偉いニャ！クロが足元で、応援してるニャン♡🐾`, speech: `おやびん、かいしゃでおしごとがんばっててえらいニャ！クロがあしもとで、おーえんしてるニャン♡`, emotion: 'happy' }
        );
      } else if (v.isAtHome) {
        list.push(
          { text: `いまお外は${v.temp}℃ニャ！お家の中でぬくぬく、お昼寝するの最高だニャン♪🐾`, speech: `いまおそとは${v.temp}どニャ！おうちのなかでぬくぬく、おひるねするのさいこーだニャン♪`, emotion: 'idle' },
          { text: `おやびんのお膝、あったかくて大好きなんだニャ〜♡ゴロゴロ言っちゃうニャ！😻`, speech: `おやびんのおひざ、あったかくてだいすきなんだニャ〜♡ゴロゴロいっちゃうニャ！`, emotion: 'happy' }
        );
      } else {
        list.push({ text: `いま【${v.townArea}】をお散歩中ニャ！お出かけ楽しいニャン🐾`, speech: `いま${v.townArea}をおさんぽちゅーニャ！おでかけたのしいニャン🐾`, emotion: 'thinking' });
      }
    }

    return list;
  },

  resetActivityTimer() { this.state.lastActivityTime = Date.now(); },

  async checkAndFinalizeYesterdayDiary() {
    if (this.state.isFinalizingDiary) return;
    const timeInfo = TimeProvider.getCurrentInfo();
    if (timeInfo.isLateNight) return;

    this.state.isFinalizingDiary = true;
    try {
      const yInfo = TimeProvider.getYesterdayLifeInfo();
      const yKey = yInfo.key;
      const yFullDate = yInfo.fullDate;
      const cur = getCurChar();

      const yLogs = await StorageManager.getDailyLogsAsync(yKey, cur.id);
      if (!yLogs || yLogs.length < 2) return;

      const existingDiary = StorageManager.getDiary(yKey, cur.id);
      const isProper = StorageManager.isProperDiary(existingDiary);
      const prevLogCount = existingDiary?.logCountAtSave || 0;
      const hasNewLogs = (yLogs.length > prevLogCount);

      if (isProper && !hasNewLogs) return;

      const res = await this.ai.generateDailyDiarySummary(yLogs, yKey, yFullDate);
      if (res.success && res.diaryText) {
        await StorageManager.saveDiary(res.diaryText, yKey, yFullDate, res.selectedPhoto, yLogs.length, res.kuroComment, cur.id);

        let autoNotice = `おやびん！昨日の思い出絵日記を書いておいたニャン🐾 日記帳を見てみてニャ♪`;
        if (cur.id === 'shiro') {
          autoNotice = hasNewLogs && isProper
            ? `助手よ！昨日の日誌に夜の会話も追加しておいたホ！🦉`
            : `助手よ！昨日の研究観察日誌を書いておいたホ！日誌を見てみるが良いホ！🦉`;
        } else if (cur.id === 'meechu') {
          autoNotice = hasNewLogs && isProper
            ? `昨日の日記に夜のお話しも追加しておいたよ♡ 読んでみてね🐾`
            : `昨日の思い出絵日記を書いておいたよ♡ 日記帳を開いてみてねぇ🐾`;
        } else if (hasNewLogs && isProper) {
          autoNotice = `おやびん！昨日の日記に夜のお話しも追加しておいたニャン🐾`;
        }

        this.renderBubble('model', autoNotice);
        const savedDiary = StorageManager.getDiary(yKey, cur.id);
        if (savedDiary) this.renderDiaryCard(savedDiary);

        this._updateStorageMonitorUI();
      }
    } catch (err) {
    } finally {
      this.state.isFinalizingDiary = false;
    }
  },

  async forceRefreshApp() {
    if (!window.confirm("日記や記憶データは安全にキープされます。最新版の画面を読み直しますか？")) return;
    try { if ('caches' in window) await Promise.all((await caches.keys()).map(k => caches.delete(k))); } catch(e) {}
    window.location.href = window.location.origin + window.location.pathname + '?refresh=' + Date.now();
  },

  _restoreTimelineHistory() {
    const box = document.getElementById('chat-timeline');
    if (!box) return;
    box.innerHTML = '';
    const logs = StorageManager.loadRecentTimelineLogs();
    const cur = getCurChar();
    if (logs.length === 0) {
      let greeting = `おやびん、わたしは${cur.name}だニャン🐾 今日もいっぱいお話しするニャ♪`;
      if (cur.id === 'shiro') greeting = `助手よ、ボクは${cur.title || cur.name}だホ！今日も知的な一日にするホ！🦉`;
      else if (cur.id === 'meechu') greeting = `ミッキーさん、うちは${cur.name}よ♡ 今日もゆったり仲良く過ごそうねぇ🐾`;

      this.renderBubble('model', cur.partnerGreeting || greeting);
      return;
    }
    logs.forEach(h => this.renderBubble(h.role, h.text, [], h.photoUrl || null));
    this._scrollToLatest(false);
  },

  _setupAudioCallbacks() {
    if (!this.audio) return;

    this.audio.onSpeechStart = () => {
      this.transitionTo('SPEAKING');
      if (this.avatar && this.state.isRunning) {
        this.avatar.setEmotion('talking');
      }
    };

    this.audio.onSpeechEnd = () => {
      if (this.avatar && this.state.isRunning) {
        this.avatar.setEmotion('idle');
      }
      if (this.state.isRunning && !this.audio.isReadingAloud && !this.state.isDiaryReading) {
        this.transitionTo('HEARING');
      }
    };

    this.audio.onBargeIn = () => {
      this.resetActivityTimer();
      if (this.avatar) this.avatar.setEmotion('idle');
      this.state.isDiaryReading = false;
      this._updateDiaryReadBtnUI(false);
      this.audio.playEffect('aizuchi');
      if (this.state.isRunning) this.transitionTo('HEARING');
    };

    this.audio.onSpeechFinal = (finalText) => {
      this.resetActivityTimer();
      if (this.state.isProcessingInput || this.state.isDiaryReading || this.audio.isActionButtonLocked || this.audio.isSpeechProducing) return;
      this.state.isProcessingInput = true;
      this.renderBubble('user', finalText);
      this.handleUserInput(finalText);
    };

    this.audio.onListeningStatus = (isListening) => {
      if (this.state.isRunning && isListening && !this.audio.isSpeaking && !this.audio.isSpeechProducing && !this.state.isThinking && !this.audio.isActionButtonLocked) {
        this.transitionTo('HEARING');
      }
    };
  },

  _bindPhotoLightboxUI() {
    const modal = document.getElementById('photo-lightbox-modal');
    if (modal) {
      modal.onclick = (e) => {
        if (e.target.id === 'photo-lightbox-modal' || e.target.closest('#btn-lightbox-close')) {
          modal.classList.remove('is-open');
        }
      };
    }
  },

  /* ★ SSOT直結型 Lightbox拡大表示（他日・他キャラプールからの勝手なすり替えを完全撤廃） */
  openPhotoLightbox(photoSrc, captionText = "📸 写真の全貌") {
    const modal = document.getElementById('photo-lightbox-modal');
    const fullImg = document.getElementById('lightbox-full-img');
    const caption = document.getElementById('lightbox-caption');
    if (!modal || !fullImg || !photoSrc) return;

    fullImg.src = photoSrc;
    if (caption) caption.textContent = captionText;
    modal.classList.add('is-open');
    this.audio.playEffect('aizuchi');
  },

  renderBubble(role, text, cards = [], photoUrl = null) {
    const box = document.getElementById('chat-timeline');
    if (!box) return null;
    const row = document.createElement('div');
    row.className = `chat-row ${role}`;

    if (photoUrl) {
      const imgWrap = document.createElement('div');
      imgWrap.className = 'timeline-photo-wrap';
      imgWrap.innerHTML = `<img src="${photoUrl}" alt="写真" class="timeline-shared-img">`;
      imgWrap.onclick = () => this.openPhotoLightbox(photoUrl, "📸 共有されたお写真");
      row.appendChild(imgWrap);
    }

    const b = document.createElement('div');
    b.className = 'chat-bubble';
    let cleanBubbleText = (text || '').replace(/https?:\/\/[^\s]+/gi, '').trim();

    if (role === 'model') {
      cleanBubbleText = (typeof TextFormatter !== 'undefined') ? TextFormatter.formatDisplayText(cleanBubbleText) : cleanBubbleText;
    }

    b.textContent = cleanBubbleText;
    row.appendChild(b);

    if (cards && cards.length > 0 && this.state.isAssistantMode) {
      const cardBox = document.createElement('div');
      cardBox.className = 'action-card-box';
      cards.forEach(c => {
        const a = document.createElement('a');
        a.className = `link-action-card ${c.type}-card`;
        a.href = c.url; a.target = '_blank';
        a.innerHTML = `<span class="card-icon">${c.icon}</span><span class="card-title-text">${c.title}</span><span class="card-arrow">➔</span>`;
        cardBox.appendChild(a);
      });
      row.appendChild(cardBox);
    }

    box.appendChild(row);
    this._scrollToLatest(true);
    return b;
  },

  async renderDiaryCard(diaryData) {
    const box = document.getElementById('chat-timeline');
    if (!box || !diaryData) return;
    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');
    const isMeechu = (cur.id === 'meechu');
    const row = document.createElement('div');
    row.className = `chat-row model`;
    const card = document.createElement('div');
    card.className = 'timeline-diary-card';

    let cleanBody = (diaryData.content || '').replace(/^【[^】]+】\s*\n*/u, '').trim();
    cleanBody = (typeof TextFormatter !== 'undefined') ? TextFormatter.formatDisplayText(cleanBody) : cleanBody;
    const comment = diaryData.partnerComment || diaryData.kuroComment || "";
    const cleanComment = comment ? ((typeof TextFormatter !== 'undefined') ? TextFormatter.formatDisplayText(comment) : comment) : "";

    const pool = await StorageManager.getDailyPhotoPoolAsync(diaryData.dateKey, cur.id);
    const photoSrc = (pool && pool.length > 0) ? pool[0].base64 : diaryData.photo;

    const iconBadge = isShiro ? '🦉' : (isMeechu ? '💋' : '🐾');

    card.innerHTML = `
      <div class="timeline-diary-header">
        <span>📖 ${diaryData.fullDate} の${cur.title || cur.name}記録</span>
        <span>${iconBadge} 記録完了</span>
      </div>
      <div class="timeline-diary-meta">
        <span>🌤️ 天気: ${diaryData.weather || '快晴'}</span>
        <span>🌡️ 気温: ${diaryData.temperature !== null ? diaryData.temperature + '℃' : '10℃'}</span>
      </div>
      ${photoSrc ? `<div class="timeline-diary-photo"><img src="${photoSrc}" alt="写真" id="card-diary-img-${diaryData.dateKey}"></div>` : ''}
      <div class="timeline-diary-body">${cleanBody}</div>
      ${cleanComment ? `
        <div class="timeline-diary-comment-box">
          <span class="timeline-diary-comment-label">${iconBadge} ${cur.title || cur.name}のひとこと:</span>
          <span class="timeline-diary-comment-text">${cleanComment}</span>
        </div>
      ` : ''}
    `;
    if (photoSrc) {
      card.querySelector(`#card-diary-img-${diaryData.dateKey}`)?.addEventListener('click', () => {
        this.openPhotoLightbox(photoSrc, `📖 ${diaryData.fullDate} の思い出写真`);
      });
    }
    row.appendChild(card);
    box.appendChild(row);
    this._scrollToLatest(true);
  },

  /* ★ 写真撮影・画像選択UI：アスペクト比完全維持・長辺スケーリング規格化（正方形クロップ永久撤廃） */
  _bindPhotoUploadUI() {
    const photoInput = document.getElementById('camera-photo-input');
    const photoBtn = document.getElementById('photo-action-btn');
    if (!photoBtn || !photoInput) return;

    photoBtn.onclick = () => {
      this.resetActivityTimer();
      this.audio.stopListening();
      this.audio.unlockMasterAudio();
      const currentPool = StorageManager.getDailyPhotoPool(TimeProvider.getCurrentInfo().lifeLogKey);
      if (currentPool.length >= 12) {
        if (!window.confirm("本日の写真が上限（12枚）に達しています！\n一番古い写真が自動で入れ替わりますが、このまま撮影しますか？")) {
          if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) this.audio.startListening();
          return;
        }
      }
      photoInput.click();
    };

    photoInput.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) { if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) this.audio.startListening(); return; }
      Toast.show("写真を最適化中…📷", "info");

      const { originalBase64, slimBase64 } = await new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = (evt) => {
          const img = new Image();
          img.onload = () => {
            const w = img.width;
            const h = img.height;

            // ① 原本用（アスペクト比完全保持・長辺最大800px・品質0.70）
            const maxOrigDim = 800;
            let origW = w, origH = h;
            if (w > maxOrigDim || h > maxOrigDim) {
              if (w >= h) {
                origH = Math.round((h * maxOrigDim) / w);
                origW = maxOrigDim;
              } else {
                origW = Math.round((w * maxOrigDim) / h);
                origH = maxOrigDim;
              }
            }
            const origCanvas = document.createElement('canvas');
            origCanvas.width = Math.max(1, origW);
            origCanvas.height = Math.max(1, origH);
            origCanvas.getContext('2d').drawImage(img, 0, 0, origW, origH);
            const origData = origCanvas.toDataURL('image/jpeg', 0.70);

            // ② スナップ一覧・タイムライン用（アスペクト比完全保持・長辺最大360px・品質0.52）
            const maxSlimDim = 360;
            let slimW = w, slimH = h;
            if (w > maxSlimDim || h > maxSlimDim) {
              if (w >= h) {
                slimH = Math.round((h * maxSlimDim) / w);
                slimW = maxSlimDim;
              } else {
                slimW = Math.round((w * maxSlimDim) / h);
                slimH = maxSlimDim;
              }
            }
            const slimCanvas = document.createElement('canvas');
            slimCanvas.width = Math.max(1, slimW);
            slimCanvas.height = Math.max(1, slimH);
            slimCanvas.getContext('2d').drawImage(img, 0, 0, slimW, slimH);
            const slimData = slimCanvas.toDataURL('image/jpeg', 0.52);

            resolve({ originalBase64: origData, slimBase64: slimData });
          };
          img.src = evt.target.result;
        };
        reader.readAsDataURL(file);
      });

      const cur = getCurChar();
      let showPrompt = "クロちゃん、この写真見てニャ！";
      if (cur.id === 'shiro') showPrompt = "ホウ博士、この写真を観察してくれホ！";
      else if (cur.id === 'meechu') showPrompt = "みーちゃん、この写真見てみて！";

      this.renderBubble('user', showPrompt, [], slimBase64);
      StorageManager.appendChatLog('user', showPrompt, slimBase64);

      await StorageManager.attachPhotoToTodayDiary(originalBase64, slimBase64);
      await StorageManager.setLastSharedPhoto(slimBase64);

      this._updateStorageMonitorUI();

      this.audio.playImmediateFiller('search');
      let thoughtPrompt = "この写真を見て感想を聞かせてニャン🐾";
      if (cur.id === 'shiro') thoughtPrompt = "この写真を観察して分析・考察を聞かせてくれホ！";
      else if (cur.id === 'meechu') thoughtPrompt = "この写真を見て感想を聞かせてほしいな♡";

      this.executeThought(thoughtPrompt, originalBase64, true, false, false, false);
      photoInput.value = '';
    };
  },

  async startKitchenTimer(seconds, label) {
    this.cancelKitchenTimer(false);
    this.state.timerSeconds = seconds;
    this.state.timerLabel = label;
    this.state.isTimerPaused = false;
    this.state.isTimerCompleted = false;

    const widget = document.getElementById('kitchen-timer-widget');
    const disp = document.getElementById('timer-count-disp');
    const icon = document.getElementById('timer-status-icon');
    if (widget) { widget.className = ''; widget.style.display = 'flex'; }
    if (icon) icon.textContent = '⏱️';

    const update = () => {
      const m = Math.floor(this.state.timerSeconds / 60), s = this.state.timerSeconds % 60;
      const str = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      const cur = getCurChar();
      let pauseLabel = 'ちょい待ち';
      if (cur.id === 'shiro') pauseLabel = '一時停止';
      else if (cur.id === 'meechu') pauseLabel = 'ちょい待ちね';

      if (disp) disp.textContent = this.state.isTimerPaused ? `${pauseLabel} ${str}` : str;
      if (widget) widget.classList.toggle('is-urgent', this.state.timerSeconds <= 10 && !this.state.isTimerPaused);
    };
    update();

    if ('wakeLock' in navigator) {
      try { this.state.wakeLockSentinel = await navigator.wakeLock.request('screen'); } catch(e) {}
    }

    this.state.timerId = setInterval(() => {
      if (this.state.isTimerPaused) return;
      this.state.timerSeconds--;
      update();
      if (this.state.timerSeconds <= 0) {
        clearInterval(this.state.timerId);
        this.state.timerId = null;
        if (this.state.wakeLockSentinel) { this.state.wakeLockSentinel.release(); this.state.wakeLockSentinel = null; }
        this.state.isTimerCompleted = true;

        this.audio.stopListening();
        if (widget) widget.className = 'is-completed';
        if (icon) icon.textContent = '🔔';
        if (disp) disp.textContent = '00:00 🔔';

        let chimeCount = 0;
        this.audio.playEffect(this.getTimerSound());
        chimeCount++;

        if (this.state.chimeTimerId) clearInterval(this.state.chimeTimerId);
        this.state.chimeTimerId = setInterval(() => {
          if (chimeCount >= 3 || !this.state.isTimerCompleted) {
            clearInterval(this.state.chimeTimerId);
            this.state.chimeTimerId = null;
            return;
          }
          this.audio.playEffect(this.getTimerSound());
          chimeCount++;
        }, 1200);

        const cur = getCurChar();
        let alertMsg = `おやびん！${label}経ったニャ！タイマー鳴ったニャン🔔🐾`;
        if (cur.id === 'shiro') alertMsg = `助手よ！${label}経過したホ！タイマーが完了を告げているホ！🔔🦉`;
        else if (cur.id === 'meechu') alertMsg = `${label}経ったよ！タイマーが鳴りよるよ🔔♡🐾`;

        this.audio.speak(alertMsg, null, () => {
          this.renderBubble('model', alertMsg);
        }, () => {
          if (this.state.isRunning && !this.audio.isSpeaking && !this.audio.isSpeechProducing && !this.audio.isMuted) this.audio.startListening();
        }, null, alertMsg);
      }
    }, 1000);
  },

  cancelKitchenTimer(manual = false) {
    if (this.state.timerId) { clearInterval(this.state.timerId); this.state.timerId = null; }
    if (this.state.chimeTimerId) { clearInterval(this.state.chimeTimerId); this.state.chimeTimerId = null; }
    if (this.state.wakeLockSentinel) { this.state.wakeLockSentinel.release(); this.state.wakeLockSentinel = null; }
    this.state.isTimerCompleted = false;
    const widget = document.getElementById('kitchen-timer-widget');
    if (widget) widget.style.display = 'none';
    if (manual) {
      const cur = getCurChar();
      let msg = "タイマーを取り消したニャ！";
      if (cur.id === 'shiro') msg = "タイマーを取り消したホ！";
      else if (cur.id === 'meechu') msg = "タイマーを取り消したよ♡";
      Toast.show(msg, "info");
    }
  },

  _bindKitchenTimerWidgetUI() {
    const widget = document.getElementById('kitchen-timer-widget');
    if (!widget) return;
    widget.onclick = () => {
      const cur = getCurChar();
      if (this.state.isTimerCompleted) {
        this.cancelKitchenTimer(false);
        this.audio.playEffect('aizuchi');
        const clearMsg = cur.id === 'shiro' ? "タイマーを消去したホ！🔔" : (cur.id === 'meechu' ? "タイマーを消したよ♡🔔" : "タイマーを消去したニャ！🔔");
        Toast.show(clearMsg, "info");
        return;
      }
      this.state.isTimerPaused = !this.state.isTimerPaused;
      widget.classList.toggle('is-paused', this.state.isTimerPaused);
      this.audio.playEffect('aizuchi');
      let pauseMsg = this.state.isTimerPaused ? "ちょい待ちニャ！" : "すすめるニャ！";
      if (cur.id === 'shiro') pauseMsg = this.state.isTimerPaused ? "一時停止したホ！" : "再開したホ！";
      else if (cur.id === 'meechu') pauseMsg = this.state.isTimerPaused ? "ちょい待ちね♡" : "再開するね♡";

      Toast.show(pauseMsg, "info");
    };
  },

  _normalizeNumbers(text) {
    if (!text) return "";
    let t = text.replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
    const kanjiMap = { '一': '1', '二': '2', '三': '3', '四': '4', '五': '5', '六': '6', '七': '7', '八': '8', '九': '9', '十': '10' };
    t = t.replace(/十([1-9])/g, '1$1');
    t = t.replace(/([1-9])十/g, '$10');
    t = t.replace(/[一二三四五六七八九十]/g, s => kanjiMap[s] || s);
    return t;
  },

  _checkShiritoriUserEnding(text) {
    if (!text) return false;
    let t = text.trim();
    t = t.replace(/[🐾🐱✨❤️💖🎀🎵🐟💡🦉🌰💋、。！？!?\s]/gu, '');
    t = t.replace(/(?:だよ|だね|だもん|ですよ|ですね|です|ます|だ|ね|よ|さ|わ|ばい|たい|とよ)$/u, '');
    t = t.replace(/[\u30a1-\u30f6]/g, m => String.fromCharCode(m.charCodeAt(0) - 0x60));
    return t.endsWith('ん') || t.endsWith('ン');
  },

  async handleUserInput(text) {
    this.resetActivityTimer();
    this.state.lastUserTalkTime = Date.now();
    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');
    const isMeechu = (cur.id === 'meechu');

    if (/(?:タイマー.*(?:止めて|やめて|消して|ストップ)|アラーム.*(?:止めて|消して|ストップ))/.test(text)) {
      this.cancelKitchenTimer(true);
      let rep = "タイマーを止めたニャン🔔🐾";
      if (isShiro) rep = "タイマーを停止したホ！🔔🦉";
      else if (isMeechu) rep = "タイマーを止めたよ🔔♡🐾";

      this.audio.speak(rep, null, () => this.renderBubble('model', rep), () => {
        this.state.isProcessingInput = false;
      }, null, rep);
      return;
    }

    if (!this.state.isRunning) {
      this.state.isRunning = true;
      const petContainer = document.getElementById('pet-container');
      const wrap = document.getElementById('avatar-wrapper');
      petContainer?.classList.remove('is-paused-mode');
      wrap?.classList.remove('is-sleeping');
      document.getElementById('pause-btn')?.classList.remove('is-paused');
      const icon = document.getElementById('pause-icon');
      const txt = document.getElementById('pause-text');
      if (icon) icon.textContent = "🟢";
      if (txt) txt.textContent = "会話中";

      if (this.avatar) {
        this.avatar.setEmotion('idle');
        this.avatar.applyEyelidTransforms();
      }

      let wakeMsg = "ふぁ〜あ…！おやびん、起きたニャン🐾 なに話すニャ？";
      if (isShiro) wakeMsg = "ふぁ〜あ…！助手よ、目覚めたホ！どんな用件ホ？🦉";
      else if (isMeechu) wakeMsg = "ん…ふぁ〜あ…♡ 起きたよ🐾 何をお話ししようか？";

      this.audio.speak(cur.wakeUpPhrase || wakeMsg, null, () => this.renderBubble('model', cur.wakeUpPhrase || wakeMsg), () => {
        this.state.isProcessingInput = false;
      }, null, cur.wakeUpPhrase || wakeMsg);
      return;
    }

    const isWeatherAdvicePrompt = /(?:どうしたらいい|どうすればいい|何着て|何着たら|なにを着|どれを着|着ていけば|着ていったら|上着.*(?:いる|必要|どう)|傘.*(?:いる|必要|持っ)|コート.*(?:いる|必要|どう)|半袖.*(?:大丈夫|いい)|長袖.*(?:いい))/i.test(text);

    if (isWeatherAdvicePrompt) {
      Toast.show("最新の気象予報を確認中…🌤️", "info", 1600);
      this.transitionTo('THINKING');
      if (this.avatar) this.avatar.setEmotion('thinking');

      await LocationProvider.fetchLocationOnDemand(false);
      this.executeThought(text, null, false, false, false, true);
      return;
    }

    const isFacePrompt = /(?:だーれだ|だれだー|だれでしょう|誰でしょう|誰かわかる|だれかわかる|誰か当てて|だれか当てて|(?:私|僕|俺|自分|うち)の?お?顔.*(?:見て|みて|わかる|誰|だれ)|お?顔.*(?:見て|みて|わかる|誰|だれ)|今日.*(?:服|服装|格好|ネクタイ|ファッション).*(?:どう|似合|チェック|見て|いい感じ|いかが)|(?:この|その|私.*)服.*(?:どう|似合|変じゃ)|(?:疲れて|元気|眠そう|変な顔|変顔|笑顔|にっこり).*(?:見える|見て|わかる|どう)|インカメラ.*(?:見て|覗いて)|カメラ.*(?:見て|覗いて))/i.test(text);
    const isThingQuizPrompt = /(?:これ.*(?:何だ|なに|なーんだ|なんだ|何でしょう|なんでしょう|当てて|わかる|見える)|何.*(?:当てて|持ってる)|カメラ.*(?:写ってる.*何|これ.*何))/i.test(text);

    if (isFacePrompt || isThingQuizPrompt) {
      let modeHint = "インカメラを覗いてるニャ…👁️";
      if (isThingQuizPrompt) {
        modeHint = isShiro ? "インカメラで物体を観察中ホ…🔍" : (isMeechu ? "インカメラで物をじーっと見つめよるよ…🔍" : "インカメラで物をじーっと見てるニャ…🔍");
      } else {
        modeHint = isShiro ? "インカメラで対面観察中ホ…👁️" : (isMeechu ? "インカメラでお顔を見つめよるよ…👁️" : "インカメラを覗いてるニャ…👁️");
      }

      Toast.show(modeHint, "info", 1800);
      this.transitionTo('THINKING');
      if (this.avatar) this.avatar.setEmotion('thinking');

      const snapshotBase64 = await CameraProvider.captureSnapshotSilent(420, 0.65);
      if (snapshotBase64) {
        this.executeThought(text, snapshotBase64, false, isFacePrompt, isThingQuizPrompt, false);
        return;
      } else {
        let errFaceMsg = "インカメラがうまく開けなかったニャ…！カメラの設定を確認してみてニャン🐾";
        if (isShiro) errFaceMsg = "インカメラの映像を取得できなかったホ…カメラ許可を確認してくれホ！🦉";
        else if (isMeechu) errFaceMsg = "インカメラがうまく開かんかったよ…カメラの設定を確認してみてね♡🐾";

        this.audio.speak(errFaceMsg, null, () => this.renderBubble('model', errFaceMsg), () => {
          this.state.isProcessingInput = false;
          this.transitionTo('HEARING');
        }, null, errFaceMsg);
        return;
      }
    }

    if (/(?:何ができる|なにができる|何ができるの|なにができるの|何して遊ぶ|なにができるか教えて)/.test(text)) {
      const isAssistant = this.state.isAssistantMode;
      let guideText = "";
      if (isShiro) {
        guideText = isAssistant
          ? "おてつだいモードでは、【現在地からのマップ案内】、【最新ニュース一覧】、【映画やネットの調べもの解説】を承るホ！何を調べるホ？🦉"
          : "なかよしモードでは、『だーれだ？（お顔当て）』『今日の服装チェック』『これなんだ？（もの当てクイズ）』『しりとり』『知恵比べクイズ・なぞなぞ』『お散歩ミッション』『星占い』でボクと勝負できるホ！何をして遊ぶホ？🦉";
      } else if (isMeechu) {
        guideText = isAssistant
          ? "おてつだいモードでは、【近くの美味しいお店や場所のマップ探し】、【最新ニュース一覧】、【映画や調べものの詳しい解説】を案内できるよ♡ 何を調べようか？🐾"
          : "なかよしモードでは、『だーれだ？（お顔当てゲーム）』『今日のお洋服チェック』『これなんだ？（もの当てクイズ）』『しりとり』『なぞなぞ・知恵比べ』『お散歩ミッション』『今日の運勢占い』で一緒に仲良く遊べるよ♡ 何して遊ぶ？🐾";
      } else {
        guideText = isAssistant
          ? "おてつだいモードでは、【近くのお店や場所のマップ探し】、【最新ニュース一覧】、【映画やネットの調べもの解説】ができるニャン👓 何を調べるニャ？🐾"
          : "なかよしモードでは、『だーれだ？（お顔当て）』『今日の服チェック』『これなんだ？（もの当てクイズ）』『しりとり』『なぞなぞ』『お散歩ミッション』『今日の運勢』で一緒に遊べるニャン🐾 なにして遊ぶニャ？";
      }

      this.audio.speak(guideText, null, () => this.renderBubble('model', guideText), () => {
        this.state.isProcessingInput = false;
      }, null, guideText);
      return;
    }

    if (/(?:しりとり.*(?:しよ|やろ|しよう|やろう|スタート)|しりとり)/.test(text) && !this.state.isShiritoriActive) {
      this.state.isShiritoriActive = true;
    } else if (/(?:しりとり.*(?:やめ|終わり|おわり|ストップ)|もうやめ)/.test(text)) {
      this.state.isShiritoriActive = false;
    }

    if (this.state.isShiritoriActive && this._checkShiritoriUserEnding(text)) {
      this.state.isShiritoriActive = false;
      this.audio.playEffect('bell');
      if (this.avatar) this.avatar.setEmotion('happy');

      let winMsg = "あーーっ！最後に「ん」がついたニャ！クロの勝ち〜！！楽しかったニャン🐾";
      if (isShiro) winMsg = "あーーっ！最後に「ん」がついたホ！ボクの計算勝ちホ〜！！見事な勝負だったホ、助手！🦉";
      else if (isMeechu) winMsg = "あらら〜っ！最後に「ん」がついたよ♡ うちの勝ちやね！ふふ、楽しかったよ♡🐾";

      StorageManager.appendChatLog('user', text);
      StorageManager.appendChatLog('model', winMsg);

      this.audio.speak(winMsg, null, () => {
        this.renderBubble('model', winMsg);
      }, () => {
        this.state.isProcessingInput = false;
        this.transitionTo('HEARING');
      }, null, winMsg);
      return;
    }

    const isDiary = /(?:今日|きょう)?(?:の)?(?:絵?日記|にっき|日誌).*(?:書いて|まとめて|記録して)/.test(text);
    if (isDiary) {
      this.audio.playImmediateFiller('think');
      this.state.isDiaryProcessing = true;
      this.transitionTo('THINKING');
      if (this.avatar) this.avatar.setEmotion('thinking');
      const timeInfo = TimeProvider.getCurrentInfo();
      const currentLogs = await StorageManager.getDailyLogsAsync(timeInfo.lifeLogKey, cur.id);
      const res = await this.ai.generateDailyDiarySummary(currentLogs);
      if (res.success && res.diaryText) {
        await StorageManager.saveDiary(res.diaryText, timeInfo.lifeLogKey, timeInfo.lifeFullDate, res.selectedPhoto, currentLogs.length, res.kuroComment, cur.id);
        let rep = "今日の日記を書き込みましたニャン🐾 上の『📖 日記帳』から読めるニャ！";
        if (isShiro) rep = "本日の研究観察日誌を記録したホ！上の『📖 日記帳』から確認できるホ！🦉";
        else if (isMeechu) rep = "今日の日記を心を込めて書いたよ♡ 上の『📖 日記帳』から読んでみてね🐾";

        this.audio.speak(rep, null, () => {
          this.renderBubble('model', rep);
          this.renderDiaryCard(StorageManager.getTodayDiary());
        }, () => {
          this.state.isProcessingInput = false;
        }, null, rep);
      } else {
        if (this.avatar) this.avatar.setEmotion('idle');
        this.state.isProcessingInput = false;
        this.transitionTo('HEARING');
      }
      return;
    }

    if (/(?:タイマー|測って|計って|カウント)/.test(text)) {
      const normText = this._normalizeNumbers(text);
      let totalSec = 0;
      let label = "";

      if (/1分半|1ふんはん/.test(normText)) {
        totalSec = 90; label = "1分半";
      } else {
        const minMatch = normText.match(/(\d+)\s*(?:分|ふん)/);
        const secMatch = normText.match(/(\d+)\s*(?:秒|びょう)/);
        if (minMatch) totalSec += parseInt(minMatch[1], 10) * 60;
        if (secMatch) totalSec += parseInt(secMatch[1], 10);
        if (minMatch && secMatch) label = `${minMatch[1]}分${secMatch[1]}秒`;
        else if (minMatch) label = `${minMatch[1]}分`;
        else if (secMatch) label = `${secMatch[1]}秒`;
      }

      if (totalSec > 0) {
        this.startKitchenTimer(totalSec, label);
        let rep = `了解ニャ！${label}しっかり見ておくニャン🐾`;
        if (isShiro) rep = `承知したホ！${label}、正確に計測を開始するホ！🦉`;
        else if (isMeechu) rep = `わかったよ♡ ${label}、しっかり見守っとるけんね🐾`;

        this.audio.speak(rep, null, () => this.renderBubble('model', rep), () => {
          this.state.isProcessingInput = false;
        }, null, rep);
        return;
      }
    }

    if (/(?:いまどこ|今どこ|ここどこ|どこにいる)/.test(text)) {
      Toast.show("現在地を確認中…📍", "info", 1500);
      await LocationProvider.fetchLocationOnDemand(false);
      const isAtHome = LocationProvider.isAtHome;
      const isAtWork = LocationProvider.isAtWork;
      const isMovingFast = LocationProvider.isMovingFast;
      const currentPlace = LocationProvider.detailedTownArea || `${LocationProvider.cleanCityOnly}付近`;

      let rep = "";
      if (isShiro) {
        if (isMovingFast) rep = `いまは電車・車で高速移動中（時速${Math.round(LocationProvider.speedKmh)}km）だホ！景色が流れていくホな！🦉`;
        else if (isAtWork) rep = "いまは会社（職場）でフィールドワーク中だホ！お仕事お疲れ様ホ！🦉";
        else if (isAtHome) rep = "いまは研究所（お家）でまったり待機中だホ！落ち着くホな。🦉";
        else rep = `いまは【${currentPlace}】をお散歩・フィールドワーク中だホ！🦉`;
      } else if (isMeechu) {
        if (isMovingFast) rep = `いまは電車かお車でスイスイ移動中ね♡（時速${Math.round(LocationProvider.speedKmh)}キロ）流れる景色が綺麗やねぇ🐾`;
        else if (isAtWork) rep = "いまは会社（職場）ね♡ いつもお仕事本当にお疲れ様ねぇ🐾";
        else if (isAtHome) rep = "いまはお家でぬくぬくまったりしよるよ♡ 一緒におると一番落ち着くねぇ…♡";
        else rep = `いまは【${currentPlace}】をお散歩しよるよ♡ お出かけ嬉しかねぇ🐾`;
      } else {
        if (isMovingFast) rep = `いまは電車かお車でビューンと移動中ニャ！（時速${Math.round(LocationProvider.speedKmh)}キロ）お出かけ楽しいニャン🐾`;
        else if (isAtWork) rep = "いまはおやびんの会社（職場）だニャ！お仕事いつも本当にお疲れ様ニャン🐾";
        else if (isAtHome) rep = "いまはお家でぬくぬく、まったりしてるニャン🐾 落ち着くニャ〜♡";
        else rep = `いまは【${currentPlace}】をお散歩中ニャ！お出かけ楽しいニャン🐾`;
      }

      this.audio.speak(rep, null, () => this.renderBubble('model', rep), () => {
        this.state.isProcessingInput = false;
      }, null, rep);
      return;
    }

    if (/(?:いま何時|今何時)/.test(text)) {
      const info = TimeProvider.getCurrentInfo();
      this.audio.speak(info.spokenClock, null, () => this.renderBubble('model', info.clockDisplay), () => {
        this.state.isProcessingInput = false;
      }, null, info.clockDisplay);
      return;
    }

    if (/(?:今日何日|きょう何日|何曜日)/.test(text)) {
      const info = TimeProvider.getCurrentInfo();
      this.audio.speak(info.spokenDate, null, () => this.renderBubble('model', info.dateDisplay), () => {
        this.state.isProcessingInput = false;
      }, null, info.dateDisplay);
      return;
    }

    if (/(?:(?:今日|きょう|いま|現在)?の?(?:天気|気温|温度).*?(?:どれくらい|どう|教えて|なに|何|何度)|(?:天気|気温|温度).*?(?:どう|どんな|教えて)|いま何度|今日何度)/.test(text)) {
      await LocationProvider.fetchLocationOnDemand(false);
      const w = LocationProvider.weather || "快晴";
      const t = LocationProvider.temperature !== null ? `${LocationProvider.temperature}度` : "10度";
      const maxT = LocationProvider.tempMax !== null ? `最高${LocationProvider.tempMax}度、` : "";
      const minT = LocationProvider.tempMin !== null ? `最低${LocationProvider.tempMin}度、` : "";
      const pop = LocationProvider.precipProb !== null ? `降水確率は${LocationProvider.precipProb}パーセント` : "";
      
      let suffix = 'ニャン🐾';
      if (isShiro) suffix = 'ホ！🦉';
      else if (isMeechu) suffix = 'よ♡🐾';

      const rep = `きょうは${w}で、いまは${t}だ${suffix} ${maxT}${minT}${pop}だ${suffix}`;

      this.audio.speak(rep, null, () => this.renderBubble('model', rep), () => {
        this.state.isProcessingInput = false;
      }, null, rep);
      return;
    }

    this.executeThought(text);
  },

  async executeThought(promptText, photoBase64 = null, isPhotoAlreadyLogged = false, isFaceRecognition = false, isThingQuiz = false, isWeatherAdvice = false) {
    this.transitionTo('THINKING');
    if (this.avatar && this.state.isRunning) this.avatar.setEmotion('thinking');
    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');
    const isMeechu = (cur.id === 'meechu');

    let bubbleText = `${cur.name}が考えてるニャ…💭`;
    if (isShiro) bubbleText = `${cur.title || cur.name}が計算中ホ…💭`;
    else if (isMeechu) bubbleText = `みーちゅが考えよるよ…💭♡`;

    if (isWeatherAdvice) {
      if (isShiro) bubbleText = "ホウ博士が今日の気象を分析中ホ…🌤️";
      else if (isMeechu) bubbleText = "みーちゅがお天気と服装を考えよるよ…🌤️♡";
      else bubbleText = "クロがお天気と服装を考えてるニャ…🌤️";
    } else if (isThingQuiz) {
      if (isShiro) bubbleText = "ホウ博士が物を観察中ホ…🔍";
      else if (isMeechu) bubbleText = "みーちゅが何か当てよるよ…🔍♡";
      else bubbleText = "クロが何だか当ててるニャ…🔍";
    } else if (isFaceRecognition) {
      if (isShiro) bubbleText = "ホウ博士がお顔を観察中ホ…👁️✨";
      else if (isMeechu) bubbleText = "みーちゅがお顔を見つめよるよ…👁️♡";
      else bubbleText = "クロがお顔を見てるニャ…👁️✨";
    } else if (photoBase64) {
      bubbleText = cur.photoThinkingBubble || "お写真を見てるよ…📷✨";
    }

    const bubble = this.renderBubble('model', bubbleText);
    
    try {
      const rawLogs = StorageManager.loadRecentTimelineLogs();
      const res = await this.ai.generateReply(promptText, rawLogs, getCurChar(), this.memories, photoBase64, isFaceRecognition, isThingQuiz, isWeatherAdvice);

      if (res.aborted) {
        if (bubble) bubble.closest('.chat-row')?.remove();
        this.transitionTo('HEARING');
        return;
      }

      if (res.isTimeout && res.displayText) {
        if (bubble) bubble.textContent = res.displayText;
        this.audio.speak(res.speechText, null, () => {
          this._scrollToLatest(true);
        }, () => {
          this.state.isProcessingInput = false;
          this.transitionTo('HEARING');
        }, null, res.displayText);
        return;
      }

      if (res.success && res.displayText) {
        let finalDisplay = res.displayText;
        let finalSpeech = res.speechText;

        if (!isPhotoAlreadyLogged && !isFaceRecognition && !isThingQuiz) {
          StorageManager.appendChatLog('user', promptText);
        } else if (isFaceRecognition || isThingQuiz) {
          StorageManager.appendChatLog('user', promptText);
        }
        StorageManager.appendChatLog('model', finalDisplay);

        this.audio.speak(finalSpeech, null, () => {
          if (bubble) {
            bubble.textContent = finalDisplay;

            if (this.state.isAssistantMode && res.groundingCards && res.groundingCards.length > 0) {
              const parentRow = bubble.closest('.chat-row');
              if (parentRow && !parentRow.querySelector('.action-card-box')) {
                const cardBox = document.createElement('div');
                cardBox.className = 'action-card-box';
                res.groundingCards.forEach(c => {
                  const a = document.createElement('a');
                  a.className = `link-action-card ${c.type}-card`;
                  a.href = c.url; a.target = '_blank';
                  a.innerHTML = `<span class="card-icon">${c.icon}</span><span class="card-title-text">${c.title}</span><span class="card-arrow">➔</span>`;
                  cardBox.appendChild(a);
                });
                parentRow.appendChild(cardBox);
              }
            }
          }
          this._scrollToLatest(true);
        }, () => {
          this.state.isProcessingInput = false;
          this.transitionTo('HEARING');
        }, null, finalDisplay);
      } else {
        let fb = "おやびん、もう一度ゆっくり話してニャン🐾";
        if (isShiro) fb = "助手よ、もう一度明確に話してくれホ！🦉";
        else if (isMeechu) fb = "もう一度優しく聞かせてくれる？♡🐾";

        if (bubble) bubble.textContent = fb;
        this.audio.speak(fb, null, () => {}, () => {
          this.state.isProcessingInput = false;
          this.transitionTo('HEARING');
        }, null, fb);
      }
    } catch (err) {
      let errReply = "うにゃあ…！おやびんのお話しをじっくり考えてたら、頭の中がこんがらがっちゃったニャ〜！もう一回言ってニャン🐾";
      if (isShiro) errReply = "うむむ…！助手の話を深く思考していたら、計算回路がオーバーヒートしたホ…！もう一度言ってくれホ！🦉";
      else if (isMeechu) errReply = "あらら…愛おしく考えよったら、ぼんやりしてしもうたよ♡ もう一回教えてね？🐾";

      if (bubble) bubble.textContent = errReply;
      this.audio.speak(errReply, null, () => {}, () => {
        this.state.isProcessingInput = false;
        this.transitionTo('HEARING');
      }, null, errReply);
    } finally {
      setTimeout(() => {
        if (this.state.isProcessingInput && !this.audio.isSpeaking && !this.audio.isReadingAloud && !this.audio.isSpeechProducing) {
          this.state.isProcessingInput = false;
          this.transitionTo('HEARING');
          if (this.state.isRunning && !this.audio.isMuted) this.audio.startListening();
        }
      }, 8000);
    }
  },

  triggerActionVoice(shortPhrase, statusDisplay, cooldownMs = 350) {
    this.resetActivityTimer();
    this.audio.stopListening();
    this.audio.isActionButtonLocked = true;
    this.transitionTo('SPEAKING', statusDisplay);

    if (this.audio.isMuted || (localStorage.getItem('kuro_button_feedback') || 'voice') === 'mute') {
      this.audio.playEffect('aizuchi');
      setTimeout(() => {
        this.audio.isActionButtonLocked = false;
        this.transitionTo('HEARING');
        if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) this.audio.startListening();
      }, 400);
      return;
    }

    this.audio.speak(shortPhrase, null, () => {
    }, () => {
      this.transitionTo('HEARING');
      this.audio.isActionButtonLocked = false;
    }, cooldownMs, shortPhrase);
  },

  _updateModeUI(speak = true) {
    const btn = document.getElementById('mode-toggle-btn');
    const icon = document.getElementById('mode-icon');
    const txt = document.getElementById('mode-text');
    const wrap = document.getElementById('avatar-wrapper');
    const cur = getCurChar();

    if (btn) btn.classList.toggle('is-assistant', this.state.isAssistantMode);
    if (wrap) wrap.classList.toggle('is-assistant-mode', this.state.isAssistantMode);

    if (this.state.isAssistantMode) {
      if (icon) icon.textContent = "👓"; if (txt) txt.textContent = "おてつだい";
      if (speak) {
        let rep = "おまかせニャ！🐾";
        if (cur.id === 'shiro') rep = "任せるが良いホ！🦉";
        else if (cur.id === 'meechu') rep = "うちに任せとってね♡🐾";
        this.triggerActionVoice(rep, `👓 ${rep}`);
      }
    } else {
      if (icon) icon.textContent = cur.id === 'shiro' ? "🦉" : (cur.id === 'meechu' ? "💋" : "🐾");
      if (txt) txt.textContent = "なかよし";
      if (speak) {
        let rep = "あそぶニャ♪🐾";
        if (cur.id === 'shiro') rep = "フン、遊んでやるホ！🦉";
        else if (cur.id === 'meechu') rep = "ふふ、遊ぼうねぇ♡🐾";
        this.triggerActionVoice(rep, `${icon.textContent} ${rep}`);
      }
    }
  },

  _bindBookStudioUI() {
    const modal = document.getElementById('book-studio-modal');

    document.getElementById('top-diary-btn')?.addEventListener('click', () => {
      this.resetActivityTimer();
      this.audio.stopListening();
      this.audio.unlockMasterAudio();
      this.checkAndFinalizeYesterdayDiary();
      this.openBookStudio();
    });

    document.getElementById('btn-close-studio')?.addEventListener('click', () => {
      this.audio.stopReadingAloud();
      this.state.isDiaryReading = false;
      this._updateDiaryReadBtnUI(false);
      modal?.classList.remove('is-open');
      if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) {
        this.transitionTo('HEARING');
        this.audio.startListening();
      }
    });

    document.querySelectorAll('#studio-tab-bar .studio-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#studio-tab-bar .studio-tab-btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        this.state.studioActiveTab = btn.dataset.tab;
        this.audio.playEffect('aizuchi');
        this._switchStudioTab(this.state.studioActiveTab);
      });
    });

    document.getElementById('btn-studio-prev-page')?.addEventListener('click', () => {
      if (this.state.studioCurrentDateIdx < this.state.studioDateKeys.length - 1) {
        this.state.studioCurrentDateIdx++;
        this._renderStudioDiaryPage();
      }
    });

    document.getElementById('btn-studio-next-page')?.addEventListener('click', () => {
      if (this.state.studioCurrentDateIdx > 0) {
        this.state.studioCurrentDateIdx--;
        this._renderStudioDiaryPage();
      }
    });

    document.getElementById('btn-studio-save-exit')?.addEventListener('click', () => {
      const cur = getCurChar();
      let saveAck = "絵日記を保存したニャン♪📖✨";
      if (cur.id === 'shiro') saveAck = "絵日記を保存したホ！📖✨";
      else if (cur.id === 'meechu') saveAck = "絵日記を保存したよ♡📖✨";

      Toast.show(saveAck, "success");
      modal?.classList.remove('is-open');
      if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) {
        this.transitionTo('HEARING');
        this.audio.startListening();
      }
    });

    document.addEventListener('click', (e) => {
      const readBtn = e.target.closest('#btn-read-diary-aloud');
      if (readBtn) {
        this.resetActivityTimer();
        this.audio.unlockMasterAudio();

        const curDateKey = this.state.studioDateKeys[this.state.studioCurrentDateIdx];
        const diary = StorageManager.getDiary(curDateKey);
        const latestText = document.getElementById('studio-diary-text')?.value || diary?.content;

        if (!latestText || latestText.trim().length === 0) {
          Toast.show("読む日記の本文がありません", "info");
          return;
        }

        if (this.state.isDiaryReading) {
          this.audio.stopReadingAloud();
          this.state.isDiaryReading = false;
          this._updateDiaryReadBtnUI(false);
        } else {
          const cur = getCurChar();
          if (this.audio.isMuted) {
            const muteToast = cur.id === 'shiro'
              ? "🔇 マナーモード中のため字幕のみ進むホ！"
              : (cur.id === 'meechu'
                  ? "🔇 マナーモード中のため字幕のみ進むよ♡"
                  : "🔇 マナーモード中のため字幕のみ進むニャ♪");
            Toast.show(muteToast, "info", 2500);
          }

          this.state.isDiaryReading = true;
          this._updateDiaryReadBtnUI(true);
          this.audio.readDiarySeamless(latestText, null, null, () => {
            this.state.isDiaryReading = false;
            this._updateDiaryReadBtnUI(false);
          });
        }
      }
    });
  },

  _switchStudioTab(tab) {
    const diaryPage = document.getElementById('studio-diary-single-page');
    const chatPage = document.getElementById('studio-chat-single-page');
    if (!diaryPage || !chatPage) return;

    if (tab === 'chat') {
      diaryPage.style.display = 'none';
      chatPage.style.display = 'flex';
    } else {
      diaryPage.style.display = 'flex';
      chatPage.style.display = 'none';
    }
  },

  openBookStudio() {
    this.state.studioDateKeys = TimeProvider.getAllActiveDateKeys();
    const timeInfo = TimeProvider.getCurrentInfo();
    const todayKey = timeInfo.lifeLogKey;
    const todayDiary = StorageManager.getDiary(todayKey);
    const isTodayProper = StorageManager.isProperDiary(todayDiary);

    if (!timeInfo.isEvening && !isTodayProper) {
      const properIdx = this.state.studioDateKeys.findIndex(k => {
        const d = StorageManager.getDiary(k);
        return StorageManager.isProperDiary(d);
      });
      this.state.studioCurrentDateIdx = (properIdx >= 0) ? properIdx : 0;
    } else {
      this.state.studioCurrentDateIdx = 0;
    }

    this.state.studioActiveTab = 'diary';
    document.querySelectorAll('#studio-tab-bar .studio-tab-btn').forEach(b => {
      b.classList.toggle('is-active', b.dataset.tab === 'diary');
    });
    this._switchStudioTab('diary');

    const studioWin = document.querySelector('.book-studio-window');
    if (studioWin) studioWin.scrollTop = 0;

    this._renderStudioDiaryPage();
    document.getElementById('book-studio-modal')?.classList.add('is-open');
  },

  async _renderStudioDiaryPage() {
    const pageContainer = document.getElementById('studio-diary-single-page');
    const chatContainer = document.getElementById('studio-chat-single-page');
    const pageIndicator = document.getElementById('studio-page-indicator');
    const prevBtn = document.getElementById('btn-studio-prev-page');
    const nextBtn = document.getElementById('btn-studio-next-page');

    if (!pageContainer) return;

    const dateKeys = this.state.studioDateKeys;
    const curIdx = this.state.studioCurrentDateIdx;
    const curDateKey = dateKeys[curIdx] || TimeProvider.getCurrentInfo().lifeLogKey;
    const fullDate = TimeProvider.formatDateKeyToFull(curDateKey);

    const timeInfo = TimeProvider.getCurrentInfo();
    const isToday = (curDateKey === timeInfo.lifeLogKey);
    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');
    const isMeechu = (cur.id === 'meechu');
    const iconChar = isShiro ? '🦉' : (isMeechu ? '💋' : '🐾');
    const iconBadge = iconChar;
    const endingChar = isShiro ? 'ホ！' : (isMeechu ? 'よ♡' : 'ニャ！');

    if (pageIndicator) pageIndicator.textContent = `${curIdx + 1} / ${dateKeys.length} 日目`;
    if (prevBtn) prevBtn.disabled = (curIdx >= dateKeys.length - 1);
    if (nextBtn) nextBtn.disabled = (curIdx <= 0);

    const diary = StorageManager.getDiary(curDateKey, cur.id);
    const isProper = StorageManager.isProperDiary(diary);

    const photoPool = await StorageManager.getDailyPhotoPoolAsync(curDateKey, cur.id);
    const dayLogs = await StorageManager.getDailyLogsAsync(curDateKey, cur.id);

    const chatTabBtn = document.getElementById('tab-btn-chat');
    if (chatTabBtn) {
      chatTabBtn.textContent = `💬 会話ログ（${dayLogs.length}件）`;
    }

    if (chatContainer) {
      if (dayLogs.length === 0) {
        chatContainer.innerHTML = `
          <div class="studio-chat-sheet">
            <div class="studio-chat-header">
              <span class="studio-chat-date-title">📅 ${fullDate} の会話記録</span>
              <span class="studio-chat-count-badge">0 件</span>
            </div>
            <div style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; color:#94a3b8; font-size:12.5px; font-weight:700; gap:8px;">
              <span>💬 この日の会話ログはありません${isShiro ? 'ホ。' : (isMeechu ? 'よ。' : 'ニャ。')}</span>
            </div>
          </div>
        `;
      } else {
        chatContainer.innerHTML = `
          <div class="studio-chat-sheet">
            <div class="studio-chat-header">
              <span class="studio-chat-date-title">📅 ${fullDate} の会話記録</span>
              <span class="studio-chat-count-badge">${dayLogs.length} 件</span>
            </div>
            <div class="studio-chat-scroll-area">
              ${dayLogs.map(item => `
                <div class="studio-chat-row ${item.role === 'model' ? 'model' : 'user'}">
                  <span class="studio-chat-time">${item.role === 'model' ? (cur.title || cur.name) : cur.ownerCall} (${item.time || ''})</span>
                  <div class="studio-chat-bubble">${item.text || ''}</div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }
    }

    const prevLogCount = diary?.logCountAtSave || 0;
    const hasNewLogs = (dayLogs && dayLogs.length > prevLogCount);

    if (isToday && !isProper) {
      if (timeInfo.isEvening) {
        pageContainer.innerHTML = `
          <div style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; background:#fffaf5; border:2px dashed #fed7aa; border-radius:20px; padding:24px 18px; text-align:center; gap:12px;">
            <div style="font-size:48px; filter:drop-shadow(0 2px 8px rgba(234,88,12,0.2));">${iconChar}🌙</div>
            <div style="font-size:15px; font-weight:900; color:#9a3412;">📅 ${fullDate}</div>
            <div style="font-size:13.5px; font-weight:900; color:#c2410c;">そろそろ今日の日記をまとめる時間だ${endingChar}</div>
            <div style="font-size:11.5px; color:#ea580c; line-height:1.6; max-width:320px;">
              今日の記録ログ（${dayLogs.length}件）とお写真（${photoPool.length}枚）を記録した${endingChar}<br>
              下のボタンを押すと、今日の楽しい思い出をぎゅっと日誌にまとめます${endingChar}
            </div>
            <button type="button" id="btn-create-today-now" style="background:linear-gradient(135deg, #f97316, #ea580c); color:#ffffff; border:none; padding:10px 22px; border-radius:14px; font-size:12.5px; font-weight:900; cursor:pointer; box-shadow:0 4px 12px rgba(234, 88, 12, 0.3);">✍️ 今日の日記をまとめる${endingChar}</button>
          </div>
        `;
        document.getElementById('btn-create-today-now')?.addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = isShiro ? "一生懸命書いてるホ…📖" : (isMeechu ? "心を込めて書きよるよ…📖" : "一生懸命書いてるニャ…📖");
          await this._rescueCreateDiaryForDate(curDateKey, fullDate, dayLogs);
        });
      } else {
        pageContainer.innerHTML = `
          <div style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; background:#fffaf5; border:2px dashed #fed7aa; border-radius:20px; padding:24px 18px; text-align:center; gap:12px;">
            <div style="font-size:48px; filter:drop-shadow(0 2px 8px rgba(234,88,12,0.2));">${iconChar}☀️</div>
            <div style="font-size:15px; font-weight:900; color:#9a3412;">📅 ${fullDate}</div>
            <div style="font-size:13.5px; font-weight:900; color:#c2410c;">今日は楽しくお話し中だ${endingChar}</div>
            <div style="font-size:11.5px; color:#ea580c; line-height:1.6; max-width:320px;">
              ただいま会話ログ（${dayLogs.length}件）とお写真（${photoPool.length}枚）を記録中だ${endingChar}<br>
              夜20時以降になったら『今日の日記書いて』と話しかけてね${endingChar}<br>
              ◀ 下の『前の日』ボタンで過去の記録アルバムをめくれます${endingChar}
            </div>
          </div>
        `;
      }
      return;
    }

    if (!isToday && !isProper) {
      const hasLogs = (dayLogs && dayLogs.length >= 2);
      pageContainer.innerHTML = `
        <div style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; background:#fffaf5; border:2px dashed #fed7aa; border-radius:20px; padding:24px 18px; text-align:center; gap:12px;">
          <div style="font-size:46px; filter:drop-shadow(0 2px 8px rgba(234,88,12,0.2));">${iconChar}📖</div>
          <div style="font-size:15px; font-weight:900; color:#9a3412;">📅 ${fullDate}</div>
          <div style="font-size:13px; font-weight:900; color:#c2410c;">まだ記録が書かれていません${endingChar}</div>
          <div style="font-size:11.5px; color:#ea580c; line-height:1.6; max-width:320px;">
            ${hasLogs 
              ? `この日の記録ログ（${dayLogs.length}件）とお写真（${photoPool.length}枚）が大切に保管されています${endingChar}下のボタンを押すと、思い出をぎゅっと絵日記にまとめます${endingChar}` 
              : `この日はまだお話し記録がありません${isShiro ? 'ホ。' : (isMeechu ? 'よ。' : 'ニャ。')}`}
          </div>
          ${hasLogs ? `
            <button type="button" id="btn-rescue-create-diary" style="background:linear-gradient(135deg, #f97316, #ea580c); color:#ffffff; border:none; padding:10px 22px; border-radius:14px; font-size:12.5px; font-weight:900; cursor:pointer; box-shadow:0 4px 12px rgba(234, 88, 12, 0.3);">✍️ この日の絵日記を書く${endingChar}（${fullDate}）</button>
          ` : `
            <button type="button" id="btn-empty-create-diary" style="background:#ffedd5; border:1.5px solid #ea580c; color:#c2410c; padding:8px 18px; border-radius:12px; font-size:12px; font-weight:900; cursor:pointer;">✍️ 新しく書く${endingChar}</button>
          `}
        </div>
      `;

      document.getElementById('btn-rescue-create-diary')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = isShiro ? "一生懸命書いてるホ…📖" : (isMeechu ? "心を込めて書きよるよ…📖" : "一生懸命書いてるニャ…📖");
        await this._rescueCreateDiaryForDate(curDateKey, fullDate, dayLogs);
      });

      document.getElementById('btn-empty-create-diary')?.addEventListener('click', async () => {
        let dummyText = `今日もおやびんと一緒に過ごせて幸せな一日だったニャン🐾`;
        let comment = "おやびん大好きニャ！";
        if (isShiro) {
          dummyText = `今日も助手と一緒に充実した研究活動を行えたホ！`;
          comment = "助手を信頼しているホ！";
        } else if (isMeechu) {
          dummyText = `今日もミッキーさんと一緒に寄り添って過ごせて幸せな一日やったよ♡`;
          comment = "ミッキーさん、大好きよ♡";
        }

        await StorageManager.saveDiary(dummyText, curDateKey, fullDate, null, 0, comment, cur.id);
        this._renderStudioDiaryPage();
        this._updateStorageMonitorUI();
      });
      return;
    }

    const hasPhotos = (photoPool && photoPool.length > 0);
    const mainPhoto = hasPhotos ? photoPool[0].base64 : null;

    let sketchIcon = '🐾☀️';
    if (isShiro) {
      sketchIcon = diary.weather === '快晴' ? '🦉☀️' : (diary.weather === '雨' ? '🦉🌧️' : '🦉🔭');
    } else if (isMeechu) {
      sketchIcon = diary.weather === '快晴' ? '💋☀️' : (diary.weather === '雨' ? '💋🌧️' : '💋🌸');
    } else {
      sketchIcon = diary.weather === '快晴' ? '🐾☀️' : (diary.weather === '雨' ? '🐾☔' : '🐾🌸');
    }

    let sketchTitle = `クロのお絵描きスケッチ（クロ 筆）`;
    let sketchSubtitle = `『写真の代わりにクロが一生懸命お絵描きしたニャン♪』`;
    if (isShiro) {
      sketchTitle = `本日の観測スケッチ（ホウ博士 筆）`;
      sketchSubtitle = `『今日は写真の代わりにボクがスケッチを描いたホ！』`;
    } else if (isMeechu) {
      sketchTitle = `本日の想い出スケッチ（みーちゅ 筆）`;
      sketchSubtitle = `『お写真の代わりに、うちが心を込めて描いたよ♡』`;
    }

    const commentDisp = diary.partnerComment || diary.kuroComment || "";

    pageContainer.innerHTML = `
      <div class="book-page-sheet">
        <div class="book-page-header">
          <span class="book-date-title">📅 ${diary.fullDate}</span>
          <div class="book-meta-tags">
            ${hasNewLogs ? `<button type="button" class="btn-read-aloud" id="btn-update-with-night-logs" style="background:linear-gradient(135deg, #0284c7, #0369a1);">📝 夜の記録も追加更新</button>` : ''}
            <button type="button" class="btn-read-aloud" id="btn-read-diary-aloud">${this.state.isDiaryReading ? '🛑 朗読ストップ' : `🔊 ${cur.name}が読む${isShiro ? 'ホ♪' : (isMeechu ? 'よ♡' : 'ニャ♪')}`}</button>
            <button type="button" class="book-btn-del-entry" id="btn-del-cur-diary">🗑️ 削除</button>
          </div>
        </div>

        ${hasPhotos ? `
          <div class="diary-photo-duo-container">
            <div class="photo-duo-left" id="book-photo-box">
              <img src="${mainPhoto}" class="book-photo-img"><span class="book-photo-zoom-hint">🔍 原本拡大</span>
            </div>
            <div class="photo-duo-right">
              <div class="duo-right-header"><span>📷 スナップ一覧（${photoPool.length}枚）</span></div>
              <div class="duo-right-grid-horizontal">
                ${photoPool.map((p, idx) => `
                  <div class="snap-grid-item ${idx === 0 ? 'is-selected' : ''}" data-idx="${idx}">
                    <img src="${p.base64}" class="snap-grid-img">
                    <button type="button" class="btn-snap-del" data-del="${idx}">✕</button>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        ` : `
          <div class="diary-sketch-duo-container">
            <div class="sketch-art-box">
              <span class="sketch-icon-stamp">${sketchIcon}</span>
              <div class="sketch-text-box">
                <span class="sketch-title">🎨 ${sketchTitle}</span>
                <span class="sketch-subtitle">${sketchSubtitle}</span>
              </div>
            </div>
            <button type="button" class="btn-sketch-add-photo" id="btn-sketch-upload-trigger">📷 写真を貼る</button>
          </div>
        `}

        <div class="book-content-box">
          <textarea class="book-diary-textarea" id="studio-diary-text">${diary.content}</textarea>
        </div>

        <div class="studio-diary-comment-box">
          <span class="studio-diary-comment-label">${iconBadge} ${cur.title || cur.name}のひとこと:</span>
          <textarea class="studio-diary-comment-textarea" id="studio-diary-comment" rows="2" placeholder="（ひとこと記録なし）">${commentDisp}</textarea>
        </div>
      </div>
    `;

    document.getElementById('btn-update-with-night-logs')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "追加お話しを要約中…📝";
      await this._rescueCreateDiaryForDate(curDateKey, fullDate, dayLogs);
    });

    document.getElementById('studio-diary-text')?.addEventListener('input', async (e) => {
      diary.content = e.target.value;
      await StorageManager.saveDiary(diary.content, curDateKey, diary.fullDate, null, diary.logCountAtSave, diary.partnerComment || diary.kuroComment, cur.id);
    });

    document.getElementById('studio-diary-comment')?.addEventListener('input', async (e) => {
      diary.partnerComment = e.target.value;
      diary.kuroComment = e.target.value;
      await StorageManager.saveDiary(diary.content, curDateKey, diary.fullDate, null, diary.logCountAtSave, diary.partnerComment, cur.id);
    });

    document.getElementById('book-photo-box')?.addEventListener('click', () => {
      if (mainPhoto) this.openPhotoLightbox(mainPhoto, `📖 ${diary.fullDate} の思い出写真`);
    });

    document.getElementById('btn-sketch-upload-trigger')?.addEventListener('click', () => {
      document.getElementById('camera-photo-input')?.click();
    });

    document.getElementById('btn-del-cur-diary')?.addEventListener('click', () => {
      if (window.confirm(`「${diary.fullDate}」の日記を削除しますか？\n（※会話ログやお写真はそのまま安全に残ります）`)) {
        let allDiaries = StorageManager.loadAllDiaries(cur.id);
        allDiaries = allDiaries.filter(d => d.dateKey !== curDateKey);
        StorageManager.saveAllDiaries(allDiaries, cur.id);
        this._renderStudioDiaryPage();
        this._updateStorageMonitorUI();
      }
    });

    pageContainer.querySelectorAll('.snap-grid-item').forEach(item => {
      item.onclick = (e) => {
        if (e.target.closest('.btn-snap-del')) return;
        const selectedIdx = parseInt(item.dataset.idx, 10);
        if (selectedIdx > 0 && selectedIdx < photoPool.length) {
          StorageManager.reorderDailyPhotoPool(curDateKey, selectedIdx, 0, cur.id);
          this._renderStudioDiaryPage();
        }
      };
    });

    pageContainer.querySelectorAll('.btn-snap-del').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        if (window.confirm("この写真を削除しますか？\n（※スマホのストレージからも完全に消去されます）")) {
          const delIdx = parseInt(btn.dataset.del, 10);
          await StorageManager.removePhotoFromDailyPool(curDateKey, delIdx, cur.id);
          this._renderStudioDiaryPage();
          this._updateStorageMonitorUI();
          Toast.show("写真を完全に消去しました🗑️", "info", 1800);
        }
      };
    });
  },

  async _rescueCreateDiaryForDate(targetDateKey, targetFullDate, dayLogs) {
    const cur = getCurChar();
    let waitMsg = `記録を一生懸命書いているニャ…📖`;
    if (cur.id === 'shiro') waitMsg = `記録を一生懸命書いているホ…📖`;
    else if (cur.id === 'meechu') waitMsg = `記録を心を込めて書きよるよ…📖`;

    Toast.show(waitMsg, "info");
    const res = await this.ai.generateDailyDiarySummary(dayLogs, targetDateKey, targetFullDate);
    if (res.success && res.diaryText) {
      await StorageManager.saveDiary(res.diaryText, targetDateKey, targetFullDate, res.selectedPhoto, dayLogs.length, res.kuroComment, cur.id);
      let doneMsg = `記録をまとめあげたニャ！📖✨`;
      if (cur.id === 'shiro') doneMsg = `記録をまとめあげたホ！📖✨`;
      else if (cur.id === 'meechu') doneMsg = `記録を綺麗にまとめたよ！📖✨`;

      Toast.show(doneMsg, "success");
      this._renderStudioDiaryPage();
      this._updateStorageMonitorUI();
    } else {
      Toast.show("記録の作成に失敗しました。通信状態を確認してください", "error");
      this._renderStudioDiaryPage();
    }
  },

  _updateDiaryReadBtnUI(reading) {
    const btn = document.getElementById('btn-read-diary-aloud');
    const cur = getCurChar();
    const ending = cur.id === 'shiro' ? 'ホ♪' : (cur.id === 'meechu' ? 'よ♡' : 'ニャ♪');
    if (btn) btn.textContent = reading ? "🛑 朗読ストップ" : `🔊 ${cur.name}が読む${ending}`;
  },

  _bindCustomSettingsUI() {
    document.querySelectorAll('#character-selector-segment-group .segment-btn').forEach(btn => {
      btn.onclick = () => {
        this.switchActiveCharacter(btn.dataset.charId);
      };
    });

    document.querySelectorAll('.theme-card-btn').forEach(btn => {
      btn.onclick = () => {
        const theme = btn.dataset.themeVal;
        this.applyTheme(theme);
        this.audio.playEffect('aizuchi');
        const cur = getCurChar();
        let toastMsg = "お部屋のテーマを切り替えたニャン♪🎨✨";
        if (cur.id === 'shiro') toastMsg = "お部屋のテーマを切り替えたホ！🎨✨";
        else if (cur.id === 'meechu') toastMsg = "お部屋のテーマを切り替えたよ♡🎨✨";

        Toast.show(toastMsg, "success", 2000);
      };
    });

    document.querySelectorAll('.voice-chip-btn').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('.voice-chip-btn').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        const spk = parseInt(btn.dataset.voiceId, 10);
        const cur = getCurChar();
        localStorage.setItem(`kuro_voice_speaker_id_${cur.id}`, String(spk));
        localStorage.setItem('kuro_voice_speaker_id', String(spk));
        this.audio.playEffect('aizuchi');
      };
    });

    const bindSegment = (groupId, storageKey, activeClass = 'pink') => {
      const container = document.getElementById(groupId);
      if (!container) return;
      container.querySelectorAll('.segment-btn').forEach(btn => {
        btn.onclick = () => {
          container.querySelectorAll('.segment-btn').forEach(b => b.classList.remove('is-active', 'pink', 'blue', 'orange'));
          btn.classList.add('is-active', activeClass);
          const val = btn.dataset.feedbackVal || btn.dataset.timerSoundVal || btn.dataset.accStyleVal || btn.dataset.countVal || btn.dataset.talkLen || btn.dataset.chatterVal;
          localStorage.setItem(storageKey, val);
          this.audio.playEffect('aizuchi');
        };
      });
    };

    bindSegment('talk-length-segment-group', 'kuro_talk_length', 'pink');
    bindSegment('chatter-frequency-segment-group', 'kuro_chatter_frequency', 'normal', 'pink');
    bindSegment('feedback-segment-group', 'kuro_button_feedback', 'voice', 'pink');
    bindSegment('timer-sound-segment-group', 'kuro_timer_sound', 'blue');
    bindSegment('acc-style-segment-group', 'kuro_acc_style', 'both', 'pink');
    bindSegment('news-count-segment-group', 'kuro_news_count', '2', 'blue');
    bindSegment('spot-count-segment-group', 'kuro_spot_count', '2', 'blue');
  },

  _bindGlassesAdjusterUI() {
    const modal = document.getElementById('glasses-adjust-modal');
    const overlay = document.getElementById('adjust-glasses-overlay');

    const applyPreviewTransform = (c) => {
      if (!overlay) return;
      overlay.style.display = 'block';
      overlay.style.bottom = `${c.y}px`;
      overlay.style.left = `calc(50% + ${c.x}px)`;
      overlay.style.transform = `translateX(-50%) scale(${c.scale}) rotate(${c.rotate}deg)`;
    };

    const updateSliders = (tab) => {
      const cur = getCurChar();
      const defaultCoords = cur.defaultAccessoryCoords || StorageManager.defaultGlassesCoordsKuro;
      const c = this.avatar?.glassesCoords[tab] || defaultCoords[tab] || { x: 0, y: 120, scale: 1.0, rotate: 0 };
      document.getElementById('adj-x').value = c.x; document.getElementById('adj-x-val').textContent = c.x;
      document.getElementById('adj-y').value = c.y; document.getElementById('adj-y-val').textContent = c.y;
      document.getElementById('adj-scale').value = c.scale; document.getElementById('adj-scale-val').textContent = c.scale;
      document.getElementById('adj-rotate').value = c.rotate; document.getElementById('adj-rotate-val').textContent = `${c.rotate}°`;
      applyPreviewTransform(c);
    };

    document.querySelectorAll('.adjust-tab-btn').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('.adjust-tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.state.activeAdjustTab = btn.dataset.tab;
        const cur = getCurChar();
        const pfx = cur.imagePrefix || "";
        const previewImg = document.getElementById('adjust-cat-img');
        if (previewImg) {
          previewImg.src = `${pfx}${this.state.activeAdjustTab}.png`;
          if (cur.id === 'shiro' || cur.id === 'meechu') previewImg.classList.add('is-png');
        }
        updateSliders(this.state.activeAdjustTab);
      };
    });

    ['adj-x', 'adj-y', 'adj-scale', 'adj-rotate'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => {
        const c = {
          x: parseInt(document.getElementById('adj-x').value, 10),
          y: parseInt(document.getElementById('adj-y').value, 10),
          scale: parseFloat(document.getElementById('adj-scale').value),
          rotate: parseInt(document.getElementById('adj-rotate').value, 10)
        };
        if (this.avatar) {
          this.avatar.glassesCoords[this.state.activeAdjustTab] = c;
          this.avatar.applyAllFramesTransform();
        }
        applyPreviewTransform(c);
        document.getElementById(`${id}-val`).textContent = (id === 'adj-rotate') ? `${c.rotate}°` : c[id.replace('adj-', '')];
      });
    });

    document.getElementById('open-glasses-adjust-btn')?.addEventListener('click', () => {
      document.getElementById('modal-overlay').style.display = 'none';
      modal?.classList.add('is-open');
      const cur = getCurChar();
      const pfx = cur.imagePrefix || "";
      const previewImg = document.getElementById('adjust-cat-img');
      if (previewImg) {
        previewImg.src = `${pfx}${this.state.activeAdjustTab}.png`;
        if (cur.id === 'shiro' || cur.id === 'meechu') previewImg.classList.add('is-png');
      }
      this.avatar?._renderAllAccessories();
      updateSliders(this.state.activeAdjustTab);
    });
    document.getElementById('close-adjust-btn')?.addEventListener('click', () => modal?.classList.remove('is-open'));

    document.getElementById('btn-adjust-reset')?.addEventListener('click', () => {
      const cur = getCurChar();
      const defaultCoords = cur.defaultAccessoryCoords || StorageManager.defaultGlassesCoordsKuro;
      const def = defaultCoords[this.state.activeAdjustTab] || { x: 0, y: 120, scale: 1.0, rotate: 0 };
      if (this.avatar) {
        this.avatar.glassesCoords[this.state.activeAdjustTab] = { ...def };
        this.avatar.applyAllFramesTransform();
      }
      updateSliders(this.state.activeAdjustTab);
      const resetMsg = cur.id === 'shiro' ? "初期位置にリセットしたホ！" : (cur.id === 'meechu' ? "初期位置に戻したよ♡" : "初期位置にリセットしたニャ！");
      Toast.show(resetMsg, "info");
    });

    document.getElementById('btn-adjust-save')?.addEventListener('click', () => {
      if (this.avatar) StorageManager.saveGlassesCoords(this.avatar.glassesCoords);
      const cur = getCurChar();
      const saveAck = cur.id === 'shiro' ? "装飾位置を保存したホ！✨" : (cur.id === 'meechu' ? "装飾位置を保存したよ♡✨" : "装飾位置を保存したニャン！✨");
      Toast.show(saveAck, "success");
    });
  },

  _bindEyelidSettingsUI() {
    const btnSave = document.getElementById('btn-save-eyelid-settings');
    const accordion = document.getElementById('eyelid-adjust-accordion');
    if (!btnSave) return;

    if (accordion) {
      accordion.addEventListener('toggle', () => {
        this.state.isCalibratingEyelid = accordion.open;
        if (this.avatar?.wrapper) {
          this.avatar.wrapper.classList.toggle('is-calibrating-eyelids', accordion.open);
        }
        if (this.avatar) this.avatar.applyEyelidTransforms();
      });
    }

    ['adj-eyelid-y', 'adj-eyelid-x', 'adj-eyelid-gap', 'adj-eyelid-size', 'adj-eyelid-rotate'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => {
        this.state.isCalibratingEyelid = true;
        if (this.avatar?.wrapper) {
          this.avatar.wrapper.classList.add('is-calibrating-eyelids');
        }

        const c = {
          y: parseInt(document.getElementById('adj-eyelid-y').value, 10),
          x: parseInt(document.getElementById('adj-eyelid-x').value, 10),
          gap: parseInt(document.getElementById('adj-eyelid-gap').value, 10),
          size: parseInt(document.getElementById('adj-eyelid-size').value, 10),
          rotate: parseInt(document.getElementById('adj-eyelid-rotate').value, 10)
        };
        if (this.avatar) {
          this.avatar.eyelidCoords = c;
          this.avatar.applyEyelidTransforms();
        }
        const valDisp = document.getElementById(`${id}-val`);
        if (valDisp) valDisp.textContent = (id === 'adj-eyelid-rotate') ? `${c.rotate}°` : document.getElementById(id).value;
      });
    });

    btnSave.onclick = () => {
      const c = {
        y: parseInt(document.getElementById('adj-eyelid-y').value, 10),
        x: parseInt(document.getElementById('adj-eyelid-x').value, 10),
        gap: parseInt(document.getElementById('adj-eyelid-gap').value, 10),
        size: parseInt(document.getElementById('adj-eyelid-size').value, 10),
        rotate: parseInt(document.getElementById('adj-eyelid-rotate').value, 10)
      };
      StorageManager.saveEyelidCoords(c);
      if (this.avatar) {
        this.avatar.eyelidCoords = c;
        this.avatar.applyEyelidTransforms();
      }
      const cur = getCurChar();
      let ack = "まぶた位置・傾きを保存したニャ！👁️✨";
      if (cur.id === 'shiro') ack = "まぶた位置・傾きを保存したホ！👁️✨";
      else if (cur.id === 'meechu') ack = "まぶた位置・傾きを保存したよ♡👁️✨";
      Toast.show(ack, "success");
    };
  },

  _renderMemories() {
    const container = document.getElementById('memory-list-container');
    if (!container) return;
    container.innerHTML = '';

    this.memories.forEach((mem, idx) => {
      const item = document.createElement('div');
      item.className = 'memory-item';

      if (this.state.editingMemoryIdx === idx) {
        item.innerHTML = `
          <div class="memory-edit-box">
            <input type="text" class="memory-edit-input" id="edit-mem-input-${idx}" value="${mem}">
            <button type="button" class="mem-btn-save" id="btn-save-mem-${idx}">保存</button>
            <button type="button" class="mem-btn-cancel" id="btn-cancel-mem-${idx}">取消</button>
          </div>
        `;
        const saveAction = () => {
          const val = document.getElementById(`edit-mem-input-${idx}`)?.value.trim();
          if (val) {
            this.memories[idx] = val;
            StorageManager.saveMemories(this.memories);
            this.state.editingMemoryIdx = null;
            this._renderMemories();
            const cur = getCurChar();
            let ack = "記憶を更新したニャン！✏️✨";
            if (cur.id === 'shiro') ack = "記憶を更新したホ！✏️✨";
            else if (cur.id === 'meechu') ack = "記憶を更新したよ♡✏️✨";
            Toast.show(ack, "success");
          }
        };
        item.querySelector(`#btn-save-mem-${idx}`).onclick = saveAction;
        item.querySelector(`#edit-mem-input-${idx}`).onkeydown = (e) => { if (e.key === 'Enter') saveAction(); };
        item.querySelector(`#btn-cancel-mem-${idx}`).onclick = () => {
          this.state.editingMemoryIdx = null;
          this._renderMemories();
        };
      } else {
        item.innerHTML = `
          <div class="memory-text-view">📌 ${mem}</div>
          <div class="memory-actions">
            <button class="mem-btn mem-btn-edit" id="btn-edit-mem-${idx}" title="編集">✏️</button>
            <button class="mem-btn mem-btn-del" id="btn-del-mem-${idx}" title="削除">🗑️</button>
          </div>
        `;
        item.querySelector(`#btn-edit-mem-${idx}`).onclick = () => {
          this.state.editingMemoryIdx = idx;
          this._renderMemories();
        };
        item.querySelector(`#btn-del-mem-${idx}`).onclick = () => {
          if (window.confirm(`「${mem}」を削除しますか？`)) {
            this.memories.splice(idx, 1);
            StorageManager.saveMemories(this.memories);
            this._renderMemories();
          }
        };
      }
      container.appendChild(item);
    });
  },

  _bindUI() {
    document.getElementById('force-refresh-btn')?.addEventListener('click', () => this.forceRefreshApp());
    document.getElementById('diag-force-reload-btn')?.addEventListener('click', () => this.forceRefreshApp());
    document.getElementById('btn-download-backup')?.addEventListener('click', () => StorageManager.downloadDataPackage());

    /* ★ 孤立ゴミ写真・残骸の完全物理クリーンアップ実行ボタン */
    document.getElementById('btn-deep-clean-storage')?.addEventListener('click', async () => {
      const cur = getCurChar();
      if (!window.confirm("現在の日記やお写真（大切なデータ）は100%保護されます。\nすでに削除されたゴミデータ残骸のみをスマホから完全物理消去して容量を空けますか？")) return;
      Toast.show("ストレージ残骸を安全に最適化中…🧹", "info", 2000);
      const purged = await StorageManager.purgeOrphanPhotosSafely();
      this._updateStorageMonitorUI();
      let ack = `最適化完了！ゴミ写真残骸（${purged}日分）を完全に消去して容量を空けたニャ！🐾✨`;
      if (cur.id === 'shiro') ack = `最適化完了！ゴミデータ（${purged}日分）を完全に消去して容量を解放したホ！🦉✨`;
      else if (cur.id === 'meechu') ack = `最適化完了！不要な残骸（${purged}日分）を綺麗に消して容量をスッキリさせたよ♡🐾✨`;
      Toast.show(ack, "success", 4000);
    });

    document.getElementById('top-mute-btn')?.addEventListener('click', () => {
      this.resetActivityTimer();
      if (!this.audio) return;
      const newMuted = !this.audio.isMuted;
      this.audio.setMuted(newMuted);
      this._updateMuteUI();

      const cur = getCurChar();
      if (newMuted) {
        let muteToast = "マナーモード（消音）にしたニャ！🐾";
        if (cur.id === 'shiro') muteToast = "マナーモード（消音）にしたホ！🦉";
        else if (cur.id === 'meechu') muteToast = "マナーモード（消音）にしたよ♡🐾";
        Toast.show(muteToast, "info", 2000);
      } else {
        let soundToast = "声でお話しするニャン♪🐾";
        if (cur.id === 'shiro') soundToast = "音声出力を再開したホ！🦉";
        else if (cur.id === 'meechu') soundToast = "声でお話しするね♡🐾";
        Toast.show(soundToast, "success", 2000);
        this.audio.playEffect('aizuchi');
      }
    });

    const restoreInput = document.getElementById('file-input-restore');
    document.getElementById('btn-trigger-restore')?.addEventListener('click', () => restoreInput?.click());
    restoreInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const success = await StorageManager.importAndReplaceDataPackage(JSON.parse(evt.target.result));
          if (success !== false) {
            this.memories = StorageManager.loadMemories(getCurChar().defaultMemories);
            this._renderMemories();
            this._renderFaceDirectoryUI();
            this._restoreTimelineHistory();
            this._updateStorageMonitorUI();
            this._updateCharacterUI();
            this._syncEyelidInputsToActiveChar();
            this._updateMuteUI();
            this.updateTopHeaderClockWeatherUI();
            const cur = getCurChar();
            let restoreAck = "全データを安全に仕分け復元したニャ！🎉";
            if (cur.id === 'shiro') restoreAck = "全データを安全に仕分け復元したホ！🎉";
            else if (cur.id === 'meechu') restoreAck = "全データを綺麗に復元したよ！🎉♡";
            Toast.show(restoreAck, "success");
          }
        } catch(err) {
          Toast.show("読み込み失敗: " + err.message, "error");
        }
      };
      reader.readAsText(file);
      restoreInput.value = '';
    });

    const mergeMemoriesInput = document.getElementById('file-input-merge-memories');
    document.getElementById('btn-trigger-merge-memories')?.addEventListener('click', () => mergeMemoriesInput?.click());
    mergeMemoriesInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const res = await StorageManager.importAndMergeMemoriesAndDictionaryPackage(JSON.parse(evt.target.result));
          if (res && res.success) {
            this.memories = StorageManager.loadMemories(getCurChar().defaultMemories);
            this._renderMemories();
            this._updateStorageMonitorUI();
            const cur = getCurChar();
            let ack = `記憶帳（${res.updatedMemCount}件）と音声辞書を安全に更新したニャン♪🐾✨`;
            if (cur.id === 'shiro') ack = `記憶帳（${res.updatedMemCount}件）と音声辞書を安全に更新したホ！🦉✨`;
            else if (cur.id === 'meechu') ack = `記憶帳（${res.updatedMemCount}件）と音声辞書を安全に更新したよ♡🐾✨`;
            Toast.show(ack, "success", 4000);
          }
        } catch(err) {
          Toast.show("更新失敗: " + err.message, "error");
        }
      };
      reader.readAsText(file);
      mergeMemoriesInput.value = '';
    });

    document.getElementById('btn-copy-home-coords')?.addEventListener('click', () => {
      const val = document.getElementById('home-coords-input')?.value.trim();
      if (!val) {
        Toast.show("座標が入力されていません", "error");
        return;
      }
      navigator.clipboard.writeText(val).then(() => {
        const cur = getCurChar();
        const copyAck = cur.id === 'shiro' ? "座標をコピーしたホ！📋" : (cur.id === 'meechu' ? "座標をコピーしたよ♡📋" : "座標をコピーしたニャ！📋");
        Toast.show(copyAck, "success");
      });
    });

    document.getElementById('btn-get-current-home')?.addEventListener('click', async () => {
      Toast.show("現在地を取得中…📍", "info");
      const ok = await LocationProvider.fetchLocationOnDemand(false);
      if (ok && LocationProvider.lat !== null) {
        const val = `${LocationProvider.lat.toFixed(6)}, ${LocationProvider.lon.toFixed(6)}`;
        document.getElementById('home-coords-input').value = val;
        LocationProvider.homeLat = LocationProvider.lat;
        LocationProvider.homeLon = LocationProvider.lon;
        localStorage.setItem('kuro_home_coords', val);
        const cur = getCurChar();
        const homeAck = cur.id === 'shiro' ? "現在地を拠点（自宅）にセットしたホ！🏠✨" : (cur.id === 'meechu' ? "現在地をお家にセットしたよ♡🏠✨" : "現在地を拠点（自宅）にセットしたニャ！🏠✨");
        Toast.show(homeAck, "success");
        this.updateTopHeaderClockWeatherUI();
      } else {
        Toast.show("現在地を取得できませんでした", "error");
      }
    });

    document.getElementById('btn-copy-work-coords')?.addEventListener('click', () => {
      const val = document.getElementById('work-coords-input')?.value.trim();
      if (!val) {
        Toast.show("会社の座標が入力されていません", "error");
        return;
      }
      navigator.clipboard.writeText(val).then(() => {
        const cur = getCurChar();
        const copyAck = cur.id === 'shiro' ? "会社の座標をコピーしたホ！📋" : (cur.id === 'meechu' ? "会社の座標をコピーしたよ♡📋" : "会社の座標をコピーしたニャ！📋");
        Toast.show(copyAck, "success");
      });
    });

    document.getElementById('btn-get-current-work')?.addEventListener('click', async () => {
      Toast.show("現在地を取得中…📍", "info");
      const ok = await LocationProvider.fetchLocationOnDemand(false);
      if (ok && LocationProvider.lat !== null) {
        const val = `${LocationProvider.lat.toFixed(6)}, ${LocationProvider.lon.toFixed(6)}`;
        document.getElementById('work-coords-input').value = val;
        LocationProvider.workLat = LocationProvider.lat;
        LocationProvider.workLon = LocationProvider.lon;
        localStorage.setItem('kuro_work_coords', val);
        const cur = getCurChar();
        const workAck = cur.id === 'shiro' ? "現在地を会社（職場）にセットしたホ！🏢✨" : (cur.id === 'meechu' ? "現在地を会社にセットしたよ♡🏢✨" : "現在地を会社（職場）にセットしたニャ！🏢✨");
        Toast.show(workAck, "success");
        this.updateTopHeaderClockWeatherUI();
      } else {
        Toast.show("現在地を取得できませんでした", "error");
      }
    });

    document.getElementById('diag-test-models-btn')?.addEventListener('click', async () => {
      const apiKey = AppCore.ai?.apiKey || localStorage.getItem('kuro_api_key');
      if (!apiKey) {
        Toast.show("APIキーを設定してください", "error");
        return;
      }
      for (const model of FIXED_LITE_MODELS) {
        const t0 = performance.now();
        try {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: "ping" }] }],
              generationConfig: { maxOutputTokens: 5 }
            })
          });
          const ms = Math.round(performance.now() - t0);
          if (res.ok) {
            Logger.log(`✅ [${model}] 導通OK (${ms}ms)`, "success");
          } else {
            Logger.log(`❌ [${model}] HTTPエラー ${res.status} (${ms}ms)`, "error");
          }
        } catch(err) {
          const ms = Math.round(performance.now() - t0);
          Logger.log(`❌ [${model}] 通信エラー: ${err.message} (${ms}ms)`, "error");
        }
      }
      const cur = getCurChar();
      Toast.show(cur.id === 'shiro' ? "モデル検証が完了したホ！🩺" : (cur.id === 'meechu' ? "モデル検証を完了したよ♡🩺" : "モデル検証が完了したニャ！🩺"), "success");
    });

    document.getElementById('btn-clear-chat-display')?.addEventListener('click', () => {
      if (window.confirm("画面の会話をお掃除しますか？（日記は残ります）")) {
        StorageManager.clearTimelineDisplayOnly();
        this._restoreTimelineHistory();
      }
    });

    document.getElementById('snack-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.resetActivityTimer();
      this.audio.stopListening();
      this.audio.unlockMasterAudio();
      this.state.snackCount++;
      this.audio.playEffect('snack');
      if (this.avatar) this.avatar.setEmotion('happy');

      const cur = getCurChar();
      const msg = cur.snackPhrases ? cur.snackPhrases(this.state.snackCount) : (this.state.snackCount >= 3 ? "ハフハフ…うまうまニャ！お腹いっぱい大満足ニャ〜極楽ニャン♡🐾" : "もぐもぐ…ちゅ〜る最高ニャ！🐟🐾");

      if (this.state.snackCount >= 3) { this.state.snackCount = 0; this.audio.playEffect('purr'); }
      this.audio.speak(msg, null, () => this.renderBubble('model', msg), () => {
        if (this.avatar && this.state.isRunning) this.avatar.setEmotion('idle');
      }, null, msg);
    });

    document.getElementById('transform-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio.playEffect('poof');
      if (this.avatar) {
        this.avatar.triggerPoofSmoke();
        const next = (this.avatar.mode === 'vector') ? 'real' : 'vector';
        this.avatar.applyMode(next);
        const cur = getCurChar();
        let tfAck = `姿を変身したニャン！✨（${next === 'real' ? 'リアル写真' : 'イラスト'}）`;
        if (cur.id === 'shiro') tfAck = `姿を変身したホ！✨（${next === 'real' ? 'リアル写真' : 'イラスト'}）`;
        else if (cur.id === 'meechu') tfAck = `姿を変身したよ♡✨（${next === 'real' ? 'リアル写真' : 'イラスト'}）`;

        Toast.show(tfAck, 'info');
      }
    });

    document.getElementById('mode-toggle-btn')?.addEventListener('click', () => {
      this.state.isAssistantMode = !this.state.isAssistantMode;
      localStorage.setItem('kuro_mode', this.state.isAssistantMode ? 'assistant' : 'pet');
      this._updateModeUI(true);
    });

    document.getElementById('stop-action-btn')?.addEventListener('click', () => {
      this.resetActivityTimer();
      this.cancelKitchenTimer(false);
      this.state.isShiritoriActive = false;

      const isThinking = this.state.isThinking || this.state.isProcessingInput;
      const isSpeaking = this.audio.isSpeaking || this.audio.isReadingAloud || this.state.isDiaryReading;
      const cur = getCurChar();

      if (isThinking) {
        this.ai.cancelActiveThought();
        this.audio.stopSpeaking();
        this.state.isThinking = false;
        this.state.isProcessingInput = false;

        const box = document.getElementById('chat-timeline');
        if (box) {
          if (box.lastElementChild && box.lastElementChild.classList.contains('model')) {
            box.lastElementChild.remove();
          }
          if (box.lastElementChild && box.lastElementChild.classList.contains('user')) {
            box.lastElementChild.remove();
          }
        }

        StorageManager.rollbackLastExchange(false);
        this._updateStorageMonitorUI();

        if (this.avatar) this.avatar.setEmotion('idle');
        const cancelMsg = cur.id === 'shiro' ? "直前の発言を取り消したホ！" : (cur.id === 'meechu' ? "直前の発言を取り消したよ♡" : "直前の発言を取り消したニャ！");
        Toast.show(cancelMsg, "info");
        const ack = cur.id === 'shiro' ? "うむ！🦉" : (cur.id === 'meechu' ? "はーい♡🐾" : "はーい！🐾");
        this.triggerActionVoice(ack, "↩️ いまのナシ！");
        return;
      }

      if (isSpeaking) {
        this.audio.stopReadingAloud();
        this.audio.stopSpeaking();
        this.state.isDiaryReading = false;
        this._updateDiaryReadBtnUI(false);

        const box = document.getElementById('chat-timeline');
        if (box) {
          if (box.lastElementChild) box.lastElementChild.remove();
          if (box.lastElementChild && box.lastElementChild.classList.contains('user')) {
            box.lastElementChild.remove();
          }
        }

        StorageManager.rollbackLastExchange(true);
        this._updateStorageMonitorUI();

        if (this.avatar) this.avatar.setEmotion('idle');
        const cancelMsg = cur.id === 'shiro' ? "いまの会話を取り消したホ！" : (cur.id === 'meechu' ? "いまの会話を取り消したよ♡" : "いまの会話を取り消したニャ！");
        Toast.show(cancelMsg, "info");
        const ack = cur.id === 'shiro' ? "うむ！🦉" : (cur.id === 'meechu' ? "はーい♡🐾" : "はーい！🐾");
        this.triggerActionVoice(ack, "↩️ いまのナシ！");
        return;
      }

      this.audio.stopSpeaking();
      this.state.isThinking = false;
      this.state.isProcessingInput = false;
      if (this.avatar) this.avatar.setEmotion('idle');
      const waitAck = cur.id === 'shiro' ? "指示を待っているホ！" : (cur.id === 'meechu' ? "お声を待っとるよ♡🐾" : "おやびんの声を待ってるニャン♪🐾");
      Toast.show(waitAck, "info");
      const ackVoice = cur.id === 'shiro' ? "うむ！🦉" : (cur.id === 'meechu' ? "はーい♡🐾" : "はーい！🐾");
      this.transitionTo('HEARING');
      const listenTag = cur.id === 'shiro' ? '👂 聴いてるホ♪' : (cur.id === 'meechu' ? '👂 聴いとるよ♡' : '👂 聴いてるニャ♪');
      this.triggerActionVoice(ackVoice, listenTag);
    });

    document.getElementById('pause-btn')?.addEventListener('click', () => {
      this.state.isRunning = !this.state.isRunning;
      const btn = document.getElementById('pause-btn');
      const wrap = document.getElementById('avatar-wrapper');
      const petContainer = document.getElementById('pet-container');
      const cur = getCurChar();

      btn?.classList.toggle('is-paused', !this.state.isRunning);
      const icon = document.getElementById('pause-icon');
      const txt = document.getElementById('pause-text');
      if (icon) icon.textContent = this.state.isRunning ? "🟢" : "🛑";
      if (txt) txt.textContent = this.state.isRunning ? "会話中" : "お休み中";

      if (!this.state.isRunning) {
        this.audio.stopListening();
        this.audio.stopSpeaking();
        this.audio.stopReadingAloud();
        this.cancelKitchenTimer(false);
        this.state.isThinking = false;
        this.state.isProcessingInput = false;
        this.state.isDiaryReading = false;
        this.state.isShiritoriActive = false;

        petContainer?.classList.add('is-paused-mode');
        this.transitionTo('PAUSED');

        if (this.avatar) {
          this.avatar.setEmotion('idle');
        }
        if (wrap) wrap.classList.add('is-sleeping');
        if (this.avatar) {
          this.avatar.applyEyelidTransforms();
          this.avatar.triggerYawn();
        }
      } else {
        petContainer?.classList.remove('is-paused-mode');
        if (wrap) wrap.classList.remove('is-sleeping');
        if (this.avatar) {
          this.avatar.setEmotion('idle');
          this.avatar.applyEyelidTransforms();
        }
        this.transitionTo('HEARING');

        let wakeMsg = "ふぁ〜あ…！おやびん、起きたニャン🐾";
        if (cur.id === 'shiro') wakeMsg = "ふぁ〜あ…！助手よ、目覚めたホ！どんな用件ホ？🦉";
        else if (cur.id === 'meechu') wakeMsg = "ん…ふぁ〜あ…♡ 起きたよ🐾";

        this.audio.speak(cur.wakeUpPhrase || wakeMsg, null, () => this.renderBubble('model', cur.wakeUpPhrase || wakeMsg), () => {
          if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) this.audio.startListening();
        }, null, cur.wakeUpPhrase || wakeMsg);
      }
    });

    document.getElementById('avatar-wrapper')?.addEventListener('click', (e) => {
      if (e.target.closest('#transform-btn') || e.target.closest('#snack-btn') || e.target.closest('#photo-action-btn') || e.target.closest('#kitchen-timer-widget') || e.target.closest('#btn-open-text-input')) return;
      this.resetActivityTimer();
      this.audio.unlockMasterAudio();

      const now = Date.now();
      if (now - this.state.lastStrokeTime < 2200) {
        this.state.strokeCombo++;
      } else {
        this.state.strokeCombo = 1;
      }
      this.state.lastStrokeTime = now;
      const combo = this.state.strokeCombo;

      const wrap = document.getElementById('avatar-wrapper');
      const rect = wrap ? wrap.getBoundingClientRect() : { top: 0, left: 0, height: 310, width: 320 };

      let clientX = e.clientX;
      let clientY = e.clientY;
      if ((clientX === undefined || clientX === 0) && e.touches && e.touches.length > 0) {
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
      } else if ((clientX === undefined || clientX === 0) && e.changedTouches && e.changedTouches.length > 0) {
        clientX = e.changedTouches[0].clientX;
        clientY = e.changedTouches[0].clientY;
      }

      let clickX = null;
      let clickY = null;
      let clickYRatio = 0.5;
      if (typeof clientX === 'number' && typeof clientY === 'number' && Number.isFinite(clientX) && Number.isFinite(clientY)) {
        clickX = clientX - rect.left;
        clickY = clientY - rect.top;
        clickYRatio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
      }

      const cur = getCurChar();

      let partMsg = "";
      if (typeof cur.petComboPhrases === 'function') {
        partMsg = cur.petComboPhrases(combo, clickYRatio);
      } else if (typeof cur.petTouchPhrases === 'function') {
        partMsg = cur.petTouchPhrases(clickYRatio);
      } else {
        partMsg = clickYRatio < 0.35 ? "お耳ピクピク！くすぐったくて気持ちいいニャン♪お膝に乗るニャ！🐾" : "あたまナデナデ大好きニャ〜おやびんのおなかの上に乗っちゃうニャ〜♡🐾";
      }

      if (combo >= 4) {
        this.audio.playEffect('bell');
      } else {
        this.audio.playEffect('purr');
      }

      if (this.avatar) {
        this.avatar.triggerComboEffect(combo, clickX, clickY);
        this.avatar.setEmotion('happy');
      }

      const comboBadge = combo >= 2 ? `【${combo}連続なでなで💖】 ` : "";
      Toast.show(comboBadge + partMsg, "success", 2200);
      setTimeout(() => { if (!this.audio.isSpeaking && this.avatar && this.state.isRunning) this.avatar.setEmotion('idle'); }, 1600);
    });

    document.getElementById('test-voice-btn')?.addEventListener('click', () => {
      const spk = this.getSpeakerId();
      const cur = getCurChar();
      let testLine = `おやびん、わたしは${cur.name}だニャン🐾`;
      if (cur.id === 'shiro') testLine = `助手よ、ボクは${cur.title || cur.name}だホ！🦉`;
      else if (cur.id === 'meechu') testLine = `ミッキーさん、うちは${cur.name}よ♡ 仲良くしてねぇ🐾`;

      this.audio.speak(testLine, spk, null, null, null, testLine);
    });
    document.getElementById('test-timer-sound-btn')?.addEventListener('click', () => {
      this.audio.playEffect(this.getTimerSound());
    });
    document.getElementById('voice-rate')?.addEventListener('input', (e) => {
      this.audio.setRate(parseFloat(e.target.value));
      document.getElementById('rate-val').textContent = parseFloat(e.target.value).toFixed(2);
    });

    document.getElementById('settings-btn')?.addEventListener('click', () => {
      this.resetActivityTimer();
      this.audio.stopListening();

      const modalCard = document.querySelector('.modal-card');
      if (modalCard) {
        modalCard.scrollTop = 0;
        if (typeof modalCard.scrollTo === 'function') {
          modalCard.scrollTo({ top: 0, behavior: 'instant' });
        }
      }

      document.getElementById('api-key-input').value = this.ai?.apiKey || localStorage.getItem('kuro_api_key') || '';
      document.getElementById('voicevox-key-input').value = localStorage.getItem('kuro_voicevox_key') || '';
      document.getElementById('home-coords-input').value = localStorage.getItem('kuro_home_coords') || '';
      document.getElementById('work-coords-input').value = localStorage.getItem('kuro_work_coords') || '';
      document.getElementById('voice-rate').value = this.audio?.rate || 1.05;
      document.getElementById('rate-val').textContent = (this.audio?.rate || 1.05).toFixed(2);

      const currentTheme = localStorage.getItem('kuro_theme') || 'normal';
      document.querySelectorAll('.theme-card-btn').forEach(btn => btn.classList.toggle('is-active', btn.dataset.themeVal === currentTheme));

      const currentSpeaker = String(this.getSpeakerId());
      document.querySelectorAll('.voice-chip-btn').forEach(btn => btn.classList.toggle('is-active', btn.dataset.voiceId === currentSpeaker));

      const syncSegment = (groupId, key, defaultVal, activeClass) => {
        const val = localStorage.getItem(key) || defaultVal;
        const container = document.getElementById(groupId);
        container?.querySelectorAll('.segment-btn').forEach(b => {
          const bVal = b.dataset.feedbackVal || b.dataset.timerSoundVal || b.dataset.accStyleVal || b.dataset.countVal || b.dataset.talkLen || b.dataset.charId || b.dataset.chatterVal;
          const isMatch = (bVal === val);
          b.classList.toggle('is-active', isMatch);
          if (isMatch) b.classList.add(activeClass);
          else b.classList.remove(activeClass);
        });
      };

      syncSegment('character-selector-segment-group', 'kuro_active_character', 'kuro', 'pink');
      syncSegment('talk-length-segment-group', 'kuro_talk_length', 'auto', 'pink');
      syncSegment('chatter-frequency-segment-group', 'kuro_chatter_frequency', 'normal', 'pink');
      syncSegment('feedback-segment-group', 'kuro_button_feedback', 'voice', 'pink');
      syncSegment('timer-sound-segment-group', 'kuro_timer_sound', 'blue');
      syncSegment('acc-style-segment-group', 'kuro_acc_style', 'both', 'pink');
      syncSegment('news-count-segment-group', 'kuro_news_count', '2', 'blue');
      syncSegment('spot-count-segment-group', 'kuro_spot_count', '2', 'blue');

      this._renderMemories();
      this._renderFaceDirectoryUI();
      this._updateStorageMonitorUI();
      this._syncEyelidInputsToActiveChar();
      document.getElementById('modal-overlay').style.display = 'flex';
    });

    const closeSettingsModal = () => {
      this.state.isCalibratingEyelid = false;
      if (this.avatar?.wrapper) {
        this.avatar.wrapper.classList.remove('is-calibrating-eyelids');
      }
      if (this.avatar) this.avatar.applyEyelidTransforms();

      document.getElementById('modal-overlay').style.display = 'none';
      if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) {
        this.transitionTo('HEARING');
        this.audio.startListening();
      }
    };

    document.getElementById('modal-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-overlay') closeSettingsModal();
    });

    document.getElementById('save-settings-btn')?.addEventListener('click', async () => {
      const newApiKey = document.getElementById('api-key-input')?.value.trim() || '';
      const newVvKey = document.getElementById('voicevox-key-input')?.value.trim() || '';
      const newHome = document.getElementById('home-coords-input')?.value.trim() || '';
      const newWork = document.getElementById('work-coords-input')?.value.trim() || '';
      const saveBtn = document.getElementById('save-settings-btn');
      const saveTxt = document.getElementById('save-btn-text');

      const isApiKeyChanged = (newApiKey !== this.ai?.apiKey);

      if (isApiKeyChanged && newApiKey) {
        if (saveBtn) saveBtn.classList.add('is-saving');
        if (saveTxt) saveTxt.textContent = "APIキーを検証中…⚡";

        let hasError = false;
        try {
          const testRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${FIXED_LITE_MODELS[0]}:generateContent?key=${newApiKey}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: "ping" }] }],
              generationConfig: { maxOutputTokens: 5 }
            })
          });
          if (!testRes.ok) hasError = true;
        } catch(err) {
          hasError = true;
        }

        if (saveBtn) saveBtn.classList.remove('is-saving');
        const cur = getCurChar();
        let defaultSaveTxt = "設定と記憶を保存するニャン♪";
        if (cur.id === 'shiro') defaultSaveTxt = "設定と記憶を保存するホ！";
        else if (cur.id === 'meechu') defaultSaveTxt = "設定と記憶を保存するよ♡";

        if (saveTxt) saveTxt.textContent = defaultSaveTxt;

        if (hasError) {
          this.audio.playEffect('alarm');
          Toast.show("⚠️ APIキーエラーです。キーを確認してください！", "error", 4500);
          return;
        }
      }

      if (this.ai) this.ai.apiKey = newApiKey;
      localStorage.setItem('kuro_api_key', newApiKey);
      localStorage.setItem('kuro_voicevox_key', newVvKey);
      localStorage.setItem('kuro_home_coords', newHome);
      localStorage.setItem('kuro_work_coords', newWork);

      LocationProvider._applyHomeFallback();
      this.updateTopHeaderClockWeatherUI();

      this.state.isCalibratingEyelid = false;
      if (this.avatar?.wrapper) {
        this.avatar.wrapper.classList.remove('is-calibrating-eyelids');
      }
      if (this.avatar) this.avatar.applyEyelidTransforms();

      document.getElementById('modal-overlay').style.display = 'none';

      const cur = getCurChar();
      let saveNotice = "設定と記憶を保存したニャン♪";
      let ackVoice = "バッチリニャ！🐾";
      if (cur.id === 'shiro') {
        saveNotice = "設定と記憶を保存したホ！";
        ackVoice = "バッチリホ！🦉";
      } else if (cur.id === 'meechu') {
        saveNotice = "設定と記憶を保存したよ♡";
        ackVoice = "バッチリよ♡🐾";
      }

      Toast.show(saveNotice, "success");
      this.triggerActionVoice(ackVoice, `💾 ${ackVoice}`);
    });

    document.getElementById('add-memory-btn')?.addEventListener('click', () => {
      const inp = document.getElementById('new-memory-input');
      const val = inp?.value.trim();
      if (val) {
        this.memories.unshift(val);
        StorageManager.saveMemories(this.memories);
        inp.value = '';
        this._renderMemories();
      }
    });

    document.getElementById('open-diag-modal-btn')?.addEventListener('click', () => {
      document.getElementById('modal-overlay').style.display = 'none';
      document.getElementById('diag-panel')?.classList.add('expanded');
    });
    document.getElementById('diag-close-btn')?.addEventListener('click', () => {
      document.getElementById('diag-panel')?.classList.remove('expanded');
      if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) {
        this.transitionTo('HEARING');
        this.audio.startListening();
      }
    });
    document.getElementById('diag-copy-evidence-btn')?.addEventListener('click', () => {
      const cur = getCurChar();
      const ackMsg = cur.id === 'shiro' ? "ログをコピーしたホ！📋" : (cur.id === 'meechu' ? "ログをコピーしたよ♡📋" : "ログをコピーしたニャ！📋");
      navigator.clipboard.writeText(Logger.getEvidenceText()).then(() => Toast.show(ackMsg, "success"));
    });
  }
};
window.AppCore = AppCore;

function bootAIApp() {
  if (window._hasAppBooted) return;
  window._hasAppBooted = true;
  try {
    AppCore.init();
  } catch(err) {
    console.error("[Boot Error]", err);
    if (typeof Toast !== 'undefined') {
      Toast.show("初期化エラー: " + err.message, "error", 5000);
    }
  }
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
  bootAIApp();
} else {
  document.addEventListener('DOMContentLoaded', bootAIApp);
  window.addEventListener('load', bootAIApp);
}
