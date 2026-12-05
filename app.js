// [稼働Ver 作業版 Rev.47] カメラ写真縦長バグ修正・記憶帳単体マージ読込バインド・【今回限定】特定写真ゴミピンポイント安全消去機能追加
/* ==========================================================================
   AIペット アプリケーションUI ＆ 思考統括司令塔 (app.js)
   - 【責務分離】core_engine.js の基盤機能（音声・CameraProvider・GPS・ストレージ・LocalArchiveDB・TextFormatter）を基にUIと思考を統括
   - MODULE 4: キャラクター描画 ＆ まぶた・装飾制御（CatAvatarRenderer）
   - MODULE 5: Gemini AI思考エンジン（AIThoughtEngine）
   - MODULE 6: 中央司令塔（AppCore）
     - 【写真縦長バグ完全修正】アスペクト比を100%忠実に保持
     - 【記憶帳単体安全更新】PCで推敲した記憶・辞書のみを受け取る安全マージ読込UIをバインド
     - 【今回限定】クロ（11/14, 16, 17）＆ シロ（11/8, 11, 18）の特定ゴミ写真ピンポイント安全消去
   - ブート処理: bootAIApp（三重起動安全ガード）
   ========================================================================== */

/* ==========================================================================
   MODULE 4: キャラクター描画 ＆ まぶた・装飾制御
   ========================================================================== */
class CatAvatarRenderer {
  constructor() {
    this.wrapper = document.getElementById('avatar-wrapper');
    this.smokeEl = document.getElementById('transform-smoke');
    this.catStageBox = document.getElementById('cat-stage-box');
    this.sparkleEl = document.getElementById('paw-landing-sparkle');
    this.heartEl = document.getElementById('touch-heart-bubble');
    this.vectorContainer = document.getElementById('cat-vector-avatar-container');

    this.frames = {
      idle: document.getElementById('frame-idle'),
      talking: document.getElementById('frame-talking'),
      thinking: document.getElementById('frame-thinking'),
      happy: document.getElementById('frame-happy')
    };

    this.mode = localStorage.getItem('kuro_avatar_mode') || 'vector';
    this.accessoryStyle = localStorage.getItem('kuro_acc_style') || 'both';
    this.glassesCoords = StorageManager.loadGlassesCoords();
    this.eyelidCoords = StorageManager.loadEyelidCoords();
    this.currentEmotion = 'idle';

    this.updateCharacterClass();
    this.refreshAvatarImages();
    this._injectVectorAvatar();

    this.eyesNormal = document.getElementById('eyes-normal');
    this.eyesHappy = document.getElementById('eyes-happy');
    this.mouthClosed = document.getElementById('mouth-closed');
    this.mouthTalking = document.getElementById('mouth-talking');
    this.mouthHappy = document.getElementById('mouth-happy');
    this.headUnit = document.getElementById('head-unit');

    this._renderAllAccessories();
    this.applyMode(this.mode);
    this.applyAllFramesTransform();
    this.applyEyelidTransforms();
    this._initImageFormatDetectors();
  }

  updateCharacterClass() {
    const cur = getCurChar();
    if (this.wrapper) {
      this.wrapper.classList.remove('is-char-kuro', 'is-char-shiro');
      this.wrapper.classList.add(`is-char-${cur.id}`);
    }
    const adjustStage = document.getElementById('adjust-preview-stage');
    if (adjustStage) {
      adjustStage.classList.remove('is-char-kuro', 'is-char-shiro');
      adjustStage.classList.add(`is-char-${cur.id}`);
    }
  }

  refreshAvatarImages() {
    const cur = getCurChar();
    const pfx = cur.imagePrefix || "";
    ['idle', 'talking', 'thinking', 'happy'].forEach(emotion => {
      const img = document.getElementById(`img-${emotion}`);
      if (img) {
        img.src = `${pfx}${emotion}.png`;
        img.onerror = () => {
          if (img.src.endsWith('.png')) {
            img.src = `${pfx}${emotion}.jpg`;
            img.classList.remove('is-png');
          }
        };
        img.onload = () => {
          if (img.src.endsWith('.png') || cur.id === 'shiro') img.classList.add('is-png');
        };
      }
    });
  }

  _injectVectorAvatar() {
    if (!this.vectorContainer) return;
    const cur = getCurChar();
    const svgCode = cur.getVectorAvatarSvg ? cur.getVectorAvatarSvg() : "";
    this.vectorContainer.innerHTML = svgCode;

    this.eyesNormal = document.getElementById('eyes-normal');
    this.eyesHappy = document.getElementById('eyes-happy');
    this.mouthClosed = document.getElementById('mouth-closed');
    this.mouthTalking = document.getElementById('mouth-talking');
    this.mouthHappy = document.getElementById('mouth-happy');
    this.headUnit = document.getElementById('head-unit');
  }

  _initImageFormatDetectors() {
    const cur = getCurChar();
    ['idle', 'talking', 'thinking', 'happy'].forEach(emotion => {
      const img = document.getElementById(`img-${emotion}`);
      if (!img) return;
      const checkFormat = () => {
        if (img.currentSrc?.endsWith('.png') || img.src?.endsWith('.png') || cur.id === 'shiro') {
          img.classList.add('is-png');
        } else {
          img.classList.remove('is-png');
        }
      };
      if (img.complete) checkFormat();
      img.addEventListener('load', checkFormat);
    });
  }

  _renderAllAccessories() {
    const cur = getCurChar();
    const svgContent = cur.getRealAccessorySvg ? cur.getRealAccessorySvg() : "";

    ['acc-idle', 'acc-talking', 'acc-thinking', 'acc-happy', 'adjust-glasses-overlay'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = svgContent;
    });
    this.applyAccessoryStyle(this.accessoryStyle);
  }

  applyAllFramesTransform() {
    ['idle', 'talking', 'thinking', 'happy'].forEach(emotion => {
      const el = document.getElementById(`acc-${emotion}`);
      if (!el) return;
      const c = this.glassesCoords[emotion] || { x: 0, y: 120, scale: 1.0, rotate: 0 };
      el.style.bottom = `${c.y}px`;
      el.style.left = `calc(50% + ${c.x}px)`;
      el.style.transform = `translateX(-50%) scale(${c.scale}) rotate(${c.rotate}deg)`;
    });
  }

  applyEyelidTransforms() {
    const cur = getCurChar();
    const c = this.eyelidCoords || cur.defaultEyelidCoords || { y: 172, x: 0, gap: 28, size: 16, rotate: 0 };
    const leftEl = document.getElementById('eye-left-idle');
    const rightEl = document.getElementById('eye-right-idle');

    if (!leftEl || !rightEl) return;
    const isSleeping = !AppCore.state.isRunning || this.wrapper?.classList.contains('is-sleeping');
    const shouldClose = isSleeping || AppCore.state.isCalibratingEyelid;

    if (cur.id === 'kuro') {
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
    } else {
      const rot = c.rotate !== undefined ? c.rotate : 8;
      const h = Math.round(c.size * 0.88);
      const rad = (rot * Math.PI) / 180;
      const halfDist = (c.gap + c.size) / 2;
      const dx = halfDist * Math.cos(rad);
      const dy = halfDist * Math.sin(rad);

      leftEl.style.bottom = `${Math.round(c.y - dy)}px`;
      leftEl.style.left = `calc(50% + ${Math.round(c.x - dx - c.size / 2)}px)`;
      leftEl.style.width = `${c.size}px`;
      leftEl.style.height = `${h}px`;
      leftEl.style.transformOrigin = "top center";

      rightEl.style.bottom = `${Math.round(c.y + dy)}px`;
      rightEl.style.left = `calc(50% + ${Math.round(c.x + dx - c.size / 2)}px)`;
      rightEl.style.width = `${c.size}px`;
      rightEl.style.height = `${h}px`;
      rightEl.style.transformOrigin = "top center";

      leftEl.style.transform = shouldClose ? `scaleY(1.05)` : `scaleY(0)`;
      rightEl.style.transform = shouldClose ? `scaleY(1.05)` : `scaleY(0)`;
    }
  }

  applyAccessoryStyle(style) {
    this.accessoryStyle = style;
    localStorage.setItem('kuro_acc_style', style);
    const cur = getCurChar();

    if (cur.id === 'shiro') {
      document.querySelectorAll('.real-hat-group').forEach(el => el.style.display = 'block');
      document.querySelectorAll('.real-glasses-group').forEach(el => el.style.display = 'none');
      const vecHat = document.getElementById('vec-acc-hat');
      const vecGlasses = document.getElementById('vec-acc-glasses');
      if (vecHat) vecHat.style.display = 'block';
      if (vecGlasses) vecGlasses.style.display = 'block';
      return;
    }

    const showHat = (style === 'both' || style === 'hat');
    const showGlasses = (style === 'both' || style === 'glasses');
    document.querySelectorAll('.real-hat-group').forEach(el => el.style.display = showHat ? 'block' : 'none');
    document.querySelectorAll('.real-glasses-group').forEach(el => el.style.display = showGlasses ? 'block' : 'none');
    const vecHat = document.getElementById('vec-acc-hat');
    const vecGlasses = document.getElementById('vec-acc-glasses');
    if (vecHat) vecHat.style.display = showHat ? 'block' : 'none';
    if (vecGlasses) vecGlasses.style.display = showGlasses ? 'block' : 'none';
  }

  setEmotion(emotion) {
    this.currentEmotion = emotion;
    Object.keys(this.frames).forEach(k => {
      if (this.frames[k]) {
        if (k === emotion) this.frames[k].classList.add('active');
        else this.frames[k].classList.remove('active');
      }
    });

    if (this.wrapper) {
      this.wrapper.classList.remove('is-idling', 'is-talking', 'is-thinking', 'is-happy', 'pose-idle-active', 'pose-talking-active', 'pose-thinking-active', 'pose-happy-active');
    }

    if (emotion === 'idle') {
      if (this.wrapper) this.wrapper.classList.add('is-idling', 'pose-idle-active');
      if (this.eyesNormal) this.eyesNormal.style.display = 'block';
      if (this.eyesHappy) this.eyesHappy.style.display = 'none';
      if (this.mouthClosed) this.mouthClosed.style.display = 'block';
      if (this.mouthTalking) this.mouthTalking.style.display = 'none';
      if (this.mouthHappy) this.mouthHappy.style.display = 'none';
    } else if (emotion === 'talking') {
      if (this.wrapper) this.wrapper.classList.add('is-talking', 'pose-talking-active');
      if (this.mouthClosed) this.mouthClosed.style.display = 'none';
      if (this.mouthTalking) this.mouthTalking.style.display = 'block';
    } else if (emotion === 'thinking') {
      if (this.wrapper) this.wrapper.classList.add('is-thinking', 'pose-thinking-active');
      if (this.mouthClosed) this.mouthClosed.style.display = 'block';
      if (this.mouthTalking) this.mouthTalking.style.display = 'none';
    } else if (emotion === 'happy') {
      if (this.wrapper) this.wrapper.classList.add('is-happy', 'pose-happy-active');
      if (this.eyesNormal) this.eyesNormal.style.display = 'none';
      if (this.eyesHappy) this.eyesHappy.style.display = 'block';
      if (this.mouthClosed) this.mouthClosed.style.display = 'none';
      if (this.mouthHappy) this.mouthHappy.style.display = 'block';
    }
  }

  applyMode(mode) {
    this.mode = mode;
    localStorage.setItem('kuro_avatar_mode', mode);

    if (mode === 'vector') {
      if (this.wrapper) this.wrapper.classList.remove('is-real-mode');
      Object.values(this.frames).forEach(f => {
        if (f) {
          f.style.display = 'none';
          f.classList.remove('active');
        }
      });
      if (this.vectorContainer) {
        this.vectorContainer.style.display = 'block';
        this.vectorContainer.classList.add('active-mode');
      }
    } else {
      if (this.wrapper) this.wrapper.classList.add('is-real-mode');
      if (this.vectorContainer) {
        this.vectorContainer.style.display = 'none';
        this.vectorContainer.classList.remove('active-mode');
      }
      Object.values(this.frames).forEach(f => {
        if (f) f.style.display = 'flex';
      });
    }
    this.setEmotion(this.currentEmotion || 'idle');
  }

  triggerPoofSmoke() {
    if (!this.smokeEl) return;
    this.smokeEl.classList.remove('is-poofing'); void this.smokeEl.offsetWidth;
    this.smokeEl.classList.add('is-poofing');
    setTimeout(() => { if (this.smokeEl) this.smokeEl.classList.remove('is-poofing'); }, 800);
  }
  triggerIdeaBulb() {
    const bulb = document.getElementById('idea-bulb');
    if (!bulb) return;
    bulb.classList.remove('active'); void bulb.offsetWidth;
    bulb.classList.add('active');
    setTimeout(() => { if (bulb) bulb.classList.remove('active'); }, 1800);
  }
  triggerTouchHeart() {
    if (!this.heartEl) return;
    this.heartEl.classList.remove('is-floating'); void this.heartEl.offsetWidth;
    this.heartEl.classList.add('is-floating');
    setTimeout(() => { if (this.heartEl) this.heartEl.classList.remove('is-floating'); }, 850);
  }
  triggerYawn() {
    if (!this.wrapper) return;
    this.wrapper.classList.remove('is-yawning'); void this.wrapper.offsetWidth;
    this.wrapper.classList.add('is-yawning');
    setTimeout(() => { if (this.wrapper) this.wrapper.classList.remove('is-yawning'); }, 1400);
  }
  triggerFlipLanding() {
    if (!this.catStageBox) return;
    this.catStageBox.classList.remove('cat-stage-flip'); void this.catStageBox.offsetWidth;
    this.catStageBox.classList.add('cat-stage-flip');
    setTimeout(() => {
      if (this.sparkleEl) {
        this.sparkleEl.classList.remove('is-popping'); void this.sparkleEl.offsetWidth;
        this.sparkleEl.classList.add('is-popping');
        setTimeout(() => { if (this.sparkleEl) this.sparkleEl.classList.remove('is-popping'); }, 700);
      }
    }, 320);
    setTimeout(() => { if (this.catStageBox) this.catStageBox.classList.remove('cat-stage-flip'); }, 420);
  }
}
window.CatAvatarRenderer = CatAvatarRenderer;

/* ==========================================================================
   MODULE 5: Gemini AI思考エンジン
   ========================================================================== */
class AIThoughtEngine {
  constructor() {
    this.apiKey = (localStorage.getItem('kuro_api_key') || '').trim();
    this.activeAbortController = null;
    this.isUserCancelled = false;
  }

  cancelActiveThought() {
    this.isUserCancelled = true;
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
      return true;
    }
    return false;
  }

  _filterMeaningfulLogs(logs, isAssistantMode = false) {
    const timeInfo = TimeProvider.getCurrentInfo();
    const todayLifeKey = timeInfo.lifeLogKey;

    return logs.filter(item => {
      if (!item || !item.text) return false;
      const t = item.text.trim();
      if (item.date && item.date !== todayLifeKey) return false;

      if (isAssistantMode && item.mode === 'pet') {
        if (/^(?:お膝|ナデナデ|ちゅ〜る|木の実)/.test(t)) return false;
      }

      if (/^(?:おまかせニャ|あそぶニャ|バッチリニャ|はーい|はい|起きたニャ|お昼寝するニャ)/.test(t)) return false;
      if (/^(?:フン|計算中ホ|任せるが良いホ|ホウ|バッチリホ|うむ)/.test(t)) return false;

      if (/(?:今日の日記を書き込みました|昨日の日記|昨日の思い出絵日記)/.test(t)) return false;
      if (/(?:いま何時|今何時|今日何日|きょう何日|天気どんな感じ|気温.*(?:何度|どれくらい))/i.test(t)) return false;
      if (t.startsWith('http') || t.includes('Googleマップで見る')) return false;
      return true;
    });
  }

  _buildContentsPayload(rawLogs, currentPrompt, isAssistantMode = false, photoBase64 = null) {
    const contents = [];
    let lastRole = null;
    const timeInfo = TimeProvider.getCurrentInfo();
    const historyLimit = isAssistantMode ? 10 : (timeInfo.isLateNight ? 16 : 30);
    const targetHistoryLogs = this._filterMeaningfulLogs(rawLogs, isAssistantMode).slice(-historyLimit);

    for (const item of targetHistoryLogs) {
      if (!item.text) continue;
      const role = item.role === 'model' ? 'model' : 'user';
      if (role === lastRole) {
        contents[contents.length - 1].parts[0].text += `\n${item.text}`;
      } else {
        contents.push({ role, parts: [{ text: item.text }] });
        lastRole = role;
      }
    }

    let effectivePhoto = photoBase64;
    if (!effectivePhoto) {
      const lastCachedPhoto = StorageManager.getLastSharedPhoto();
      if (lastCachedPhoto && StorageManager.isPhotoRelatedTopic(currentPrompt)) {
        effectivePhoto = lastCachedPhoto.base64;
        Logger.log(`[Vision] 📷 直近写真（30分以内）を文脈添付して対話再開`, "info");
      }
    }

    const userParts = [{ text: currentPrompt }];
    if (effectivePhoto) {
      userParts.unshift({
        inline_data: {
          mime_type: "image/jpeg",
          data: effectivePhoto.replace(/^data:image\/\w+;base64,/, '')
        }
      });
    }

    if (lastRole === 'user' && !effectivePhoto) {
      contents[contents.length - 1].parts[0].text += `\n${currentPrompt}`;
    } else {
      contents.push({ role: 'user', parts: userParts });
    }

    if (contents.length > 0 && contents[0].role === 'model') contents.shift();
    return contents;
  }

  _buildFaceRecognitionContext(faces, userPrompt) {
    const isDareDa = /(?:だーれだ|だれだー|だれでしょう|誰でしょう|誰かわかる|だれかわかる|誰か当てて|だれか当てて)/.test(userPrompt);
    const isSmileOrHenkao = /(?:笑顔|にっこり|笑って|変顔|表情)/.test(userPrompt);
    const isFashion = /(?:服|服装|格好|似合|ネクタイ|ファッション)/.test(userPrompt);

    let specificGameInstruction = "";
    if (isDareDa) {
      specificGameInstruction = `
【最優先ゲーム演出：「だーれだ？当てっこクイズ」】
・ユーザーは「だーれだ？」とお顔当てっこゲームを仕掛けています！
・即答するのではなく、「う〜ん、じーっと見てるニャ…」「あ！〇〇さんだニャ！大正解〜！！🎉」のように、クイズのタメを作って楽しくハイテンションに正解発表してください。
・もし名簿の誰にも合致しない場合は、「う〜ん…あ！はじめましてのお友達かニャ？お名前教えてほしいニャ🐾」と可愛く答えてください。`;
    } else if (isSmileOrHenkao) {
      specificGameInstruction = `
【最優先ゲーム演出：「笑顔・変顔・表情判定」】
・写っている表情（にっこり笑顔、変顔、真面目な顔、眠そう、お疲れ）をじっくり観察してください。
・笑顔なら「100点満点の最高のにっこり笑顔ニャ〜！✨」と褒めちぎり、変顔なら「あはは！すっごい面白いお顔ニャ！クロも負けないニャ〜！🐾」とノリノリで返してください。
・疲れて見えそうなら「ちょっとお目々が眠そうかニャ？今日もお疲れ様ニャ、よしよしだニャン♡」と温かく気遣ってください。`;
    } else if (isFashion) {
      specificGameInstruction = `
【最優先ゲーム演出：「ファッションチェック＆服装観察」】
・カメラに写っているお洋服の色や柄、スタイル（メガネ、シャツ、上着など）を具体的に1点以上取り上げて褒めてください。
・例：「鮮やかな青いシャツがとっても似合ってるニャ！清潔感バッチリニャン♪」`;
    }

    if (!Array.isArray(faces) || faces.length === 0) {
      return `\n【現在登録されている人物名簿】: まだ誰も登録されていません。写っている人が初対面のお友達か、飼い主さん自身か優しく尋ねたり、表情や服装を褒めてください。${specificGameInstruction}`;
    }

    const relationLabel = { family: '家族', friend: 'お友達', colleague: '会社の同僚' };
    const listText = faces.map(f => `・【${relationLabel[f.relation] || 'お友達'}】名前:「${f.name}」${f.note ? ` (補足:${f.note})` : ''}`).join('\n');

    return `\n【現在登録されている人物名簿（照合用）】
${listText}

【対面・お顔認識の絶対ルール】
1. カメラに写っている人物の特徴（髪型、メガネの有無、目元、表情、服装のトーン）をよく観察してください。
2. 上記の名簿に登録されている人物と合致しそうな場合は、その名前を呼んで親しげにお話ししてください。
3. もし名簿の誰にも当てはまらない場合は、知らない人として「はじめましてニャ！お名前教えてほしいニャ🐾」と可愛く挨拶してください。
4. 表情や服装の特徴にも触れて温かく元気づけてください。${specificGameInstruction}`;
  }

  _buildThingQuizContext() {
    return `\n【最優先ゲーム演出：「これなんだ？もの当てクイズ」】
・ユーザーはカメラに身の回りの物（ペン、スマホ、マグカップ、メガネ、お菓子、ぬいぐるみ、鍵、時計など）をかざして、「これなんだ？」とクイズを出しています！
・画像の中央や手前に大きく写っている物体をじっくり観察し、何であるかをズバリ特定してください。
・答えるときは「じーっ…観察中ニャ…」「これは【〇〇】ニャ！当たったかニャ？🐾」のように、ペットらしい好奇心いっぱいの仕草と自信満々の正解発表を行ってください。
・もし特徴的な色や形があれば、その特徴にも触れて楽しそうに語ってください。`;
  }

  async generateReply(promptText, rawLogs, characterPlugin, memories, photoBase64 = null, isFaceRecognition = false, isThingQuiz = false) {
    if (!this.apiKey) return { success: false, error: "NO_API_KEY" };

    this.isUserCancelled = false;
    const timeInfo = TimeProvider.getCurrentInfo();
    const weather = LocationProvider.weather;
    const temp = LocationProvider.temperature;
    const townArea = LocationProvider.detailedTownArea || LocationProvider.cleanCityOnly || "東村山市";
    const isAtHome = LocationProvider.isAtHome;
    const isAtWork = LocationProvider.isAtWork;
    const isMovingFast = LocationProvider.isMovingFast;
    const isAssistant = AppCore.state.isAssistantMode;
    const talkLenSetting = localStorage.getItem('kuro_talk_length') || 'auto';

    let effectiveLen = talkLenSetting;
    if (talkLenSetting === 'auto') {
      const isShortPrompt = promptText.length <= 10 || /^(?:おはよう|こんにちは|こんばんは|うん|おやすみ|ねえ|クロちゃん|シロくん|ホウ博士|ありがと|わかった|なるほど)/.test(promptText.trim());
      const isResearchTopic = !!photoBase64 || /(?:映画|教えて|詳しく|どう思う|なんで|なぜ|昔|発明|研究|理由|説明|あらすじ|監督|見どころ|ゴジラ)/.test(promptText.trim());
      effectiveLen = isShortPrompt ? 'short' : (isResearchTopic ? 'long' : 'normal');
    }

    const recentDiaries = isAssistant ? "" : StorageManager.getRecentDiariesSummary(3);
    const pastMemoryDiary = isAssistant ? null : StorageManager.findRelevantPastDiary(promptText);

    const nowMs = Date.now();
    const lastTalkMs = AppCore.state.lastUserTalkTime || nowMs;
    const minutesSinceLastTalk = Math.floor((nowMs - lastTalkMs) / 60000);
    let situationContext = "";
    if (!isAssistant) {
      if (minutesSinceLastTalk >= 60) {
        const hours = (minutesSinceLastTalk / 60).toFixed(1);
        situationContext = `・前回の会話から約【${hours}時間】経過して久しぶりに話しかけられました。`;
      } else if (minutesSinceLastTalk >= 5) {
        situationContext = `・前回の会話から約【${minutesSinceLastTalk}分】ぶりの会話です。`;
      } else {
        situationContext = `・直前までテンポよく連続で会話を交わしている最中です。`;
      }

      if (isMovingFast) {
        situationContext += `\n・現在、飼い主さんと一緒に電車や車などの乗り物で移動中です。窓の外の景色や移動に触れたり、お仕事移動を気遣ってください。`;
      } else if (isAtWork) {
        situationContext += `\n・現在、飼い主さんは会社（職場）でお仕事中です。お仕事のお疲れを癒やしたり、静かに寄り添う可愛いトーンで話してください。`;
      } else if (isAtHome) {
        situationContext += `\n・現在はお家でリラックスしてぬくぬく過ごしています。`;
      }
    }

    const cur = getCurChar();
    const curFaces = StorageManager.loadFaceDirectory(cur.id);

    if (isFaceRecognition) {
      situationContext += this._buildFaceRecognitionContext(curFaces, promptText);
    } else if (isThingQuiz) {
      situationContext += this._buildThingQuizContext();
    }

    const context = {
      timeInfo, weather, temp, townArea,
      isAtHome, isAtWork, isMovingFast,
      isAssistantMode: isAssistant,
      memories: isAssistant ? [] : memories, recentDiaries, pastMemoryDiary,
      talkLength: talkLenSetting, effectiveTalkLength: effectiveLen,
      situationContext
    };

    let systemPrompt = cur.buildSystemPrompt ? cur.buildSystemPrompt(context) : "";

    let lengthInstruction = "";
    let targetMaxTokens = 250;

    if (effectiveLen === 'short') {
      targetMaxTokens = 130;
      lengthInstruction = `\n\n【発話の長さ・文字数の絶対厳格制約（短いモード）】\n・今回の返答セリフは、必ず【1〜2文、合計20文字〜45文字以内】で簡潔・スピーディーに答えてください。\n・3文以上の長文やダラダラとした前置き・解説は絶対に禁止です。要点と可愛い相槌だけで短く返答してください。`;
    } else if (effectiveLen === 'long') {
      targetMaxTokens = 550;
      lengthInstruction = `\n\n【発話の長さ・文字数の絶対厳格制約（長いモード）】\n・今回の返答セリフは、【3〜4文、合計120文字〜180文字程度】で詳しくたっぷり話してください。\n・理由、前世の発明の昔話、または詳しい解説や気持ちを込めて豊かに語ってください。`;
    } else {
      targetMaxTokens = 260;
      lengthInstruction = `\n\n【発話の長さ・文字数の絶対厳格制約（普通モード）】\n・今回の返答セリフは、【2〜3文、合計50文字〜90文字程度】で自然に答えてください。\n・長すぎず短すぎず、日常の自然な心地よい会話テンポを厳守してください。`;
    }

    const formatSafetyInstruction = `\n\n【出力形式と表記・自然な息継ぎの絶対ルール】
・JSONオブジェクト形式 {"display": "...", "speech": "..."} のみを出力してください。
・"display"（画面表示用）: 必ず通常の漢字仮名交じりの自然な日本語文にしてください。1文すべてが「ひらがなだけ」になる表記は絶対に禁止です。
・"speech"（VOICEVOX読み上げ用）:
  1. 漢字は読み仮名のひらがなにしつつ、VOICEVOXが自然な呼吸・息継ぎ（ブレス）を行えるよう、"display"の文脈と完全に同じ位置に必ず句読点（、や。）や感嘆符（！）を打ってください。
  2. 呼びかけ、接続詞、長い文節の切れ目には、必ず「、」（読点）を入れて息継ぎを作ってください。
  3. 単語の途中に不自然な読点を入れてはいけません。意味の区切りに自然に入れてください。`;

    systemPrompt += (lengthInstruction + formatSafetyInstruction);

    const contents = this._buildContentsPayload(rawLogs, promptText, isAssistant, photoBase64);
    const timeoutStages = [8000, 16000, 30000];

    for (let stageIdx = 0; stageIdx < timeoutStages.length; stageIdx++) {
      if (this.isUserCancelled) break;
      const currentTimeoutMs = timeoutStages[stageIdx];
      const model = (stageIdx === 0) ? FIXED_LITE_MODELS[0] : (FIXED_LITE_MODELS[1] || FIXED_LITE_MODELS[0]);
      const cleanModel = model.replace(/^models\//, '');
      const t0 = performance.now();

      this.activeAbortController = new AbortController();
      let isCurrentTimeout = false;
      const timeoutTimer = setTimeout(() => {
        isCurrentTimeout = true;
        if (this.activeAbortController) this.activeAbortController.abort();
      }, currentTimeoutMs);

      try {
        const genConfig = {
          temperature: isAssistant ? 0.3 : 0.7,
          maxOutputTokens: targetMaxTokens,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              display: { type: "STRING", description: "画面のフキダシに表示する通常の漢字仮名交じり文。漢字を必ず含めること。" },
              speech: { type: "STRING", description: "VOICEVOX用の全角ひらがな読み上げ文。自然な息継ぎのために必ず適切な位置に句読点（、や。）や感嘆符を入れること。" }
            },
            required: ["display", "speech"]
          }
        };

        const bodyPayload = {
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: contents,
          generationConfig: genConfig
        };

        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${this.apiKey}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyPayload),
          signal: this.activeAbortController.signal
        });

        clearTimeout(timeoutTimer);
        const ms = Math.round(performance.now() - t0);

        if (res.ok) {
          const data = await res.json();
          const candidate = data.candidates?.[0];
          const parts = candidate?.content?.parts || [];
          let replyRaw = "";

          const textPart = parts.find(p => p.text);
          if (textPart?.text) replyRaw = textPart.text;

          if (replyRaw) {
            Logger.log(`[AI] ✅ 応答受信成功 (${ms}ms) [${cleanModel}, stage:${stageIdx + 1}, len:${effectiveLen}]`, "success");
            this.activeAbortController = null;

            const norm = TextFormatter.normalizeResponse(replyRaw);

            if (isFaceRecognition && norm.display) {
              StorageManager.saveDailyFaceObservation(norm.display, cur.id);
            }

            let cards = [];
            if (isAssistant) {
              cards = this._extractActionCardsByAITags(replyRaw, promptText, townArea);
              if (cards.length > 0) {
                if (AppCore.avatar) AppCore.avatar.triggerIdeaBulb();
                AppCore.audio.playEffect('idea');
              }
            }

            return {
              success: true,
              normalized: norm,
              displayText: norm.display,
              speechText: norm.speech,
              game: norm.game,
              groundingCards: cards
            };
          }
        } else {
          Logger.log(`[AI] ⚠️ APIエラー HTTP ${res.status} [${cleanModel}]`, "warn");
        }
      } catch (err) {
        clearTimeout(timeoutTimer);
        if (this.isUserCancelled) {
          this.activeAbortController = null;
          return { success: false, aborted: true };
        }
        Logger.log(`[AI] ⚠️ 第${stageIdx + 1}段階待機超過 (${currentTimeoutMs}ms): ${err.message} ➔ 次段階へ`, "warn");
        if (isCurrentTimeout || stageIdx < timeoutStages.length - 1) continue;
      }
    }

    this.activeAbortController = null;
    if (this.isUserCancelled) return { success: false, aborted: true };

    const timeoutMsg = cur.id === 'shiro'
      ? "うむむ…！考えにちょっと時間がかかってしまったホ！もう一度指示してくれホ！🦉"
      : "うにゃあ…！ちょっと頭がこんがらがっちゃったニャ！もう一回言ってニャン🐾";

    const timeoutNorm = TextFormatter.normalizeResponse(timeoutMsg);
    return { success: false, isTimeout: true, normalized: timeoutNorm, displayText: timeoutNorm.display, speechText: timeoutNorm.speech, game: null };
  }

  async generateSoliloquy(info) {
    if (!this.apiKey) return null;

    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');

    const situationPrompt = `
あなたは「${cur.title || cur.name}」です。（一人称:「${cur.firstPerson}」、飼い主の呼び方:「${cur.ownerCall}」）
いま、飼い主さんのそばで過ごしており、ふと自然に自発的な独り言・話しかけを1〜2文で行います。

【現在の状況・リアルタイム環境】
・日時: ${info.timeInfo.fullDate} ${info.timeInfo.clock}
・場所: ${info.townArea} (${info.locType})
・移動速度: 時速約${Math.round(info.speedKmh)}km (${info.isMovingFast ? '電車や車で移動中' : '静止・徒歩'})
・現在地の天気: ${info.weather}、気温: ${info.temp}℃
・前回の思い出や記憶: ${info.memorySnippet || 'なし'}
・直近の絵日記キーワード: ${info.diarySnippet || 'なし'}

【作成ルール】
1. 固定の型にはまらず、上記【現在の状況】のいずれかに触れた、生き生きとした自然な話しかけを1つ作成してください。
2. セリフは必ず【1〜2文、合計30文字〜60文字程度】で短く完結させてください。
3. 語尾は必ず「${isShiro ? '〜ホ！／〜ホな／〜ホ♪' : '〜ニャ！／〜ニャン♪／〜ニャ🐾'}」を自然に使ってください。
4. 話の内容に最も適した感情ポーズ（emotion）を ["happy", "thinking", "idle"] から1つ選んでください。
5. "speech" には、VOICEVOXが自然に息継ぎできるよう、呼びかけや文節の区切りに必ず「、」（読点）を入れてください。
6. 出力は以下のJSON形式【のみ】を出力してください。
{"display": "表示用セリフ", "speech": "よみがな入り自然息継ぎ発話セリフ", "emotion": "happy|thinking|idle"}
`;

    const cleanModel = FIXED_LITE_MODELS[0].replace(/^models\//, '');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6500);

    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${this.apiKey}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: "You are an AI pet making a short spontaneous remark in Japanese JSON only." }] },
          contents: [{ role: 'user', parts: [{ text: situationPrompt }] }],
          generationConfig: {
            temperature: 0.85,
            maxOutputTokens: 120,
            responseMimeType: "application/json"
          }
        }),
        signal: ctrl.signal
      });

      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawJson) {
          const parsed = JSON.parse(rawJson.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim());
          if (parsed && parsed.display) {
            const norm = TextFormatter.normalizeResponse(parsed.display);
            return {
              display: norm.display,
              speech: parsed.speech ? TextFormatter.formatSpeechText(parsed.speech) : norm.speech,
              emotion: ['happy', 'thinking', 'idle'].includes(parsed.emotion) ? parsed.emotion : 'idle'
            };
          }
        }
      }
    } catch (e) {
      clearTimeout(timer);
    }
    return null;
  }

  _extractActionCardsByAITags(replyRaw, promptText, townArea) {
    const cards = [];
    if (!replyRaw) return cards;

    const searchArea = townArea || LocationProvider.detailedTownArea || LocationProvider.cleanCityOnly || "東村山市";

    const mapTagMatch = replyRaw.match(/\[MAP:\s*([^\]]+)\]/i);
    if (mapTagMatch && mapTagMatch[1]) {
      let query = mapTagMatch[1].trim();
      if (!query.includes(searchArea) && !query.includes("市") && !query.includes("駅")) {
        query = `${query} ${searchArea}`;
      }
      const queryParam = encodeURIComponent(query);
      const mapUrl = `https://www.google.com/maps/search/?api=1&query=${queryParam}`;
      cards.push({
        type: 'map-primary',
        icon: '📍',
        title: `【地図】「${query}」の実在店舗一覧（Googleマップ）`,
        url: mapUrl
      });
      Logger.log(`[Card] 📍 マップカード生成（実在店舗直結）: ${query}`, "info");
      return cards;
    }

    const newsTagMatch = replyRaw.match(/\[NEWS:\s*([^\]]+)\]/i);
    if (newsTagMatch && newsTagMatch[1]) {
      const topicName = newsTagMatch[1].trim();
      cards.push({
        type: 'news-primary',
        icon: '📰',
        title: `「${topicName}」の最新ニュース一覧（Googleニュース）`,
        url: `https://news.google.com/search?q=${encodeURIComponent(topicName)}&hl=ja&gl=JP&ceid=JP:ja`
      });
      Logger.log(`[Card] 📰 ニュースカード生成（最新記事一覧直結）: ${topicName}`, "info");
      return cards;
    }

    return cards;
  }

  async generateDailyDiarySummary(dailyAllLogs, targetLifeDateKey = null, targetLifeFullDate = null) {
    if (!this.apiKey) return { success: false };

    const timeInfo = TimeProvider.getCurrentInfo();
    const fullDate = targetLifeFullDate || (targetLifeDateKey ? TimeProvider.formatDateKeyToFull(targetLifeDateKey) : timeInfo.lifeFullDate);
    const lifeKey = targetLifeDateKey || timeInfo.lifeLogKey;
    const cur = getCurChar();

    const filteredLogs = dailyAllLogs.filter(l => l.text && !l.text.startsWith('http') && !/(?:絵?日記|にっき|日誌).*(?:書いて|まとめて)/.test(l.text));
    let historyText = filteredLogs.map(l => `${l.role === 'user' ? cur.ownerCall : cur.name}: ${l.text}`).join('\n');

    const faceObs = StorageManager.getTodayFaceObservations(cur.id);
    if (faceObs && faceObs.length > 0) {
      const obsText = faceObs.map(o => `・【${o.time}の対面観察メモ】: ${o.text}`).join('\n');
      historyText += `\n\n【本日のインカメラ対面・お顔・服装・表情の観察記録】\n${obsText}\n（※日記の本文またはひとこと欄で、この観察したお顔や服装の思い出に触れて温かく書き留めてください）`;
    }

    const context = {
      fullDate, isAtHome: LocationProvider.isAtHome, weather: LocationProvider.weather,
      temp: LocationProvider.temperature, historyText
    };
    const diaryPrompt = cur.buildDiaryPrompt ? cur.buildDiaryPrompt(context) : "";

    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${FIXED_LITE_MODELS[0]}:generateContent?key=${this.apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: `You are ${cur.name}. You MUST write in Japanese only. Output must strictly follow the format: diary body on the first lines, followed by 【${cur.title || cur.name}のひとこと：...】 on the last line. Do NOT output any duplicate dates/weather greetings in the body. Any English text is strictly forbidden.` }] },
          contents: [{ role: 'user', parts: [{ text: diaryPrompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 850 }
        })
      });

      if (res.ok) {
        const diaryRaw = (await res.json()).candidates?.[0]?.content?.parts?.[0]?.text;
        if (diaryRaw && diaryRaw.length >= 25) {
          let clean = diaryRaw.replace(/https?:\/\/[^\s]+/gi, '').replace(/[*#_~`]/g, '').trim();
          clean = clean.replace(/余([はがものにもと])/g, `${cur.firstPerson}$1`).replace(/余/g, cur.firstPerson);
          clean = cur.cleanEnding ? cur.cleanEnding(clean) : clean;

          let content = clean;
          let extractedComment = "";

          const commentPattern = /(?:【|\n|\s)*(?:🐾|🦉\s*)?(?:クロ|ホウ博士|シロ)の(?:ひとこと|一言|メッセージ)[:：]?\s*([^\n】]+)(?:】)?/iu;
          const match = clean.match(commentPattern);

          if (match) {
            extractedComment = match[1].replace(/】+$/, '').trim();
            content = clean.replace(/(?:【|\n|\s)*(?:🐾|🦉\s*)?(?:クロ|ホウ博士|シロ)の(?:ひとこと|一言|メッセージ)[:：]?\s*[\s\S]*$/iu, '').trim();
          } else {
            const sentences = clean.split(/[。！？\n]+/).map(s => s.trim()).filter(Boolean);
            if (sentences.length >= 2) {
              const lastSentence = sentences[sentences.length - 1];
              if (lastSentence.length <= 60 && /(?:だニャ|ニャン|ホ！|ホ♪|おやびん|助手)/.test(lastSentence)) {
                extractedComment = lastSentence;
                sentences.pop();
                content = sentences.join('\n').trim();
              }
            }
          }

          content = content.replace(/^【[^】]+】\s*\n*/u, '').trim();
          content = content.replace(/^(?:今日|きょう)は[0-9０-９一二三四五六七八九〇]+年[^\n。！？]*[。！？\n]\s*/u, '').trim();

          const pool = await StorageManager.getDailyPhotoPoolAsync(lifeKey, cur.id);
          const chosenPhoto = (pool && pool.length > 0) ? pool[0].base64 : null;

          return { success: true, diaryText: content, kuroComment: extractedComment, selectedPhoto: chosenPhoto };
        }
      }
    } catch(e) {}
    return { success: false };
  }
}
window.AIThoughtEngine = AIThoughtEngine;

/* ==========================================================================
   MODULE 6: 中央司令塔（AppCore）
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
    studioActiveTab: 'diary'
  },

  audio: new AudioSpeechEngine(),
  ai: new AIThoughtEngine(),
  avatar: null,
  memories: [],
  todayLogs: [],

  transitionTo(nextState, customText = null) {
    if (!this.state.isRunning && nextState !== 'PAUSED') {
      nextState = 'PAUSED';
    }

    this.state.appState = nextState;
    const cur = getCurChar();
    const suffix = cur.id === 'shiro' ? 'ホ♪' : 'ニャ♪';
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
          st.textContent = customText || `👂 聴いてる${suffix}`;
        }
        break;

      case 'THINKING':
        this.state.isThinking = true;
        if (st) {
          st.classList.add('status-thinking');
          st.textContent = customText || (cur.id === 'shiro' ? "💭 計算中ホ…" : "💭 考え中ニャ…");
        }
        break;

      case 'SPEAKING':
        this.state.isThinking = false;
        if (st) {
          st.classList.add('status-speaking');
          st.textContent = customText || "🗣️ お話し中♪";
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

  getCurEnding(kuroEnding = "ニャ！", shiroEnding = "ホ！") {
    return getCurChar().id === 'shiro' ? shiroEnding : kuroEnding;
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
    if (!btn || !icon) return;
    const isMuted = this.audio.isMuted;
    btn.classList.toggle('is-muted', isMuted);
    icon.textContent = isMuted ? '🔇' : '🔊';
    btn.title = isMuted ? "マナーモード（消音中・文字のみ）" : "音声出力中（VOICEVOX）";
  },

  switchActiveCharacter(charId) {
    if (charId !== 'kuro' && charId !== 'shiro') return;
    localStorage.setItem('kuro_active_character', charId);
    const cur = getCurChar();

    const existingVoice = localStorage.getItem(`kuro_voice_speaker_id_${cur.id}`);
    if (!existingVoice) {
      localStorage.setItem(`kuro_voice_speaker_id_${cur.id}`, String(cur.defaultSpeakerId));
    }
    localStorage.setItem('kuro_voice_speaker_id', localStorage.getItem(`kuro_voice_speaker_id_${cur.id}`));

    if (this.avatar) {
      this.avatar.updateCharacterClass();
      this.avatar.refreshAvatarImages();
      this.avatar._injectVectorAvatar();
      this.avatar.glassesCoords = StorageManager.loadGlassesCoords();
      this.avatar.eyelidCoords = StorageManager.loadEyelidCoords();
      this.avatar._renderAllAccessories();
      this.avatar.applyAllFramesTransform();
      this.avatar.applyEyelidTransforms();
      this.avatar.applyMode(this.avatar.mode);
    }

    this.memories = StorageManager.loadMemories(cur.defaultMemories, cur.id);
    this._renderMemories();
    this._renderFaceDirectoryUI();
    this._restoreTimelineHistory();
    this._updateStorageMonitorUI();
    this._updateCharacterUI();
    this._syncEyelidInputsToActiveChar();
    this._updateMuteUI();

    const welcomeMsg = charId === 'shiro'
      ? "フン、ボクの出番ホな！よろしく頼むホ、助手！🦉"
      : "おやびん、わたしはクロだニャン♪ 今日もよろしくニャ！🐾";

    this.audio.speak(welcomeMsg, null, () => this.renderBubble('model', welcomeMsg), null, null, welcomeMsg);
    const switchToast = charId === 'shiro' ? "パートナーを【ホウ博士】に切り替えたホ！" : "パートナーを【クロちゃん】に切り替えたニャン♪";
    Toast.show(switchToast, "success", 3000);
  },

  _updateCharacterUI() {
    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');

    const snackIcon = document.getElementById('snack-btn-icon');
    const snackTxt = document.getElementById('snack-btn-text');
    if (snackIcon) snackIcon.textContent = isShiro ? '🌰' : '🐟';
    if (snackTxt) snackTxt.textContent = isShiro ? '木の実' : 'おやつ';

    const verTag = document.getElementById('app-footer-version-tag');
    const curVer = (typeof VersionManager !== 'undefined') ? VersionManager.current : "";
    if (verTag) verTag.textContent = isShiro ? `🦉 シロくん（ホウ博士） ${curVer}` : `🐾 クロちゃん ${curVer}`;

    const studioTitle = document.getElementById('studio-top-title-text');
    if (studioTitle) studioTitle.textContent = isShiro ? 'ホウ博士の研究観察日誌' : 'クロの思い出絵日記アルバム';

    const adjTitle = document.getElementById('adjust-modal-title');
    if (adjTitle) adjTitle.textContent = isShiro ? '🎓 写真ごとの博士帽位置を微調整' : '👓 写真ごとのメガネ・帽子位置を微調整';

    const accFormGroup = document.getElementById('acc-style-form-group');
    if (accFormGroup) accFormGroup.style.display = isShiro ? 'none' : 'block';

    const chatInput = document.getElementById('chat-text-input');
    if (chatInput) {
      chatInput.placeholder = isShiro ? "文字で指示するホ…（Enterで送信）" : "文字でお話しするニャ…（Enterで送信）";
    }

    const faceRegTitle = document.getElementById('face-reg-title');
    if (faceRegTitle) {
      faceRegTitle.textContent = isShiro ? '👤 お顔を覚えるホ！' : '👤 お顔を覚えるニャ！';
    }

    document.querySelectorAll('#character-selector-segment-group .segment-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.charId === cur.id);
    });

    this._updateModeUI(false);
    this._updateMuteUI();
  },

  _syncEyelidInputsToActiveChar() {
    const cur = getCurChar();
    const c = StorageManager.loadEyelidCoords();
    const setVal = (id, val) => {
      const inp = document.getElementById(id);
      const disp = document.getElementById(`${id}-val`);
      if (inp) inp.value = val;
      if (disp) disp.textContent = (id === 'adj-eyelid-rotate') ? `${val}°` : val;
    };
    setVal('adj-eyelid-y', c.y);
    setVal('adj-eyelid-x', c.x);
    setVal('adj-eyelid-gap', c.gap);
    setVal('adj-eyelid-size', c.size);
    setVal('adj-eyelid-rotate', c.rotate !== undefined ? c.rotate : (cur.id === 'shiro' ? 8 : 0));

    const btnSaveEyelid = document.getElementById('btn-save-eyelid-settings');
    if (btnSaveEyelid) {
      btnSaveEyelid.textContent = cur.id === 'shiro'
        ? "👁️ ホウ博士のまぶた位置・傾きを保存するホ！"
        : "👁️ クロちゃんのまぶた位置・傾きを保存するニャ！";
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
        Toast.show("いま考え中ニャ…ちょっと待ってニャ！", "info", 1500);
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
              const peekPrompt = cur.id === 'shiro'
                ? "（インカメラで助手の顔が見えた瞬間の第一声として）助手よ、戻ったホな！待っていたホ！🦉"
                : "（インカメラでおやびんの顔が見えた瞬間の第一声として）あ！おやびんのお顔見えたニャ！おかえりニャン♡🐾";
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
      const okTxt = cur.id === 'shiro' ? "快適だホ！" : "快適ニャ🐾";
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

      document.querySelectorAll('#face-relation-segment-group .segment-btn').forEach(b => {
        b.classList.toggle('is-active', b.dataset.relation === 'family');
      });

      if (previewImg) previewImg.style.display = 'none';
      if (videoEl) videoEl.style.display = 'block';
      if (snapBtn) snapBtn.style.display = 'inline-block';
      if (retakeBtn) retakeBtn.style.display = 'none';
      if (hintEl) hintEl.textContent = "丸の中にお顔を合わせてニャ♪";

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
        if (hintEl) hintEl.textContent = "バッチリ撮れたニャ！✨";
        this.audio.playEffect('purr');
      }
    });

    retakeBtn?.addEventListener('click', async () => {
      this.state.currentFaceRegPhoto = null;
      if (previewImg) previewImg.style.display = 'none';
      if (videoEl) videoEl.style.display = 'block';
      snapBtn.style.display = 'inline-block';
      retakeBtn.style.display = 'none';
      if (hintEl) hintEl.textContent = "丸の中にお顔を合わせてニャ♪";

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
        if (hintEl) hintEl.textContent = "写真を選択したニャ！✨";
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
      const saveAck = cur.id === 'shiro'
        ? `【${relationName}】の${name}殿の顔特徴を記憶回路に登録したホ！🦉✨`
        : `【${relationName}】の${name}のお顔をしっかり覚えたニャン！🐾✨`;
      Toast.show(saveAck, "success", 3500);
      this.triggerActionVoice(cur.id === 'shiro' ? "バッチリホ！🦉" : "バッチリ覚えたニャ！🐾", `👤 ${name}を覚えたニャ！`);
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
          上の「➕ 新しいお顔を覚える」から、ご家族・お友達・同僚のお顔を登録してニャ！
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
        const templates = this._getDynamicSoliloquyTemplates(isShiro, {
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

  _getDynamicSoliloquyTemplates(isShiro, v) {
    const list = [];
    const h = v.timeInfo.hours;

    if (isShiro) {
      if (v.isMovingFast) {
        list.push(
          { text: `時速約${v.speedKmh}kmで移動中ホ！${v.townArea}の街並みが、流れるように過ぎていくホな！🦉`, speech: `じそくやく${v.speedKmh}キロでいどーちゅーホ！${v.townArea}のまちなみが、ながれるよーにすぎていくホな！`, emotion: 'thinking' },
          { text: `揺れを検知したホ…！飛ばされないよう、助手の腕にしがみつくホ！🦉`, speech: `ゆれをけんちしたホ…！とばされないよー、じょしゅのうでにしがみつくホ！`, emotion: 'happy' },
          { text: `高速移動は計算が捗るホ！${v.townArea}のスポットも、車窓から観測中ホ！🦉`, speech: `こーそくいどーはけいさんがはかどるホ！${v.townArea}のスポットも、しゃそーからかんそくちゅーホ！`, emotion: 'thinking' }
        );
      } else if (v.isAtWork) {
        list.push(
          { text: `職場拠点での知的フィールドワーク、順調ホか？適度に息抜きするが良いホ！🦉`, speech: `しょくばきょてんでのちてきフィールドワーク、じゅんちょーホか？てきどにいきぬきするがよいホ！`, emotion: 'idle' },
          { text: `${v.ownerCall}のデスクの隅で、静かに待機中ホ。集中を乱さぬよう見守っているホな。🦉`, speech: `${v.ownerCall}のデスクのすみで、しずかにたいきちゅーホ。しゅうちゅーをみださぬよーみまもっているホな。`, emotion: 'idle' },
          { text: `デスクワークお疲れ様ホ！背筋をぐーっと伸ばして、深呼吸するホ！🦉`, speech: `デスクワークおつかれさまホ！せすじをぐーっとのばして、しんこきゅーするホ！`, emotion: 'idle' }
        );
      } else if (v.isAtHome) {
        if (h >= 5 && h < 11) {
          list.push(
            { text: `朝の空気は澄んでいて、計算が捗るホ！気温は${v.temp}℃、今日も知的に励むホ！🦉`, speech: `あさのくうきはすんでいて、けいさんがはかどるホ！きおんは${v.temp}ど、きょーもちてきにはげむホ！`, emotion: 'happy' },
            { text: `${v.ownerCall}、おはようホ！今日の天気は「${v.weather}」ホな！良き一日にするホ！🦉`, speech: `${v.ownerCall}、おはようホ！きょーのてんきは、${v.weather}ホな！よきいちにちにするホ！`, emotion: 'idle' }
          );
        } else if (h >= 22 || v.timeInfo.isLateNight) {
          list.push(
            { text: `夜更かしは研究の大敵ホよ。そろそろ羽を休めて、眠るが良いホ…💤🦉`, speech: `よふかしはけんきゅーのたいてきホよ。そろそろはねをやすめて、ねむるがよいホ…`, emotion: 'idle' },
            { text: `もう${v.timeInfo.clock}ホ！明日のフィールドワークに備えて、しっかり睡眠を取るホ！🦉`, speech: `もう${v.timeInfo.clock}ホ！あしたのフィールドワークにそなえて、しっかりすいみんをとるホ！`, emotion: 'thinking' }
          );
        } else {
          list.push(
            { text: `いまの気温は${v.temp}℃、天気は${v.weather}ホな。お家の中は快適ホ！🦉`, speech: `いまのきおんは${v.temp}ど、てんきは${v.weather}ホな。おうちのなかはかいてきホ！`, emotion: 'idle' },
            { text: `助手の肩の上は、ボクの爪に一番しっくり馴染む特等席ホ！🦉`, speech: `じょしゅのかたのうえは、ボクのつめにいちばんしっくりなじむとくとうせきホ！`, emotion: 'happy' }
          );
          if (v.memorySnippet) {
            list.push({ text: `そういえば、「${v.memorySnippet}」の件、ボクも記憶に留めているホ！🦉`, speech: `そーいえば、${v.memorySnippet}のけん、ボクもきおくにとどめているホ！`, emotion: 'thinking' });
          }
        }
      } else {
        list.push(
          { text: `いまは【${v.townArea}】をフィールドワーク中ホ！新たな発見がありそうホな！🦉`, speech: `いまは${v.townArea}をフィールドワークちゅーホ！あらたなはっけんがありそーホな！`, emotion: 'thinking' }
        );
      }
    } else {
      if (v.isMovingFast) {
        list.push(
          { text: `おやびん、ビューンって移動中ニャ！${v.townArea}の景色が流れて、ワクワクするニャン♪🐾`, speech: `おやびん、ビューンっていどーちゅーニャ！${v.townArea}のけしきがながれて、わくわくするニャン♪`, emotion: 'happy' },
          { text: `電車揺れるニャ〜！おやびんのポケットから、こっそりお顔出してるニャ！🐾`, speech: `でんしゃゆれるニャ〜！おやびんのポケットから、こっそりおかおだしてるニャ！`, emotion: 'thinking' },
          { text: `時速${v.speedKmh}キロニャ！風を切るスピード感、クロ大好きニャン♡🐾`, speech: `じそく${v.speedKmh}キロニャ！かぜをきるスピードかん、クロだいすきニャン♡`, emotion: 'happy' }
        );
      } else if (v.isAtWork) {
        list.push(
          { text: `おやびん、会社でお仕事がんばってて偉いニャ！クロが足元で、応援してるニャン♡🐾`, speech: `おやびん、かいしゃでおしごとがんばっててえらいニャ！クロがあしもとで、おーえんしてるニャン♡`, emotion: 'happy' },
          { text: `パソコンのカタカタ音、心地いいニャ…お膝の上で丸まって、見守ってるニャン♪🐾`, speech: `パソコンのカタカタおと、ここちいいニャ…おひざのうえでまるまって、みまもってるニャン♪`, emotion: 'idle' },
          { text: `おやびん、お仕事お疲れ様ニャ！たまには温かいお茶飲んで、一息入れてニャ！🐾`, speech: `おやびん、おしごとおつかれさまニャ！たまにはあたたかいおちゃのんで、ひといきいれてニャ！`, emotion: 'idle' }
        );
      } else if (v.isAtHome) {
        if (h >= 5 && h < 11) {
          list.push(
            { text: `おやびん、おはようニャ！きょうは「${v.weather}」で、気温は${v.temp}℃ニャン♪今日もよろしくニャ！🐾`, speech: `おやびん、おはようニャ！きょーは${v.weather}で、きおんは${v.temp}どニャン♪きょーもよろしくニャ！`, emotion: 'happy' },
            { text: `朝ニャ！お日様の光があたたかくて、気持ちいいニャン♪お腹すいたニャ〜🐟🐾`, speech: `あさニャ！おひさまのひかりがあたたかくて、きもちいいニャン♪おなかすいたニャ〜`, emotion: 'happy' }
          );
        } else if (h >= 22 || v.timeInfo.isLateNight) {
          list.push(
            { text: `おやびん、もう${v.timeInfo.clock}ニャ！夜更かしはお肌によくないニャ、一緒に寝るニャ？💤🐾`, speech: `おやびん、もう${v.timeInfo.clock}ニャ！よふかしはおはだによくないニャ、いっしょにねるニャ？`, emotion: 'idle' },
            { text: `お布団ぬくぬくして待ってるニャン…おやびん、そろそろおやすみニャ？🐾`, speech: `おふとんぬくぬくしてまってるニャン…おやびん、そろそろおやすみニャ？`, emotion: 'idle' }
          );
        } else {
          list.push(
            { text: `いまお外は${v.temp}℃ニャ！お家の中でぬくぬく、お昼寝するの最高だニャン♪🐾`, speech: `いまおそとは${v.temp}どニャ！おうちのなかでぬくぬく、おひるねするのさいこーだニャン♪`, emotion: 'idle' },
            { text: `おやびんのお膝、あったかくて大好きなんだニャ〜♡ゴロゴロ言っちゃうニャ！😻`, speech: `おやびんのおひざ、あったかくてだいすきなんだニャ〜♡ゴロゴロいっちゃうニャ！`, emotion: 'happy' }
          );
          if (v.memorySnippet) {
            list.push({ text: `おやびん、さっき言ってた「${v.memorySnippet}」、クロちゃんとおぼえてるニャン♪🐾`, speech: `おやびん、さっきいってた${v.memorySnippet}、クロちゃんとおぼえてるニャン♪`, emotion: 'happy' });
          }
        }
      } else {
        list.push(
          { text: `いま【${v.townArea}】をお散歩中ニャ！おいしそうなお店や公園はあるかニャ〜？🐾`, speech: `いま${v.townArea}をおさんぽちゅーニャ！おいしそーなおみせやこーえんはあるかニャ〜？`, emotion: 'thinking' }
        );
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

        const autoNotice = hasNewLogs && isProper
          ? (cur.id === 'shiro' ? `助手よ！昨日の日誌に夜の会話も追加しておいたホ！🦉` : `おやびん！昨日の日記に夜のお話しも追加しておいたニャン🐾`)
          : (cur.id === 'shiro' ? `助手よ！昨日の研究観察日誌を書いておいたホ！日誌を見てみるが良いホ！🦉` : `おやびん！昨日の思い出絵日記を書いておいたニャン🐾 日記帳を見てみてニャ♪`);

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
      const greeting = cur.id === 'shiro'
        ? `助手よ、ボクは${cur.title || cur.name}だホ！今日も知的な一日にするホ！🦉`
        : `おやびん、わたしは${cur.name}だニャン🐾 今日もいっぱいお話しするニャ♪`;
      this.renderBubble('model', greeting);
      return;
    }
    logs.forEach(h => this.renderBubble(h.role, h.text, [], h.photoUrl || null));
    this._scrollToLatest(false);
  },

  _setupAudioCallbacks() {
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

  async openPhotoLightbox(photoSrc, captionText = "📸 写真の全貌") {
    const modal = document.getElementById('photo-lightbox-modal');
    const fullImg = document.getElementById('lightbox-full-img');
    const caption = document.getElementById('lightbox-caption');
    if (!modal || !fullImg || !photoSrc) return;

    let targetSrc = photoSrc;
    const timeInfo = TimeProvider.getCurrentInfo();
    const cur = getCurChar();
    const pool = await StorageManager.getDailyPhotoPoolAsync(timeInfo.lifeLogKey, cur.id);
    if (pool.length > 0) {
      const match = pool.find(p => p.base64 && p.base64.length >= photoSrc.length);
      if (match) targetSrc = match.base64;
    }

    fullImg.src = targetSrc;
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
      cleanBubbleText = TextFormatter.formatDisplayText(cleanBubbleText);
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
    const row = document.createElement('div');
    row.className = `chat-row model`;
    const card = document.createElement('div');
    card.className = 'timeline-diary-card';

    let cleanBody = (diaryData.content || '').replace(/^【[^】]+】\s*\n*/u, '').trim();
    cleanBody = TextFormatter.formatDisplayText(cleanBody);
    const comment = diaryData.partnerComment || diaryData.kuroComment || "";
    const cleanComment = comment ? TextFormatter.formatDisplayText(comment) : "";

    const pool = await StorageManager.getDailyPhotoPoolAsync(diaryData.dateKey, cur.id);
    const photoSrc = (pool && pool.length > 0) ? pool[0].base64 : diaryData.photo;

    card.innerHTML = `
      <div class="timeline-diary-header">
        <span>📖 ${diaryData.fullDate} の${cur.title || cur.name}記録</span>
        <span>${isShiro ? '🦉' : '🐾'} 記録完了</span>
      </div>
      <div class="timeline-diary-meta">
        <span>🌤️ 天気: ${diaryData.weather || '快晴'}</span>
        <span>🌡️ 気温: ${diaryData.temperature !== null ? diaryData.temperature + '℃' : '10℃'}</span>
      </div>
      ${photoSrc ? `<div class="timeline-diary-photo"><img src="${photoSrc}" alt="写真" id="card-diary-img-${diaryData.dateKey}"></div>` : ''}
      <div class="timeline-diary-body">${cleanBody}</div>
      ${cleanComment ? `
        <div class="timeline-diary-comment-box">
          <span class="timeline-diary-comment-label">${isShiro ? '🦉' : '🐾'} ${cur.title || cur.name}のひとこと:</span>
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

  /* ★ カメラ写真アップロード（縦長バグ完全修正：アスペクト比忠実保持） */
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
            const origCanvas = document.createElement('canvas');
            let ow = img.width, oh = img.height;
            const maxOrig = 540;
            if (ow > maxOrig || oh > maxOrig) {
              if (ow >= oh) {
                oh = Math.round((oh * maxOrig) / ow);
                ow = maxOrig;
              } else {
                ow = Math.round((ow * maxOrig) / oh);
                oh = maxOrig;
              }
            }
            origCanvas.width = ow;
            origCanvas.height = oh;
            origCanvas.getContext('2d').drawImage(img, 0, 0, ow, oh);
            const origData = origCanvas.toDataURL('image/jpeg', 0.68);

            const slimCanvas = document.createElement('canvas');
            let sw = img.width, sh = img.height;
            const maxSlim = 320;
            if (sw > maxSlim || sh > maxSlim) {
              if (sw >= sh) {
                sh = Math.round((sh * maxSlim) / sw);
                sw = maxSlim;
              } else {
                sw = Math.round((sw * maxSlim) / sh);
                sh = maxSlim;
              }
            }
            slimCanvas.width = sw;
            slimCanvas.height = sh;
            slimCanvas.getContext('2d').drawImage(img, 0, 0, sw, sh);
            const slimData = slimCanvas.toDataURL('image/jpeg', 0.50);

            resolve({ originalBase64: origData, slimBase64: slimData });
          };
          img.src = evt.target.result;
        };
        reader.readAsDataURL(file);
      });

      const cur = getCurChar();
      const showPrompt = cur.photoUserPrompt || (cur.id === 'shiro' ? "ホウ博士、この写真を観察してくれホ！" : "クロちゃん、この写真見てニャ！");

      this.renderBubble('user', showPrompt, [], slimBase64);
      StorageManager.appendChatLog('user', showPrompt, slimBase64);

      await StorageManager.attachPhotoToTodayDiary(originalBase64, slimBase64);
      await StorageManager.setLastSharedPhoto(slimBase64);

      this._updateStorageMonitorUI();

      this.audio.playImmediateFiller('search');
      const thoughtPrompt = cur.photoAiThoughtPrompt || (cur.id === 'shiro' ? "この写真を観察して分析・考察を聞かせてくれホ！" : "この写真を見て感想を聞かせてニャン🐾");

      this.executeThought(thoughtPrompt, originalBase64, true, false, false);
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
      const pauseLabel = getCurChar().id === 'shiro' ? '一時停止' : 'ちょい待ち';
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
        const alertMsg = cur.id === 'shiro'
          ? `助手よ！${label}経過したホ！タイマーが完了を告げているホ！🔔🦉`
          : `おやびん！${label}経ったニャ！タイマー鳴ったニャン🔔🐾`;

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
      const msg = getCurChar().id === 'shiro' ? "タイマーを取り消したホ！" : "タイマーを取り消したニャ！";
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
        Toast.show(cur.id === 'shiro' ? "タイマーを消去したホ！🔔" : "タイマーを消去したニャ！🔔", "info");
        return;
      }
      this.state.isTimerPaused = !this.state.isTimerPaused;
      widget.classList.toggle('is-paused', this.state.isTimerPaused);
      this.audio.playEffect('aizuchi');
      const pauseMsg = this.state.isTimerPaused
        ? (cur.id === 'shiro' ? "一時停止したホ！" : "ちょい待ちニャ！")
        : (cur.id === 'shiro' ? "再開したホ！" : "すすめるニャ！");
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
    t = t.replace(/[🐾🐱✨❤️💖🎀🎵🐟💡🦉🌰、。！？!?\s]/gu, '');
    t = t.replace(/(?:だよ|だね|だもん|ですよ|ですね|です|ます|だ|ね|よ|さ|わ)$/u, '');
    t = t.replace(/[\u30a1-\u30f6]/g, m => String.fromCharCode(m.charCodeAt(0) - 0x60));
    return t.endsWith('ん') || t.endsWith('ン');
  },

  async handleUserInput(text) {
    this.resetActivityTimer();
    this.state.lastUserTalkTime = Date.now();
    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');

    if (/(?:タイマー.*(?:止めて|やめて|消して|ストップ)|アラーム.*(?:止めて|消して|ストップ))/.test(text)) {
      this.cancelKitchenTimer(true);
      const rep = isShiro ? "タイマーを停止したホ！🔔🦉" : "タイマーを止めたニャン🔔🐾";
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

      const wakeMsg = isShiro
        ? "ふぁ〜あ…！助手よ、目覚めたホ！どんな用件ホ？🦉"
        : "ふぁ〜あ…！おやびん、起きたニャン🐾 なに話すニャ？";

      this.audio.speak(wakeMsg, null, () => this.renderBubble('model', wakeMsg), () => {
        this.state.isProcessingInput = false;
      }, null, wakeMsg);
      return;
    }

    const isFacePrompt = /(?:だーれだ|だれだー|だれでしょう|誰でしょう|誰かわかる|だれかわかる|誰か当てて|だれか当てて|(?:私|僕|俺|自分|うち)の?お?顔.*(?:見て|みて|わかる|誰|だれ)|お?顔.*(?:見て|みて|わかる|誰|だれ)|今日.*(?:服|服装|格好|ネクタイ|ファッション).*(?:どう|似合|チェック)|(?:この|その|私.*)服.*(?:どう|似合)|(?:疲れて|元気|眠そう|変な顔|変顔|笑顔|にっこり).*(?:見える|見て|わかる|どう)|インカメラ.*(?:見て|覗いて)|カメラ.*(?:見て|覗いて))/i.test(text);
    const isThingQuizPrompt = /(?:これ.*(?:何だ|なに|なーんだ|なんだ|何でしょう|なんでしょう|当てて|わかる|見える)|何.*(?:当てて|持ってる)|カメラ.*(?:写ってる.*何|これ.*何))/i.test(text);

    if (isFacePrompt || isThingQuizPrompt) {
      const modeHint = isThingQuizPrompt
        ? (isShiro ? "インカメラで物体を観察中ホ…🔍" : "インカメラで物をじーっと見てるニャ…🔍")
        : (isShiro ? "インカメラで対面観察中ホ…👁️" : "インカメラを覗いてるニャ…👁️");
      Toast.show(modeHint, "info", 1800);
      this.transitionTo('THINKING');
      if (this.avatar) this.avatar.setEmotion('thinking');

      const snapshotBase64 = await CameraProvider.captureSnapshotSilent(420, 0.65);
      if (snapshotBase64) {
        this.executeThought(text, snapshotBase64, false, isFacePrompt, isThingQuizPrompt);
        return;
      } else {
        const errFaceMsg = isShiro
          ? "インカメラの映像を取得できなかったホ…カメラ許可を確認してくれホ！🦉"
          : "インカメラがうまく開けなかったニャ…！カメラの設定を確認してみてニャン🐾";
        this.audio.speak(errFaceMsg, null, () => this.renderBubble('model', errFaceMsg), () => {
          this.state.isProcessingInput = false;
          this.transitionTo('HEARING');
        }, null, errFaceMsg);
        return;
      }
    }

    if (/(?:何ができる|なにができる|何ができるの|なにができるの|何して遊ぶ|なにができるか教えて)/.test(text)) {
      const isAssistant = this.state.isAssistantMode;
      const guideText = isShiro
        ? (isAssistant
            ? "おてつだいモードでは、【現在地からのマップ案内】、【最新ニュース一覧】、【映画やネットの調べもの解説】を承るホ！何を調べるホ？🦉"
            : "なかよしモードでは、『だーれだ？（お顔当て）』『これなんだ？（もの当てクイズ）』『しりとり』『知恵比べクイズ・なぞなぞ』『お散歩ミッション』『星占い』でボクと勝負できるホ！何をして遊ぶホ？🦉")
        : (isAssistant
            ? "おてつだいモードでは、【近くのお店や場所のマップ探し】、【最新ニュース一覧】、【映画やネットの調べもの解説】ができるニャン👓 何を調べるニャ？🐾"
            : "なかよしモードでは、『だーれだ？（お顔当て）』『これなんだ？（もの当てクイズ）』『しりとり』『なぞなぞ』『お散歩ミッション』『今日の運勢』で一緒に遊べるニャン🐾 なにして遊ぶニャ？");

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

      const winMsg = isShiro
        ? "あーーっ！最後に「ん」がついたホ！ボクの計算勝ちホ〜！！見事な勝負だったホ、助手！🦉"
        : "あーーっ！最後に「ん」がついたニャ！クロの勝ち〜！！バンザーイ！楽しかったニャン🐾";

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
        const rep = isShiro
          ? "本日の研究観察日誌を記録したホ！上の『📖 日記帳』から確認できるホ！🦉"
          : "今日の日記を書き込みましたニャン🐾 上の『📖 日記帳』から読めるニャ！";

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
        const rep = isShiro
          ? `承知したホ！${label}、正確に計測を開始するホ！🦉`
          : `了解ニャ！${label}しっかり見ておくニャン🐾`;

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
      const w = LocationProvider.weather || "快晴";
      const t = LocationProvider.temperature !== null ? `${LocationProvider.temperature}度` : "10度";
      const suffix = isShiro ? 'ホ！🦉' : 'ニャン🐾';
      const rep = `きょうは${w}で、気温は${t}だ${suffix}`;

      this.audio.speak(rep, null, () => this.renderBubble('model', rep), () => {
        this.state.isProcessingInput = false;
      }, null, rep);
      return;
    }

    this.executeThought(text);
  },

  async executeThought(promptText, photoBase64 = null, isPhotoAlreadyLogged = false, isFaceRecognition = false, isThingQuiz = false) {
    this.transitionTo('THINKING');
    if (this.avatar && this.state.isRunning) this.avatar.setEmotion('thinking');
    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');

    let bubbleText = isShiro ? `${cur.title || cur.name}が計算中ホ…💭` : `${cur.name}が考えてるニャ…💭`;
    if (isThingQuiz) {
      bubbleText = isShiro ? "ホウ博士が物を観察中ホ…🔍" : "クロが何だか当ててるニャ…🔍";
    } else if (isFaceRecognition) {
      bubbleText = isShiro ? "ホウ博士がお顔を観察中ホ…👁️✨" : "クロがお顔を見てるニャ…👁️✨";
    } else if (photoBase64) {
      bubbleText = cur.photoThinkingBubble || (isShiro ? "ホウ博士が観察・分析中ホ…📷✨" : "クロがお写真を見てるニャ…📷✨");
    }

    const bubble = this.renderBubble('model', bubbleText);
    
    try {
      const rawLogs = StorageManager.loadRecentTimelineLogs();
      const res = await this.ai.generateReply(promptText, rawLogs, getCurChar(), this.memories, photoBase64, isFaceRecognition, isThingQuiz);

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
        const fb = isShiro
          ? "助手よ、もう一度明確に話してくれホ！🦉"
          : "おやびん、もう一度ゆっくり話してニャン🐾";

        if (bubble) bubble.textContent = fb;
        this.audio.speak(fb, null, () => {}, () => {
          this.state.isProcessingInput = false;
          this.transitionTo('HEARING');
        }, null, fb);
      }
    } catch (err) {
      const errReply = isShiro
        ? "うむむ…！助手の話を深く思考していたら、計算回路がオーバーヒートしたホ…！もう一度言ってくれホ！🦉"
        : "うにゃあ…！おやびんのお話しをじっくり考えてたら、頭の中がこんがらがっちゃったニャ〜！もう一回言ってニャン🐾";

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
        const rep = cur.id === 'shiro' ? "任せるが良いホ！🦉" : "おまかせニャ！🐾";
        this.triggerActionVoice(rep, `👓 ${rep}`);
      }
    } else {
      if (icon) icon.textContent = cur.id === 'shiro' ? "🦉" : "🐾";
      if (txt) txt.textContent = "なかよし";
      if (speak) {
        const rep = cur.id === 'shiro' ? "フン、遊んでやるホ！🦉" : "あそぶニャ♪🐾";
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
      Toast.show(getCurChar().id === 'shiro' ? "絵日記を保存したホ！📖✨" : "絵日記を保存したニャン♪📖✨", "success");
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

    if (pageIndicator) pageIndicator.textContent = `${curIdx + 1} / ${dateKeys.length} 日目`;
    if (prevBtn) prevBtn.disabled = (curIdx >= dateKeys.length - 1);
    if (nextBtn) nextBtn.disabled = (curIdx <= 0);

    const diary = StorageManager.getDiary(curDateKey, cur.id);
    const isProper = StorageManager.isProperDiary(diary);

    // 写真および過去ログをIndexedDBから透過取得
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
              <span>💬 この日の会話ログはありません${isShiro ? 'ホ。' : 'ニャ。'}</span>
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
            <div style="font-size:48px; filter:drop-shadow(0 2px 8px rgba(234,88,12,0.2));">${isShiro ? '🦉🌙' : '🐾🌙'}</div>
            <div style="font-size:15px; font-weight:900; color:#9a3412;">📅 ${fullDate}</div>
            <div style="font-size:13.5px; font-weight:900; color:#c2410c;">そろそろ今日の日記をまとめる時間だ${isShiro ? 'ホ！' : 'ニャ！'}</div>
            <div style="font-size:11.5px; color:#ea580c; line-height:1.6; max-width:320px;">
              今日の記録ログ（${dayLogs.length}件）とお写真（${photoPool.length}枚）を記録した${isShiro ? 'ホ！' : 'ニャ！'}<br>
              下のボタンを押すと、今日の楽しい思い出をぎゅっと日誌にまとめます${isShiro ? 'ホ！' : 'ニャ！'}
            </div>
            <button type="button" id="btn-create-today-now" style="background:linear-gradient(135deg, #f97316, #ea580c); color:#ffffff; border:none; padding:10px 22px; border-radius:14px; font-size:12.5px; font-weight:900; cursor:pointer; box-shadow:0 4px 12px rgba(234, 88, 12, 0.3);">✍️ 今日の日記をまとめる${isShiro ? 'ホ！' : 'ニャ！'}</button>
          </div>
        `;
        document.getElementById('btn-create-today-now')?.addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = isShiro ? "一生懸命書いてるホ…📖" : "一生懸命書いてるニャ…📖";
          await this._rescueCreateDiaryForDate(curDateKey, fullDate, dayLogs);
        });
      } else {
        pageContainer.innerHTML = `
          <div style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; background:#fffaf5; border:2px dashed #fed7aa; border-radius:20px; padding:24px 18px; text-align:center; gap:12px;">
            <div style="font-size:48px; filter:drop-shadow(0 2px 8px rgba(234,88,12,0.2));">${isShiro ? '🦉☀️' : '🐾☀️'}</div>
            <div style="font-size:15px; font-weight:900; color:#9a3412;">📅 ${fullDate}</div>
            <div style="font-size:13.5px; font-weight:900; color:#c2410c;">今日はおやびん/助手と楽しくお話し中だ${isShiro ? 'ホ！' : 'ニャ！'}</div>
            <div style="font-size:11.5px; color:#ea580c; line-height:1.6; max-width:320px;">
              ただいま会話ログ（${dayLogs.length}件）とお写真（${photoPool.length}枚）を記録中だ${isShiro ? 'ホ！' : 'ニャ！'}<br>
              夜20時以降になったら『今日の日記書いて』と話しかけてくれ${isShiro ? 'ホ！' : 'ニャ！'}<br>
              ◀ 下の『前の日』ボタンで過去の記録アルバムをめくれます${isShiro ? 'ホ！' : 'ニャ！'}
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
          <div style="font-size:46px; filter:drop-shadow(0 2px 8px rgba(234,88,12,0.2));">${isShiro ? '🦉📖' : '🐾📖'}</div>
          <div style="font-size:15px; font-weight:900; color:#9a3412;">📅 ${fullDate}</div>
          <div style="font-size:13px; font-weight:900; color:#c2410c;">まだ記録が書かれていません${isShiro ? 'ホ！' : 'ニャ！'}</div>
          <div style="font-size:11.5px; color:#ea580c; line-height:1.6; max-width:320px;">
            ${hasLogs 
              ? `この日の記録ログ（${dayLogs.length}件）とお写真（${photoPool.length}枚）が大切に保管されています${isShiro ? 'ホ！' : 'ニャ！'}下のボタンを押すと、思い出をぎゅっと絵日記にまとめます${isShiro ? 'ホ！' : 'ニャ！'}` 
              : `この日はまだお話し記録がありません${isShiro ? 'ホ。' : 'ニャ。'}`}
          </div>
          ${hasLogs ? `
            <button type="button" id="btn-rescue-create-diary" style="background:linear-gradient(135deg, #f97316, #ea580c); color:#ffffff; border:none; padding:10px 22px; border-radius:14px; font-size:12.5px; font-weight:900; cursor:pointer; box-shadow:0 4px 12px rgba(234, 88, 12, 0.3);">✍️ この日の絵日記を書く${isShiro ? 'ホ！' : 'ニャ！'}（${fullDate}）</button>
          ` : `
            <button type="button" id="btn-empty-create-diary" style="background:#ffedd5; border:1.5px solid #ea580c; color:#c2410c; padding:8px 18px; border-radius:12px; font-size:12px; font-weight:900; cursor:pointer;">✍️ 新しく書く${isShiro ? 'ホ！' : 'ニャ！'}</button>
          `}
        </div>
      `;

      document.getElementById('btn-rescue-create-diary')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = isShiro ? "一生懸命書いてるホ…📖" : "一生懸命書いてるニャ…📖";
        await this._rescueCreateDiaryForDate(curDateKey, fullDate, dayLogs);
      });

      document.getElementById('btn-empty-create-diary')?.addEventListener('click', async () => {
        const dummyText = isShiro
          ? `今日も助手と一緒に充実した研究活動を行えたホ！`
          : `今日もおやびんと一緒に過ごせて幸せな一日だったニャン🐾`;
        const comment = isShiro ? "助手を信頼しているホ！" : "おやびん大好きニャ！";
        await StorageManager.saveDiary(dummyText, curDateKey, fullDate, null, 0, comment, cur.id);
        this._renderStudioDiaryPage();
        this._updateStorageMonitorUI();
      });
      return;
    }

    const hasPhotos = (photoPool && photoPool.length > 0);
    const mainPhoto = hasPhotos ? photoPool[0].base64 : null;

    const sketchIcon = isShiro
      ? (diary.weather === '快晴' ? '🦉☀️' : (diary.weather === '雨' ? '🦉🌧️' : '🦉🔭'))
      : (diary.weather === '快晴' ? '🐾☀️' : (diary.weather === '雨' ? '🐾☔' : '🐾🌸'));

    const sketchTitle = isShiro ? `本日の観測スケッチ（ホウ博士 筆）` : `クロのお絵描きスケッチ（クロ 筆）`;
    const sketchSubtitle = isShiro ? `『今日は写真の代わりにボクがスケッチを描いたホ！』` : `『写真の代わりにクロが一生懸命お絵描きしたニャン♪』`;

    const commentDisp = diary.partnerComment || diary.kuroComment || "";

    pageContainer.innerHTML = `
      <div class="book-page-sheet">
        <div class="book-page-header">
          <span class="book-date-title">📅 ${diary.fullDate}</span>
          <div class="book-meta-tags">
            ${hasNewLogs ? `<button type="button" class="btn-read-aloud" id="btn-update-with-night-logs" style="background:linear-gradient(135deg, #0284c7, #0369a1);">📝 夜の記録も追加更新</button>` : ''}
            <button type="button" class="btn-read-aloud" id="btn-read-diary-aloud">${this.state.isDiaryReading ? '🛑 朗読ストップ' : `🔊 ${cur.name}が読む${isShiro ? 'ホ♪' : 'ニャ♪'}`}</button>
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
          <span class="studio-diary-comment-label">${isShiro ? '🦉' : '🐾'} ${cur.title || cur.name}のひとこと:</span>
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
          const chosen = photoPool.splice(selectedIdx, 1)[0];
          photoPool.unshift(chosen);
          localStorage.setItem(StorageManager._getDailyPhotosKey(cur.id, curDateKey), JSON.stringify(photoPool));
          this._renderStudioDiaryPage();
        }
      };
    });

    pageContainer.querySelectorAll('.btn-snap-del').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        if (window.confirm("この写真を削除しますか？")) {
          const delIdx = parseInt(btn.dataset.del, 10);
          StorageManager.removePhotoFromDailyPool(curDateKey, delIdx, cur.id);
          this._renderStudioDiaryPage();
          this._updateStorageMonitorUI();
        }
      };
    });
  },

  async _rescueCreateDiaryForDate(targetDateKey, targetFullDate, dayLogs) {
    const cur = getCurChar();
    Toast.show(`記録を一生懸命書いている${cur.id === 'shiro' ? 'ホ…📖' : 'ニャ…📖'}`, "info");
    const res = await this.ai.generateDailyDiarySummary(dayLogs, targetDateKey, targetFullDate);
    if (res.success && res.diaryText) {
      await StorageManager.saveDiary(res.diaryText, targetDateKey, targetFullDate, res.selectedPhoto, dayLogs.length, res.kuroComment, cur.id);
      Toast.show(`記録をまとめあげた${cur.id === 'shiro' ? 'ホ！📖✨' : 'ニャ！📖✨'}`, "success");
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
    if (btn) btn.textContent = reading ? "🛑 朗読ストップ" : `🔊 ${cur.name}が読む${cur.id === 'shiro' ? 'ホ♪' : 'ニャ♪'}`;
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
        Toast.show(getCurChar().id === 'shiro' ? "お部屋のテーマを切り替えたホ！🎨✨" : "お部屋のテーマを切り替えたニャン♪🎨✨", "success", 2000);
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
          if (cur.id === 'shiro') previewImg.classList.add('is-png');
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
        if (cur.id === 'shiro') previewImg.classList.add('is-png');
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
      Toast.show(cur.id === 'shiro' ? "初期位置にリセットしたホ！" : "初期位置にリセットしたニャ！", "info");
    });

    document.getElementById('btn-adjust-save')?.addEventListener('click', () => {
      if (this.avatar) StorageManager.saveGlassesCoords(this.avatar.glassesCoords);
      Toast.show(getCurChar().id === 'shiro' ? "装飾位置を保存したホ！✨" : "装飾位置を保存したニャン！✨", "success");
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
      Toast.show(getCurChar().id === 'shiro' ? "まぶた位置・傾きを保存したホ！👁️✨" : "まぶた位置・傾きを保存したニャ！👁️✨", "success");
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
            Toast.show(getCurChar().id === 'shiro' ? "記憶を更新したホ！✏️✨" : "記憶を更新したニャン！✏️✨", "success");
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

    document.getElementById('top-mute-btn')?.addEventListener('click', () => {
      this.resetActivityTimer();
      const newMuted = !this.audio.isMuted;
      this.audio.setMuted(newMuted);
      this._updateMuteUI();

      const cur = getCurChar();
      if (newMuted) {
        const muteToast = cur.id === 'shiro' ? "マナーモード（消音）にしたホ！🦉" : "マナーモード（消音）にしたニャ！🐾";
        Toast.show(muteToast, "info", 2000);
      } else {
        const soundToast = cur.id === 'shiro' ? "音声出力を再開したホ！🦉" : "声でお話しするニャン♪🐾";
        Toast.show(soundToast, "success", 2000);
        this.audio.playEffect('aizuchi');
      }
    });

    // 完全復元読込（端末移行・障害復旧用）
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
            const restoreAck = getCurChar().id === 'shiro' ? "全データを安全に仕分け復元したホ！🎉" : "全データを安全に仕分け復元したニャ！🎉";
            Toast.show(restoreAck, "success");
          }
        } catch(err) {
          Toast.show("読み込み失敗: " + err.message, "error");
        }
      };
      reader.readAsText(file);
      restoreInput.value = '';
    });

    // 記憶帳・辞書のみの安全更新読込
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
            const ack = cur.id === 'shiro'
              ? `記憶帳（${res.updatedMemCount}件）と音声辞書を安全に更新したホ！🦉✨`
              : `記憶帳（${res.updatedMemCount}件）と音声辞書を安全に更新したニャン♪🐾✨`;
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
        const copyAck = getCurChar().id === 'shiro' ? "座標をコピーしたホ！📋" : "座標をコピーしたニャ！📋";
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
        const homeAck = getCurChar().id === 'shiro' ? "現在地を拠点（自宅）にセットしたホ！🏠✨" : "現在地を拠点（自宅）にセットしたニャ！🏠✨";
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
        const copyAck = getCurChar().id === 'shiro' ? "会社の座標をコピーしたホ！📋" : "会社の座標をコピーしたニャ！📋";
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
        const workAck = getCurChar().id === 'shiro' ? "現在地を会社（職場）にセットしたホ！🏢✨" : "現在地を会社（職場）にセットしたニャ！🏢✨";
        Toast.show(workAck, "success");
        this.updateTopHeaderClockWeatherUI();
      } else {
        Toast.show("現在地を取得できませんでした", "error");
      }
    });

    document.getElementById('diag-test-models-btn')?.addEventListener('click', async () => {
      const apiKey = AppCore.ai.apiKey;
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
      Toast.show(getCurChar().id === 'shiro' ? "モデル検証が完了したホ！🩺" : "モデル検証が完了したニャ！🩺", "success");
    });

    document.getElementById('btn-clear-chat-display')?.addEventListener('click', () => {
      if (window.confirm("画面の会話をお掃除しますか？（日記は残ります）")) {
        StorageManager.clearTimelineDisplayOnly();
        this._restoreTimelineHistory();
      }
    });

    /* ★ 【今回限定】特定ゴミ写真（クロ:11/14,16,17 / シロ:11/8,11,18）ピンポイント安全消去バインド */
    document.getElementById('btn-purge-ghost-photos')?.addEventListener('click', async () => {
      const targetDaysKuro = ['11-14', '11-16', '11-17'];
      const targetDaysShiro = ['11-08', '11-11', '11-18'];
      const allTargetDays = [...targetDaysKuro, ...targetDaysShiro];

      const confirmMsg = "【最終確認】\nクロちゃん（11/14, 16, 17）およびシロくん（11/8, 11, 18）のゴミ写真のみをピンポイント消去します。\n\n※他の全期間の思い出写真、絵日記本文、会話ログには一切指一本触れません。\n実行してよろしいですか？";
      if (!window.confirm(confirmMsg)) return;

      Toast.show("ゴミ写真をピンポイント消去中…🧹", "info", 3000);

      // 1. IndexedDB（LocalArchiveDB）の photos_archive から該当キーのみをピンポイント消去
      try {
        if ('indexedDB' in window) {
          const dbReq = indexedDB.open('AIPet_LocalArchive_DB');
          await new Promise(resDB => {
            dbReq.onsuccess = (e) => {
              const db = e.target.result;
              if (db && db.objectStoreNames.contains('photos_archive')) {
                const tx = db.transaction('photos_archive', 'readwrite');
                const store = tx.objectStore('photos_archive');
                const reqKeys = store.getAllKeys();
                reqKeys.onsuccess = () => {
                  const keys = reqKeys.result || [];
                  keys.forEach(k => {
                    if (typeof k === 'string' && allTargetDays.some(d => k.includes(d))) {
                      store.delete(k);
                      Logger.log(`[Purge] 🗑️ IndexedDB写真消去: ${k}`, "info");
                    }
                  });
                };
                tx.oncomplete = () => resDB();
                tx.onerror = () => resDB();
              } else {
                resDB();
              }
            };
            dbReq.onerror = () => resDB();
          });
        }
      } catch(e) {}

      // 2. LocalStorageから該当キーのみをピンポイント消去
      for (let k in localStorage) {
        if (k.startsWith('kuro_daily_photos_') && allTargetDays.some(d => k.includes(d))) {
          localStorage.removeItem(k);
          Logger.log(`[Purge] 🗑️ LocalStorage写真消去: ${k}`, "info");
        }
      }

      // 3. 絵日記（diaries）から該当日の写真参照を安全解除（文章・コメントは無傷）
      ['kuro_data_diaries', 'kuro_data_diaries_shiro'].forEach(diaryKey => {
        const raw = localStorage.getItem(diaryKey);
        if (raw) {
          try {
            const list = JSON.parse(raw);
            let modified = false;
            list.forEach(d => {
              if (d && d.dateKey && allTargetDays.some(dStr => d.dateKey.includes(dStr))) {
                delete d.photo;
                d.hasPhoto = false;
                modified = true;
                Logger.log(`[Purge] 📖 絵日記写真参照解除: ${d.dateKey}`, "info");
              }
            });
            if (modified) {
              localStorage.setItem(diaryKey, JSON.stringify(list));
            }
          } catch(e) {}
        }
      });

      this._updateStorageMonitorUI();
      const cur = getCurChar();
      const doneAck = cur.id === 'shiro'
        ? "特定日（クロ11/14,16,17／シロ11/8,11,18）のゴミ写真を完全に消去したホ！🦉✨\n絵日記を確認してくれホ！"
        : "特定日（クロ11/14,16,17／シロ11/8,11,18）のゴミ写真を完全に消去したニャ！🐾✨\n絵日記を確認してニャ♪";
      alert(doneAck);
      Toast.show("ゴミ写真を安全に消去完了ニャ！✨", "success", 4000);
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
      const msg = cur.id === 'shiro'
        ? (this.state.snackCount >= 3 ? "ハフハフ…美味ホ！お腹いっぱい大満足ホ〜パタパタパタ♪🦉" : "もぐもぐ…木の実とお肉は最高ホ！🌰🦉")
        : (this.state.snackCount >= 3 ? "ハフハフ…うまうまニャ！お腹いっぱい大満足ニャ〜極楽ニャン♡🐾" : "もぐもぐ…ちゅ〜る最高ニャ！🐟🐾");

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
        const tfAck = cur.id === 'shiro'
          ? `姿を変身したホ！✨（${next === 'real' ? 'リアル写真' : 'イラスト'}）`
          : `姿を変身したニャン！✨（${next === 'real' ? 'リアル写真' : 'イラスト'}）`;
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
        const cancelMsg = cur.id === 'shiro' ? "直前の発言を取り消したホ！" : "直前の発言を取り消したニャ！";
        Toast.show(cancelMsg, "info");
        const ack = cur.id === 'shiro' ? "うむ！🦉" : "はーい！🐾";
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
        const cancelMsg = cur.id === 'shiro' ? "いまの会話を取り消したホ！" : "いまの会話を取り消したニャ！";
        Toast.show(cancelMsg, "info");
        const ack = cur.id === 'shiro' ? "うむ！🦉" : "はーい！🐾";
        this.triggerActionVoice(ack, "↩️ いまのナシ！");
        return;
      }

      this.audio.stopSpeaking();
      this.state.isThinking = false;
      this.state.isProcessingInput = false;
      if (this.avatar) this.avatar.setEmotion('idle');
      const waitAck = cur.id === 'shiro' ? "指示を待っているホ！" : "おやびんの声を待ってるニャン♪🐾";
      Toast.show(waitAck, "info");
      const ackVoice = cur.id === 'shiro' ? "うむ！🦉" : "はーい！🐾";
      this.transitionTo('HEARING');
      this.triggerActionVoice(ackVoice, `👂 聴いてる${cur.id === 'shiro' ? 'ホ♪' : 'ニャ♪'}`);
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

        const wakeMsg = cur.id === 'shiro'
          ? "ふぁ〜あ…！助手よ、目覚めたホ！どんな用件ホ？🦉"
          : "ふぁ〜あ…！おやびん、起きたニャン🐾";

        this.audio.speak(wakeMsg, null, () => this.renderBubble('model', wakeMsg), () => {
          if (this.state.isRunning && !this.audio.isSpeechProducing && !this.audio.isMuted) this.audio.startListening();
        }, null, wakeMsg);
      }
    });

    document.getElementById('avatar-wrapper')?.addEventListener('click', (e) => {
      if (e.target.closest('#transform-btn') || e.target.closest('#snack-btn') || e.target.closest('#photo-action-btn') || e.target.closest('#kitchen-timer-widget') || e.target.closest('#btn-open-text-input')) return;
      this.resetActivityTimer();
      this.audio.unlockMasterAudio();

      const wrap = document.getElementById('avatar-wrapper');
      const rect = wrap.getBoundingClientRect();
      const clickYRatio = (e.clientY - rect.top) / rect.height;
      const cur = getCurChar();

      let partMsg = "";
      if (cur.id === 'shiro') {
        if (clickYRatio < 0.35) {
          partMsg = "頭を撫でるなホ…！羽毛が乱れるホ…///（両翼パタパタ）";
        } else if (clickYRatio < 0.68) {
          partMsg = "フ、フン…ボクを褒めても何も出ないホよ！///（羽パタパタパタ）";
        } else {
          partMsg = "そこはお腹の羽毛ホ！…くすぐったいホな！助手の腕にとまるホ！";
        }
      } else {
        if (clickYRatio < 0.35) {
          partMsg = "お耳ピクピク！くすぐったくて気持ちいいニャン♪お膝に乗るニャ！🐾";
        } else if (clickYRatio < 0.68) {
          partMsg = "あたまナデナデ大好きニャ〜おやびんのおなかの上に乗っちゃうニャ〜♡🐾";
        } else {
          partMsg = "そこそこ！あごの下、喉をゴロゴロ鳴らしちゃうニャン😻";
        }
      }

      this.audio.playEffect('purr');
      if (this.avatar) { this.avatar.triggerTouchHeart(); this.avatar.setEmotion('happy'); }
      Toast.show(partMsg, "success", 2200);
      setTimeout(() => { if (!this.audio.isSpeaking && this.avatar && this.state.isRunning) this.avatar.setEmotion('idle'); }, 1500);
    });

    document.getElementById('test-voice-btn')?.addEventListener('click', () => {
      const spk = this.getSpeakerId();
      const cur = getCurChar();
      const testLine = cur.id === 'shiro'
        ? `助手よ、ボクは${cur.title || cur.name}だホ！🦉`
        : `おやびん、わたしは${cur.name}だニャン🐾`;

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
      document.getElementById('api-key-input').value = this.ai.apiKey;
      document.getElementById('voicevox-key-input').value = localStorage.getItem('kuro_voicevox_key') || '';
      document.getElementById('home-coords-input').value = localStorage.getItem('kuro_home_coords') || '';
      document.getElementById('work-coords-input').value = localStorage.getItem('kuro_work_coords') || '';
      document.getElementById('voice-rate').value = this.audio.rate;
      document.getElementById('rate-val').textContent = this.audio.rate.toFixed(2);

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

      const isApiKeyChanged = (newApiKey !== this.ai.apiKey);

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
        const defaultSaveTxt = getCurChar().id === 'shiro' ? "設定と記憶を保存するホ！" : "設定と記憶を保存するニャン♪";
        if (saveTxt) saveTxt.textContent = defaultSaveTxt;

        if (hasError) {
          this.audio.playEffect('alarm');
          Toast.show("⚠️ APIキーエラーです。キーを確認してください！", "error", 4500);
          return;
        }
      }

      this.ai.apiKey = newApiKey;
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
      Toast.show(cur.id === 'shiro' ? "設定と記憶を保存したホ！" : "設定と記憶を保存するニャン♪", "success");
      const ackVoice = cur.id === 'shiro' ? "バッチリホ！🦉" : "バッチリニャ！🐾";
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
      navigator.clipboard.writeText(Logger.getEvidenceText()).then(() => Toast.show(cur.id === 'shiro' ? "ログをコピーしたホ！📋" : "ログをコピーしたニャ！📋", "success"));
    });
  }
};
window.AppCore = AppCore;

function bootAIApp() {
  if (window._hasAppBooted) return;
  window._hasAppBooted = true;
  AppCore.init();
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
  bootAIApp();
} else {
  document.addEventListener('DOMContentLoaded', bootAIApp);
  window.addEventListener('load', bootAIApp);
}