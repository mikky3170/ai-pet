// [Gemini AI思考エンジン] 作業版 Rev.3
/* ==========================================================================
   AIペット Gemini AI思考エンジン (ai_thought.js)
   - 【責務】Gemini API連携、プロンプト動的構築、自発独り言生成、絵日記要約
   - AIThoughtEngine:
     - 固定モデル（gemini-3.5-flash-lite / gemini-flash-lite-latest）による2段階推論
     - 気象予報連動・服装＆傘アドバイス文脈生成（_buildWeatherOutfitContext）
     - インカメラ対面・お顔認識プロンプト（だーれだ？、表情、朝のラッキーカラーコーデ判定）
     - これなんだ？もの当てクイズプロンプト生成
     - 状況連動型自発独り言（generateSoliloquy）
     - アクションカード抽出（[MAP: ...], [NEWS: ...]）
     - 本日の絵日記まとめ生成（generateDailyDiarySummary）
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

  _buildWeatherOutfitContext(promptText) {
    const curTemp = LocationProvider.temperature !== null ? LocationProvider.temperature : 15;
    const maxT = LocationProvider.tempMax !== null ? LocationProvider.tempMax : curTemp;
    const minT = LocationProvider.tempMin !== null ? LocationProvider.tempMin : curTemp;
    const precip = LocationProvider.precipProb !== null ? LocationProvider.precipProb : 10;
    const w = LocationProvider.weather || '快晴';
    const tempDiff = maxT - minT;

    let outfitGuideline = "";
    if (maxT >= 25) {
      outfitGuideline = "半袖シャツ1枚で涼しく快適に過ごせます。日差し対策や室内の冷房対策に薄手のストールやカーディガンがあると便利です。";
    } else if (maxT >= 21) {
      outfitGuideline = "長袖シャツやカットソー1枚、または薄手の羽織もの（カーディガン等）がちょうど良い気候です。";
    } else if (maxT >= 16) {
      outfitGuideline = "肌寒いので重ね着がおすすめです。カーディガン、パーカー、または薄手のジャケットを着ていくと快適です。";
    } else if (maxT >= 12) {
      outfitGuideline = "かなりヒンヤリします。セーターやトレンチコート、秋・春用の上着、しっかりしたジャケットが必須です。";
    } else {
      outfitGuideline = "真冬の寒さです。厚手の冬コートやダウン、マフラーや手袋などの防寒具をしっかり装備してください。";
    }

    let diffGuideline = "";
    if (tempDiff >= 8) {
      diffGuideline = `\n・【重要・寒暖差注意】: 最高気温（${maxT}℃）と最低気温（${minT}℃）の寒暖差が【${tempDiff}℃】と大きいため、「朝やお昼は過ごしやすくても、夜の帰り道は急激に冷えるから、脱ぎ着できる上着を羽織るか持って行ってね！」と必ず注意を促してください。`;
    }

    let umbrellaGuideline = "";
    if (precip >= 50 || w === '雨' || w === '雪') {
      umbrellaGuideline = `\n・【雨具・傘のアドバイス】: 降水確率は【${precip}%】（天気:${w}）です。「しっかりした長傘を持っていってね！足元も濡れにくい靴がおすすめ！」と具体的にアドバイスしてください。`;
    } else if (precip >= 30) {
      umbrellaGuideline = `\n・【雨具・傘のアドバイス】: 降水確率は【${precip}%】です。「雨がパラつく可能性があるので、念のためカバンに折りたたみ傘を入れておくと安心だよ！」と提案してください。`;
    } else {
      umbrellaGuideline = `\n・【雨具・傘のアドバイス】: 降水確率は【${precip}%】で雨の心配はほぼありません。「傘は持たなくて大丈夫だよ！」と伝えてください。`;
    }

    return `\n【最優先相談：本日の気象予報連動・服装＆傘アドバイス】
・現在の気温: ${curTemp}℃、本日の最高気温: ${maxT}℃、最低気温: ${minT}℃、降水確率: ${precip}%、天気: ${w}
・【基本服装基準】: ${outfitGuideline}${diffGuideline}${umbrellaGuideline}
・回答ルール:
  1. 飼い主さんに現在の気温・予想気温・天気を明るく伝えつつ、上記の基準に沿って「上着が必要か」「どんな羽織りものが良いか」「傘が必要か」を明確・具体的にアドバイスしてください。
  2. キャラクター固有の温かい口調で、元気にお見送りする一言を添えてください。`;
  }

  _buildFaceRecognitionContext(faces, userPrompt) {
    const isDareDa = /(?:だーれだ|だれだー|だれでしょう|誰でしょう|誰かわかる|だれかわかる|誰か当てて|だれか当てて)/.test(userPrompt);
    const isSmileOrHenkao = /(?:笑顔|にっこり|笑って|変顔|表情)/.test(userPrompt);
    const isFashion = /(?:服|服装|格好|ネクタイ|ファッション).*(?:どう|似合|チェック|見て|いい感じ|いかが)/.test(userPrompt) || /(?:この|その|私.*)服.*(?:どう|似合)/.test(userPrompt);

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
      const curTemp = LocationProvider.temperature !== null ? LocationProvider.temperature : 15;
      const w = LocationProvider.weather || '快晴';
      specificGameInstruction = `
【最優先ゲーム演出：「朝のコーデチェック ＆ 今日のラッキーカラー判定」】
・カメラに写っている飼い主さんのお洋服の色（青、黒、白、グレー、ネイビー、赤、パステル等）やスタイル（シャツ、メガネ、上着など）をじっくり観察して具体的に1点以上触れてください。
・ペット独自の占いとして、「今日のお洋服の〇〇色は、今日のラッキーカラーニャ！100点満点ニャ〜！✨」と最高に褒めちぎってください。
・現在の気温（${curTemp}℃、天気:${w}）にも一言触れ、「風邪ひかないように気をつけて行ってらっしゃい！」と愛らしく送り出してください。`;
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

  async generateReply(promptText, rawLogs, characterPlugin, memories, photoBase64 = null, isFaceRecognition = false, isThingQuiz = false, isWeatherAdvice = false) {
    if (!this.apiKey) return { success: false, error: "NO_API_KEY" };

    this.isUserCancelled = false;
    const timeInfo = TimeProvider.getCurrentInfo();
    const weather = LocationProvider.weather;
    const temp = LocationProvider.temperature;
    const townArea = LocationProvider.detailedTownArea || LocationProvider.cleanCityOnly || "東村山市";
    const isAtHome = LocationProvider.isAtHome;
    const isAtWork = LocationProvider.isAtWork;
    const isMovingFast = LocationProvider.isMovingFast;
    const isAssistant = (typeof AppCore !== 'undefined') ? AppCore.state.isAssistantMode : false;
    const talkLenSetting = localStorage.getItem('kuro_talk_length') || 'auto';

    let effectiveLen = talkLenSetting;
    if (talkLenSetting === 'auto') {
      const isShortPrompt = promptText.length <= 10 || /^(?:おはよう|こんにちは|こんばんは|うん|おやすみ|ねえ|クロちゃん|シロくん|ホウ博士|ありがと|わかった|なるほど)/.test(promptText.trim());
      const isResearchTopic = !!photoBase64 || /(?:映画|教えて|詳しく|どう思う|なんで|なぜ|昔|発明|研究|理由|説明|あらすじ|監督|見どころ|ゴジラ)/.test(promptText.trim());
      effectiveLen = isShortPrompt ? 'short' : (isResearchTopic ? 'long' : 'normal');
      if (isWeatherAdvice) effectiveLen = 'normal';
    }

    const recentDiaries = isAssistant ? "" : StorageManager.getRecentDiariesSummary(3);
    const pastMemoryDiary = isAssistant ? null : StorageManager.findRelevantPastDiary(promptText);

    const nowMs = Date.now();
    const lastTalkMs = (typeof AppCore !== 'undefined') ? (AppCore.state.lastUserTalkTime || nowMs) : nowMs;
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

    if (isWeatherAdvice) {
      situationContext += this._buildWeatherOutfitContext(promptText);
    } else if (isFaceRecognition) {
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
      targetMaxTokens = 280;
      lengthInstruction = `\n\n【発話の長さ・文字数の絶対厳格制約（普通モード）】\n・今回の返答セリフは、【2〜3文、合計60文字〜100文字程度】で自然に答えてください。\n・長すぎず短すぎず、日常の自然な心地よい会話テンポを厳守してください。`;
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
              if (cards.length > 0 && typeof AppCore !== 'undefined') {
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

    const timeoutMsg = cur.timeoutPhrase || (cur.id === 'shiro'
      ? "うむむ…！考えにちょっと時間がかかってしまったホ！もう一度指示してくれホ！🦉"
      : "うにゃあ…！ちょっと頭がこんがらがっちゃったニャ！もう一回言ってニャン🐾");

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
          system_instruction: { parts: [{ text: `You are ${cur.name}. You MUST write in Japanese only. Output must strictly follow the format: diary body on the first lines, followed by 【${cur.name}のひとこと：...】 on the last line. Do NOT output any duplicate dates/weather greetings in the body. Any English text is strictly forbidden.` }] },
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

          const commentPattern = /(?:【|\n|\s)*(?:🐾|🦉|💋\s*)?(?:クロちゃん|クロ|ホウ博士|シロくん|シロ|みーちゅ)の(?:ひとこと|一言|ひ定義|メッセージ)[:：]?\s*([^\n】]+)(?:】)?/iu;
          const match = clean.match(commentPattern);

          if (match) {
            extractedComment = match[1].replace(/】+$/, '').trim();
            content = clean.replace(/(?:【|\n|\s)*(?:🐾|🦉|💋\s*)?(?:クロちゃん|クロ|ホウ博士|シロくん|シロ|みーちゅ)の(?:ひとこと|一言|ひ言|メッセージ)[:：]?\s*[\s\S]*$/iu, '').trim();
          } else {
            const sentences = clean.split(/[。！？\n]+/).map(s => s.trim()).filter(Boolean);
            if (sentences.length >= 2) {
              const lastSentence = sentences[sentences.length - 1];
              if (lastSentence.length <= 60 && /(?:だニャ|ニャン|ホ！|ホ♪|おやびん|助手|みーちゅ)/.test(lastSentence)) {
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