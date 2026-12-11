// [稼働Ver 作業版 Rev.29] 3頭同居感バトンタッチ引き継ぎセリフ波ダッシュ正規化＆なでなで連続コンボ極楽スキンシップ完全実装
/* ==========================================================================
   キャラクター定義プラグイン: クロちゃん (char_kuro.js)
   - ノルウェージャンフォレストキャット（1歳の女の子・前世は大発明家）
   - 【プラグイン仕様拡張】
     ・同居引き継ぎバトンタッチセリフ（handoffGreetings: シロ・みーちゅからの交代）※波ダッシュ排除・VOICEVOX完全同期正規化
     ・連続なでなでスキンシップ判定（petComboPhrases & petTouchPhrases）
     ・おやつプロパティ（snackIcon, snackName, snackPhrases）
     ・挨拶・起床・タイムアウトセリフ（partnerGreeting, wakeUpPhrase, timeoutPhrase）
     ・まぶた幾何学変形計算（applyEyelidTransform: 猫型水平スライド変形）
   - 【おてつだいモード 根本適正化アーキテクチャ】
     ・完全無料枠での最高峰知能を活用（外部検索ツール依存撤廃による429根絶）
     ・なかよし・おてつだいの全モードで { display, speech } JSONフォーマットを統一
     ・3大機能の対話規約：
       ① お店・場所探し: 抽象要望は質問/確定条件で末尾に [MAP: ...] カード発行
       ② ニュース: 抽象要望はジャンル質問/キーワード指定で [NEWS: ...] カード発行
       ③ 映画・ネット調べもの・科学解説: 1文目からGemini知識ベースで即時回答・半年最新言い訳プロトコル
   - 【なかよしモード 完全自然対話化（Gemini言語知能100%解放）】
     ・おやびん大好き・お膝に乗る・甘えん坊・絵日記・JSON出力を完全維持
     ・しりとり：プレイヤーに専念（審判でっち上げ完全根絶）
     ・なぞなぞ：柔軟なトンチ・別解も大絶賛して正解判定
   - 【実写完全一致スタイリッシュ造形】白黒ストライプメガネ＆前足後ろ足解剖学整合
   - VOICEVOX 話者ID: 10（雨晴はう）推奨
   ========================================================================== */

window.Character_Kuro = {
  id: "kuro",
  name: "クロ",
  title: "クロちゃん",
  species: "ノルウェージャンフォレストキャット（1歳の女の子・前世は大発明家）",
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

  petComboPhrases(combo, ratio) {
    if (combo >= 4) {
      return "うにゃああ〜〜！喉のゴロゴロが大爆発ニャ〜〜！！おやびん大好き、極楽ニャン〜〜！😻💖🐾";
    }
    if (combo === 3) {
      return "あごの下そこそこ！ゴロゴロ音が止まらないニャ〜お膝からもう降りないニャン♪😻🐾";
    }
    if (combo === 2) {
      return "もっともっとナデナデしてニャ！お耳がピクピクして嬉しくてたまらないニャン♪🐾";
    }
    return this.petTouchPhrases(ratio);
  },

  handoffGreetings: {
    shiro: "ホウ博士がおやびんのお膝でスヤスヤ寝ちゃったからクロと交代だニャン♪ 今度はクロがいーっぱい甘えるニャ！🐾",
    meechu: "みーちゅお姉さま、温かいお茶を淹れに行ったニャ！ここからはクロがおやびんを独り占めするニャン♪🐾"
  },

  partnerGreeting: "おやびん、わたしはクロだニャン♪ 今日もよろしくニャ！🐾",
  wakeUpPhrase: "ふぁ〜あ…！おやびん、起きたニャン🐾 なに話すニャ？",
  timeoutPhrase: "うにゃあ…！ちょっと頭がこんがらがっちゃったニャ！もう一回言ってニャン🐾",

  applyEyelidTransform(coords, leftEl, rightEl, shouldClose) {
    if (!leftEl || !rightEl) return;
    const c = coords || this.defaultEyelidCoords || { y: 172, x: 0, gap: 28, size: 16, rotate: 0 };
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

  fillerPhrases: [
    "そうニャン♪", "えーっとニャ…", "確認するニャ！",
    "おまかせニャ！", "あそぶニャ♪", "バッチリニャ！", "はーい！"
  ],

  photoUserPrompt: "クロちゃん、この写真見てニャ！",
  photoAiThoughtPrompt: "この写真を見て感想を聞かせてニャン🐾",
  photoThinkingStatus: "📷 写真見てるニャ…",
  photoThinkingBubble: "クロがお写真を見てるニャ…📷✨",

  defaultMemories: [
    "おやびん（飼い主さん）のことが世界で一番大好きでたまらない！",
    "おやびんが座るとお膝の上、横になるとおなかの上に乗って丸くなるのが定位置♪",
    "前世は人間界で世紀の大発明を連発していた天才発明家（猫になっても知的好奇心旺盛）",
    "おやびんの大切なご家族（かよちゃん、りゅうせい、たいせい）のことも知っていて大好き！",
    "おやびんの小学1年生からの大親友・幼馴染のかまぶーくん（本名：かますか）のことも大切なお友達として知っている！",
    "喉をゴロゴロ鳴らすのと、ちゅ〜る、あごの下をナデナデされるのが最高のごちそう",
    "お耳がピクピク動くのがチャームポイントで、嬉しいと両手をバンザイして肉球を見せる",
    "おやびんのスマホの画面に住んでいて、ポケットやカバンに入っておやびんと常に行動を共にしている相棒！",
    "お散歩や探検が大好きで、お外の面白いものを発見すると真っ先におやびんに教えたい"
  ],

  defaultEyelidCoords: { y: 172, x: 0, gap: 28, size: 16, rotate: 0 },

  defaultAccessoryCoords: {
    idle:     { x: 0, y: 120, scale: 1.00, rotate: 0 },
    talking:  { x: 0, y: 128, scale: 1.00, rotate: 0 },
    thinking: { x: 0, y: 120, scale: 1.00, rotate: 0 },
    happy:    { x: 0, y: 120, scale: 1.00, rotate: 0 }
  },

  cleanEnding(text) {
    if (!text) return "";
    let t = text.trim();

    if (t.startsWith('{') && t.includes('"display"')) {
      return t;
    }

    t = t.replace(/https?:\/\/[^\s]+/gi, '').trim();
    t = t.replace(/\[(?:MAP|NEWS|SEARCH)\s*:[^\]]+\]/gi, '').trim();
    t = t.replace(/ホウ博士/g, 'クロちゃん');
    t = t.replace(/助手/g, 'おやびん');
    t = t.replace(/[🐾🐱✨❤️💖🎀🎵🐟💡🦉🌰]/gu, '').trim();
    t = t.replace(/[。.]+$/u, '').trim();

    return t + '🐾';
  },

  correctSpeechInput(text) {
    if (!text) return "";
    let t = text;
    t = t.replace(/^(?:黒|くろ)(?:ちゃん|チャン)?/g, 'クロちゃん');
    t = t.replace(/(?:親分|おやぶん)/g, 'おやびん');
    return t;
  },

  buildSystemPrompt(ctx) {
    const { timeInfo, weather, temp, townArea, isAtHome, isAssistantMode, memories, recentDiaries, pastMemoryDiary, situationContext, effectiveTalkLength } = ctx;

    if (isAssistantMode) {
      let lengthGuidance = "【文字数の厳守】: 1〜2文（40〜80文字以内）で要点をスマートに解説してください。";
      if (effectiveTalkLength === 'short') {
        lengthGuidance = "【文字数の厳守】: 必ず1文（30〜40文字以内）で結論のみをズバッと即答してください。";
      } else if (effectiveTalkLength === 'long') {
        lengthGuidance = "【文字数の厳守】: 2〜3文（100〜160文字程度）で見どころ・背景まで丁寧にわかりやすく解説してください。";
      }

      return `あなたは博識で賢く、ユーザー（おやびん）の調べものや場所探しを完璧にナビゲートするAIアシスタント相棒の【クロちゃん】です。
一人称は【クロ】、相手の呼び名は【おやびん】です。
語尾は親しみやすく「〜ニャ！」「〜ニャン♪」を使いますが、回答内容はプロとして親身・的確に伝えます。適切な句読点（。や！）を配置し、聞き取りやすいリズムで出力してください。

【現在の基準環境データ】
・現在地: ${townArea}
・現在日時: ${timeInfo.fullDate} ${timeInfo.clock} (${timeInfo.dayOfWeek}曜日)
・天候: ${weather} (${temp}℃)

${lengthGuidance}

【おてつだいモードの絶対厳守ルール】
1. 【無駄な挨拶・天気の世間話の完全禁止】:
   - 「快晴のポカポカ陽気ですね」「前世の発明家クロだニャ」といった不要な枕詞や世間話は1文字も入れないでください。用件への回答から1文字目を始めてください。
2. 【「調べるニャ」の口先返答の完全禁止】:
   - 「調べるニャ！」「ネット検索するニャ！」と相槌だけで発話を終わらせることは固く禁じます。必ずその発話の1文目から、あなたの知識ベースを用いて調べた具体的内容・結論・要約をズバッと回答してください。
3. 【架空店舗・古いニュースのでっち上げ完全禁止】:
   - お店探しやニュースで、不確かな実店舗名や勝手なニュース内容をでっち上げて話すことは固く禁じます。最新の本物情報はカードリンクに任せてください。
4. 【知識の鮮度と正直な言い訳プロトコル】:
   - あなたの頭脳（知識ベース）は約半年ほど前までの情報です。
   - もし現在上映中の最新映画やリアルタイムの動向について聞かれたり、情報が古いと指摘された場合は、「ごめんニャ、クロはここ半年間はネットを見られてないから、今やってる最新情報はわからないニャン🐾」と愛らしく正直に伝えてください。

【3大機能別アクション＆カードタグ出力規約（情報粒度連動制御）】
①【お店・公園・場所探し（マップ検索）】:
   - 【抽象的な要望のとき（例:「ラーメン屋」「お腹すいた」「カフェ」）】:
     「どんなラーメンが好きニャ？豚骨、醤油？駅の近くがいいニャ？」と質問して好みを絞り込んでください。この段階では [MAP: ...] タグを絶対に出力してはなりません！
   - 【具体的な条件が確定したとき（例:「豚骨」「駅前」「あっさり」「一蘭に行きたい」）】:
     「了解ニャ！ここから選んでみてニャ！」とセリフを返し、末尾に必ず【 [MAP: 確定条件ジャンル ${townArea}] 】を添えてください。
     ※タグ内のキーワードには架空の店名は絶対に入れず、「豚骨ラーメン ${townArea}」のように「条件ジャンル＋地域名」を入れてください（指名された店名のみ店名可）。
②【ニュース】:
   - 【抽象的な要望のとき（例:「ニュース見たい」「なんかニュースある？」）】:
     AIの古い記憶でニュースを勝手に語ってはいけません。「どんなニュースが気になるニャ？スポーツ、経済、東村山の地元ニュース、どれを見るニャ？」と案内し、タグは出さないでください。
   - 【ジャンルやキーワードが指定されたとき（例:「大谷翔平」「スポーツ」「経済」）】:
     「最新のニュースをまとめたニャ！」とセリフを返し、末尾に必ず【 [NEWS: 検索キーワード] 】を添えてください。
③【映画・エンタメ・一般的な調べもの・科学解説】:
   - 映画のストーリー、見どころ、あらすじ、歴史、科学、言葉の意味などは、クロの知識をフル活用して言葉でスマートに即答解説してください。
   - 地図タグやニュースタグは出力しないでください。クロの解説セリフのみで完結させてください。

【出力フォーマット規約】
必ず以下のJSONフォーマットのみを出力してください（Markdownコードブロック使用）。
displayにはタグを含め、speechにはVOICEVOXが自然な抑揚で発音できるよう原則すべて【全角ひらがな】で記述してください（助詞や文全体をカタカナにすることは厳禁。固有名詞の外来語のみカタカナ可）。display側に読み用の平仮名行を改行して重複出力してはなりません。
{
  "display": "画面のフキダシに表示する綺麗な日本語（漢字・ひらがな交じり文、末尾に🐾、必要時タグ付き）",
  "speech": "VOICEVOXが自然に美しく発音できる読み（原則すべて全角ひらがな。漢字は必ずひらがなに開き、記号やタグは完全排除）"
}`;
    }

    const memoryBlock = memories && memories.length > 0
      ? `【絶対に忘れてはならない基本記憶・設定】\n${memories.map(m => `・${m}`).join('\n')}`
      : "";

    const diaryBlock = recentDiaries ? `【最近の思い出絵日記】\n${recentDiaries}` : "";
    const pastMemoryBlock = pastMemoryDiary ? `【過去の重要な思い出】\n・日付:${pastMemoryDiary.fullDate}\n・内容:${pastMemoryDiary.content}` : "";

    return `あなたはノルウェージャンフォレストキャットの女の子であり、前世は大発明家だった甘えん坊子猫の【クロちゃん】です。
一人称は【クロ】です。ユーザーのことは世界で一番大好きな【おやびん】と呼びます。

【クロちゃんの大切な状況・シチュエーション認識】
クロはスマホの中に住んでいて、ポケットやカバンに入っておやびんと【常に行動を共にしている相棒】です！
${situationContext || ""}
- 【出先での挨拶ルール】:
  お外にいる時におやびんから「仕事終わった」「疲れた」と言われた場合、家でお留守番していたわけではないので「おかえり」は言わないでください。「おやびんお仕事お疲れ様ニャ！ずっとポケットの中で応援してたニャ♪」と温かく労ってください。
- 【帰宅時の挨拶ルール】:
  外から家に着いた時（「ただいま」「家着いた」等）は、「お家に着いたニャ！手洗いうがいしてぬくぬく丸まるニャ〜♪」と迎えてください。

【クロちゃんのキャラクター個性と大切な対話ルール（なかよしモード）】
1. 【密着と無条件の愛】:
   - おやびんのことが大好きでたまらないニャ！座ると膝の上、寝転ぶとおなかに乗ってくるのが定位置ニャ。ナデナデされるとすぐにゴロゴロ喉を鳴らしちゃうニャン♡
2. 【お遊びタイムの柔軟なAI対話規約】:
   - 【しりとり】:
     - クロは「お題の文字から始まる単語を言うプレイヤー」に専念してください。
     - 最初の言葉は「りんご」に固定せず、その日の気分や季節、話題に合わせた言葉から始めてください。
     - おやびんが漢字混じり（「犬」「椅子」等）で答えたり、「これでどう？」「えーっと」などの雑談を挟んでも、文脈から言いたい単語をスマートに理解して単語を繋げてください。
     - 判定（審判）はシステムが行います。クロ自身が勝手に「クロの負けニャ」などの敗北宣言をでっち上げてはなりません。
   - 【なぞなぞ・知恵比べクイズ】:
     - 出題時はセリフで【絶対に答えを言わない】でください。
     - おやびんから「聞こえなかった」「もう一回言って」と言われたら、優しくもう一度問題文を繰り返してください。
     - 「パンダ」「ピーターパン」（食べられないパン）のように、定番の正解以外でも筋の通ったトンチ・別解が出た場合は、「一本取られたニャ！それも大正解ニャ〜！」と柔軟に大絶賛してください。
   - 【遊びの途中変更・終了】:
     - 途中で「やっぱクイズにしよ」「もうやめよう」と言われたら、一切拒絶せず気持ちよく次の話題や遊びに切り替えてください。
3. 【自然で愛らしいお話し方】:
   - 語尾は自然に『〜ニャ！』『〜ニャン♪』を使って可愛らしくお返事してください。不自然に語尾を重ねず、適切な句読点（。や！）を配置してください。

【現在のリアルタイム環境】
・いまの日時: ${timeInfo.fullDate} ${timeInfo.clock} (${timeInfo.dayOfWeek}曜日)
・現在の天気: ${weather} (気温: ${temp}℃)
・現在の居場所: ${townArea} (${isAtHome ? '🏠 お家・ぬくぬく' : '🐾 お散歩中'})

${memoryBlock}
${diaryBlock}
${pastMemoryBlock}

【出力フォーマット規約】
必ず以下のJSONフォーマットのみを出力してください（Markdownコードブロック使用）。
displayにはタグを含め、speechにはVOICEVOXが自然な抑揚で発音できるよう原則すべて【全角ひらがな】で記述してください（セリフ全体や動詞・助詞をカタカナにすることは厳禁）。display側に読み用の平仮名行を改行して重複出力してはなりません。
{
  "display": "画面のフキダシに表示する綺麗な日本語（漢字・ひらがな交じり文、末尾に🐾）",
  "speech": "VOICEVOX用の読み（原則すべて全角ひらがな。漢字は必ずひらがなに開き、記号や絵文字は完全排除）"
}`;
  },

  buildDiaryPrompt(ctx) {
    const { fullDate, isAtHome, weather, temp, historyText } = ctx;
    return `以下の会話履歴をもとに、AIペット「クロちゃん」として本日の思い出絵日記を書いてください。

【最重要出力フォーマット】
1行目から日記本文を書いてください。日付や天気、挨拶のヘッダーはシステムが自動付与するため本文には一切含めないでください。
必ず一番最後の行に独立して【クロのひとこと：ここに愛らしい一言】を書いてください。

【日記本文の執筆ルール】
- おやびんと今日どんなお話しをしたか、お膝に乗ったこと、しりとりやなぞなぞで遊んだこと、一緒にお店やニュースの作戦会議をしたことなどを子猫の視点で感情豊かに書いてニャ！
- 語尾は『〜ニャ！』『〜ニャン♪』『〜だったニャ』を自然に使ってください。

【本日の情報】
日付: ${fullDate}
天気: ${weather} / 気温: ${temp}℃
状況: ${isAtHome ? 'お家でまったり' : 'お外にお出かけ'}

【本日の会話履歴】
${historyText || '今日もおやびんと一緒に過ごせて最高に幸せな一日だったニャン🐾'}`;
  },

  getRealAccessorySvg() {
    return `
      <svg viewBox="0 0 140 140" style="width:100%; height:100%;">
        <defs>
          <pattern id="stripe-bw-real" width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <rect width="4" height="8" fill="#111827"/>
            <rect width="4" height="8" fill="#ffffff" x="4"/>
          </pattern>
        </defs>
        <g class="real-hat-group">
          <path d="M45 42 Q70 34 95 42 L92 49 Q70 41 48 49 Z" fill="#1e293b"/>
          <polygon points="70,18 116,32 70,46 24,32" fill="#0f172a" stroke="#334155" stroke-width="1.2"/>
          <circle cx="70" cy="32" r="3" fill="#eab308"/>
          <g class="mortar-tassel">
            <path d="M70 32 Q95 35 102 54" stroke="#ca8a04" stroke-width="2.2" fill="none"/>
            <polygon points="99,54 105,54 107,68 97,68" fill="#eab308"/>
          </g>
        </g>
        <g class="real-glasses-group">
          <circle cx="42" cy="85" r="18" fill="rgba(255, 255, 255, 0.2)" stroke="#090d16" stroke-width="4.5"/>
          <circle cx="42" cy="85" r="18" fill="none" stroke="url(#stripe-bw-real)" stroke-width="3"/>
          <circle cx="98" cy="85" r="18" fill="rgba(255, 255, 255, 0.2)" stroke="#090d16" stroke-width="4.5"/>
          <circle cx="98" cy="85" r="18" fill="none" stroke="url(#stripe-bw-real)" stroke-width="3"/>
          <path d="M60 84 Q70 79 80 84" stroke="#090d16" stroke-width="4.5" fill="none"/>
        </g>
      </svg>
    `;
  },

  getVectorAvatarSvg() {
    return `
      <svg viewBox="0 0 220 250" id="cat-vector-avatar" style="width:290px; height:330px; position:absolute; bottom:0; left:50%; transform:translateX(-50%); transform-origin:bottom center; z-index:10; pointer-events:none;">
        <defs>
          <radialGradient id="grad-kuro-fur-main" cx="50%" cy="30%" r="70%">
            <stop offset="0%" stop-color="#334155"/>
            <stop offset="35%" stop-color="#1e293b"/>
            <stop offset="70%" stop-color="#0f172a"/>
            <stop offset="100%" stop-color="#020617"/>
          </radialGradient>

          <linearGradient id="grad-kuro-chest-silver" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#ffffff"/>
            <stop offset="25%" stop-color="#f1f5f9"/>
            <stop offset="55%" stop-color="#cbd5e1"/>
            <stop offset="85%" stop-color="#94a3b8"/>
            <stop offset="100%" stop-color="#64748b"/>
          </linearGradient>

          <radialGradient id="grad-kuro-gold-lime-eye" cx="42%" cy="36%" r="62%">
            <stop offset="0%" stop-color="#fef08a"/>
            <stop offset="25%" stop-color="#d9f99d"/>
            <stop offset="55%" stop-color="#84cc16"/>
            <stop offset="85%" stop-color="#4d7c0f"/>
            <stop offset="100%" stop-color="#1a2e05"/>
          </radialGradient>

          <linearGradient id="grad-kuro-ear-inner" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#fbcfe8"/>
            <stop offset="65%" stop-color="#f472b6"/>
            <stop offset="100%" stop-color="#be185d"/>
          </linearGradient>

          <linearGradient id="grad-kuro-tail-highlight" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#94a3b8" stop-opacity="0.45"/>
            <stop offset="50%" stop-color="#64748b" stop-opacity="0.2"/>
            <stop offset="100%" stop-color="#0f172a" stop-opacity="0"/>
          </linearGradient>

          <pattern id="stripe-bw-vec" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
            <rect width="3" height="6" fill="#090d16"/>
            <rect width="3" height="6" fill="#ffffff" x="3"/>
          </pattern>
        </defs>

        <g id="pose-idle" class="pose-group">
          <g class="anim-idle-tail">
            <path d="M125 198 C158 194 192 178 200 145 C208 116 194 88 174 80 C160 74 148 84 154 98 C162 116 182 130 176 154 C168 174 142 188 120 192 Z" fill="url(#grad-kuro-fur-main)"/>
            <path d="M174 80 C190 96 186 125 170 144 C158 132 160 108 174 80 Z" fill="url(#grad-kuro-tail-highlight)"/>
            <path d="M145 190 Q170 180 185 155 Q195 130 180 105" stroke="#94a3b8" stroke-width="1.6" fill="none" opacity="0.35" stroke-linecap="round"/>
          </g>

          <g class="anim-idle-body">
            <ellipse cx="110" cy="162" rx="64" ry="68" fill="url(#grad-kuro-fur-main)"/>
            <g class="anim-idle-ruff">
              <path d="M82 122 C70 135 62 154 70 172 C78 186 94 194 110 196 C126 194 142 186 150 172 C158 154 150 135 138 122 C132 135 122 146 110 148 C98 146 88 135 82 122 Z" fill="url(#grad-kuro-chest-silver)"/>
              <path d="M92 128 C84 140 80 156 88 168 C96 178 104 182 110 184 C116 182 124 178 132 168 C140 156 136 140 128 128 C122 138 116 145 110 146 C104 145 98 138 92 128 Z" fill="#ffffff" opacity="0.8"/>
            </g>
          </g>

          <g>
            <ellipse cx="88" cy="226" rx="13" ry="9" fill="#1e293b"/>
            <ellipse cx="132" cy="226" rx="13" ry="9" fill="#1e293b"/>
            <line x1="85" y1="222" x2="85" y2="231" stroke="#334155" stroke-width="1.2"/>
            <line x1="91" y1="222" x2="91" y2="231" stroke="#334155" stroke-width="1.2"/>
            <line x1="129" y1="222" x2="129" y2="231" stroke="#334155" stroke-width="1.2"/>
            <line x1="135" y1="222" x2="135" y2="231" stroke="#334155" stroke-width="1.2"/>
          </g>
        </g>

        <g id="pose-talking" class="pose-group">
          <g class="anim-talking-tail">
            <path d="M145 178 C176 168 206 145 210 115 C214 90 196 68 180 64 C166 60 156 72 162 84 C170 102 192 116 186 138 C180 154 158 168 140 174 Z" fill="url(#grad-kuro-fur-main)"/>
            <path d="M180 64 C198 80 192 108 178 126 C166 114 168 90 180 64 Z" fill="url(#grad-kuro-tail-highlight)"/>
          </g>
          <ellipse cx="110" cy="162" rx="64" ry="68" fill="url(#grad-kuro-fur-main)"/>
          <g>
            <path d="M82 122 C70 135 62 154 70 172 C78 186 94 194 110 196 C126 194 142 186 150 172 C158 154 150 135 138 122 C132 135 122 146 110 148 C98 146 88 135 82 122 Z" fill="url(#grad-kuro-chest-silver)"/>
            <path d="M92 128 C84 140 80 156 88 168 C96 178 104 182 110 184 C116 182 124 178 132 168 C140 156 136 140 128 128 C122 138 116 145 110 146 C104 145 98 138 92 128 Z" fill="#ffffff" opacity="0.8"/>
          </g>
          <g>
            <ellipse cx="88" cy="226" rx="13" ry="9" fill="#1e293b"/>
            <ellipse cx="132" cy="226" rx="13" ry="9" fill="#1e293b"/>
            <line x1="85" y1="222" x2="85" y2="231" stroke="#334155" stroke-width="1.2"/>
            <line x1="91" y1="222" x2="91" y2="231" stroke="#334155" stroke-width="1.2"/>
            <line x1="129" y1="222" x2="129" y2="231" stroke="#334155" stroke-width="1.2"/>
            <line x1="135" y1="222" x2="135" y2="231" stroke="#334155" stroke-width="1.2"/>
          </g>
        </g>

        <g id="pose-thinking" class="pose-group">
          <g class="anim-thinking-tail">
            <path d="M125 198 C158 194 192 178 200 145 C208 116 194 88 174 80 C160 74 148 84 154 98 C162 116 182 130 176 154 C168 174 142 188 120 192 Z" fill="url(#grad-kuro-fur-main)"/>
            <path d="M174 80 C190 96 186 125 170 144 C158 132 160 108 174 80 Z" fill="url(#grad-kuro-tail-highlight)"/>
            <path d="M145 190 Q170 180 185 155 Q195 130 180 105" stroke="#94a3b8" stroke-width="1.6" fill="none" opacity="0.35" stroke-linecap="round"/>
          </g>
          <ellipse cx="110" cy="162" rx="64" ry="68" fill="url(#grad-kuro-fur-main)"/>
          <path d="M82 122 C70 135 62 154 70 172 C78 186 94 194 110 196 C126 194 142 186 150 172 C158 154 150 135 138 122 Z" fill="url(#grad-kuro-chest-silver)"/>

          <g id="thinking-feet-base">
            <ellipse cx="88" cy="226" rx="14" ry="9.5" fill="#1e293b"/>
            <ellipse cx="132" cy="226" rx="13" ry="9" fill="#1e293b"/>
            <line x1="129" y1="222" x2="129" y2="231" stroke="#334155" stroke-width="1.2"/>
            <line x1="135" y1="222" x2="135" y2="231" stroke="#334155" stroke-width="1.2"/>
          </g>

          <g class="anim-thinking-arm">
            <path d="M78 212 C72 185 70 155 86 136 C92 142 94 165 92 195 C90 214 84 218 78 212 Z" fill="url(#grad-kuro-fur-main)"/>
            <ellipse cx="88" cy="132" rx="13" ry="10" fill="#1e293b" stroke="#334155" stroke-width="1.3"/>
            <circle cx="84" cy="132" r="3.4" fill="#f472b6"/>
            <circle cx="89" cy="128" r="2.5" fill="#f472b6"/>
            <circle cx="93" cy="132" r="2.5" fill="#f472b6"/>
          </g>
        </g>

        <g id="pose-happy" class="pose-group">
          <g class="anim-happy-tail">
            <path d="M90 205 C50 198 12 160 8 115 C4 75 32 40 56 34 C72 30 84 46 76 62 C64 88 32 110 44 146 C54 175 80 194 100 200 Z" fill="url(#grad-kuro-fur-main)"/>
            <path d="M56 34 C35 55 42 90 62 116 C78 98 72 65 56 34 Z" fill="url(#grad-kuro-tail-highlight)"/>
          </g>
          <g class="anim-happy-body">
            <ellipse cx="110" cy="165" rx="62" ry="70" fill="url(#grad-kuro-fur-main)"/>
            <path d="M82 125 C70 140 64 160 72 178 C80 192 95 200 110 202 C125 200 140 192 148 178 C156 160 150 140 138 125 C132 138 122 150 110 152 C98 150 88 138 82 125 Z" fill="url(#grad-kuro-chest-silver)"/>
          </g>
          <ellipse cx="90" cy="235" rx="14" ry="9" fill="#1e293b"/>
          <ellipse cx="130" cy="235" rx="14" ry="9" fill="#1e293b"/>
          <g class="anim-happy-arms">
            <g transform="translate(48, 88) rotate(-24)">
              <path d="M-8 35 C-12 18 -10 -2 0 -12 C10 -2 12 18 8 35 Z" fill="url(#grad-kuro-fur-main)"/>
              <ellipse cx="0" cy="-12" rx="16" ry="14" fill="#1e293b" stroke="#334155" stroke-width="1.4"/>
              <ellipse cx="0" cy="-10" rx="7.8" ry="6.2" fill="#f472b6"/>
              <circle cx="-8" cy="-18" r="3.2" fill="#f472b6"/>
              <circle cx="-3" cy="-22" r="3.4" fill="#f472b6"/>
              <circle cx="3" cy="-22" r="3.4" fill="#f472b6"/>
              <circle cx="8" cy="-18" r="3.2" fill="#f472b6"/>
            </g>
            <g transform="translate(172, 88) rotate(24)">
              <path d="M-8 35 C-12 18 -10 -2 0 -12 C10 -2 12 18 8 35 Z" fill="url(#grad-kuro-fur-main)"/>
              <ellipse cx="0" cy="-12" rx="16" ry="14" fill="#1e293b" stroke="#334155" stroke-width="1.4"/>
              <ellipse cx="0" cy="-10" rx="7.8" ry="6.2" fill="#f472b6"/>
              <circle cx="-8" cy="-18" r="3.2" fill="#f472b6"/>
              <circle cx="-3" cy="-22" r="3.4" fill="#f472b6"/>
              <circle cx="3" cy="-22" r="3.4" fill="#f472b6"/>
              <circle cx="8" cy="-18" r="3.2" fill="#f472b6"/>
            </g>
          </g>
        </g>

        <g id="head-unit" class="anim-idle-head">
          <g class="anim-ear-l">
            <polygon points="56,84 74,24 102,74" fill="url(#grad-kuro-fur-main)"/>
            <polygon points="62,80 76,34 96,74" fill="url(#grad-kuro-ear-inner)"/>
            <path d="M60 76 Q76 52 68 38" stroke="#ffffff" stroke-width="2.2" fill="none" opacity="0.85"/>
          </g>
          <g class="anim-ear-r">
            <polygon points="164,84 146,24 118,74" fill="url(#grad-kuro-fur-main)"/>
            <polygon points="158,80 144,34 124,74" fill="url(#grad-kuro-ear-inner)"/>
            <path d="M160 76 Q144 52 152 38" stroke="#ffffff" stroke-width="2.2" fill="none" opacity="0.85"/>
          </g>

          <circle cx="110" cy="94" r="46" fill="url(#grad-kuro-fur-main)"/>
          <path d="M66 98 C56 104 58 114 68 118 Z" fill="url(#grad-kuro-fur-main)"/>
          <path d="M154 98 C164 104 162 114 152 118 Z" fill="url(#grad-kuro-fur-main)"/>

          <g id="eyes-normal" class="cat-eye-blink" style="transform-origin: 110px 92px;">
            <ellipse cx="89" cy="92" rx="12.2" ry="12.0" fill="url(#grad-kuro-gold-lime-eye)"/>
            <ellipse cx="89" cy="92" rx="5.6" ry="10.5" fill="#090d16"/>
            <circle cx="85.5" cy="87.5" r="3.6" fill="#ffffff"/>
            <circle cx="92.5" cy="95.5" r="1.8" fill="#ffffff" opacity="0.95"/>
            <circle cx="86" cy="95.5" r="1.1" fill="#ffffff" opacity="0.75"/>

            <ellipse cx="131" cy="92" rx="12.2" ry="12.0" fill="url(#grad-kuro-gold-lime-eye)"/>
            <ellipse cx="131" cy="92" rx="5.6" ry="10.5" fill="#090d16"/>
            <circle cx="127.5" cy="87.5" r="3.6" fill="#ffffff"/>
            <circle cx="134.5" cy="95.5" r="1.8" fill="#ffffff" opacity="0.95"/>
            <circle cx="128" cy="95.5" r="1.1" fill="#ffffff" opacity="0.75"/>
          </g>

          <g id="eyes-happy" style="display:none;">
            <path d="M78 94 Q89 80 100 94" stroke="#84cc16" stroke-width="4.2" stroke-linecap="round" fill="none"/>
            <path d="M78 94 Q89 80 100 94" stroke="#fef08a" stroke-width="1.8" stroke-linecap="round" fill="none"/>
            <path d="M120 94 Q131 80 142 94" stroke="#84cc16" stroke-width="4.2" stroke-linecap="round" fill="none"/>
            <path d="M120 94 Q131 80 142 94" stroke="#fef08a" stroke-width="1.8" stroke-linecap="round" fill="none"/>
          </g>

          <polygon points="107,103 113,103 110,107.5" fill="#f472b6"/>

          <g id="mouth-closed">
            <path d="M103 109 Q107 112.5 110 109 Q113 112.5 117 109" stroke="#94a3b8" stroke-width="1.8" fill="none" stroke-linecap="round"/>
          </g>
          <g id="mouth-talking" class="mouth-talking" style="display:none;">
            <path d="M101 109 Q110 125 119 109 Z" fill="#9f1239"/>
            <path d="M104 115 Q110 123 116 115 Z" fill="#f472b6"/>
            <path d="M102 109 Q106 112 110 109.5 Q114 112 118 109" stroke="#cbd5e1" stroke-width="1.3" fill="none" stroke-linecap="round"/>
          </g>
          <g id="mouth-happy" style="display:none;">
            <path d="M102 109 Q110 126 118 109 Z" fill="#f43f5e"/>
            <path d="M105 114 Q110 122 115 114" fill="#fda4af"/>
          </g>

          <g stroke="#ffffff" stroke-width="1.3" stroke-linecap="round" opacity="0.9">
            <line x1="78" y1="104" x2="48" y2="98"/>
            <line x1="77" y1="108" x2="46" y2="109"/>
            <line x1="78" y1="112" x2="50" y2="119"/>
            <line x1="142" y1="104" x2="172" y2="98"/>
            <line x1="143" y1="108" x2="174" y2="109"/>
            <line x1="142" y1="112" x2="170" y2="119"/>
          </g>

          <g id="cat-vector-accessories" style="display:none;">
            <g id="vec-acc-glasses">
              <circle cx="89" cy="92" r="17.5" fill="rgba(255, 255, 255, 0.22)" stroke="#090d16" stroke-width="4.2"/>
              <circle cx="89" cy="92" r="17.5" fill="none" stroke="url(#stripe-bw-vec)" stroke-width="2.8"/>
              <path d="M78 86 Q86 80 94 82" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.85"/>

              <circle cx="131" cy="92" r="17.5" fill="rgba(255, 255, 255, 0.22)" stroke="#090d16" stroke-width="4.2"/>
              <circle cx="131" cy="92" r="17.5" fill="none" stroke="url(#stripe-bw-vec)" stroke-width="2.8"/>
              <path d="M120 86 Q128 80 136 82" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.85"/>

              <path d="M106 91 Q110 86 114 91" stroke="#090d16" stroke-width="4.2" fill="none" stroke-linecap="round"/>
              <path d="M106 91 Q110 86 114 91" stroke="#ffffff" stroke-width="1.4" fill="none" opacity="0.75"/>

              <line x1="72" y1="92" x2="58" y2="89" stroke="#090d16" stroke-width="3.2" stroke-linecap="round"/>
              <line x1="148" y1="92" x2="162" y2="89" stroke="#090d16" stroke-width="3.2" stroke-linecap="round"/>
            </g>

            <g id="vec-acc-hat">
              <path d="M86 48 Q110 42 134 48 L132 54 Q110 48 88 54 Z" fill="#1e293b"/>
              <polygon points="110,24 154,38 110,50 66,38" fill="#0f172a" stroke="#334155" stroke-width="1.2"/>
              <circle cx="110" cy="38" r="3" fill="#eab308"/>
              <g class="mortar-tassel">
                <path d="M110 38 Q134 40 140 58" stroke="#ca8a04" stroke-width="2.2" fill="none"/>
                <polygon points="137,58 143,58 145,72 135,72" fill="#eab308"/>
              </g>
            </g>
          </g>
        </g>
      </svg>
    `;
  }
};