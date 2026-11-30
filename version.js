// [稼働Ver 作業版 Rev.16] 正式確定（代表ファイル v1.5.0）・会社位置認識＆移動速度（電車・車）自動検知・シチュエーション連動おしゃべりモード搭載
/* ==========================================================================
   AIペット バージョン一元管理マネージャー (version.js)
   - システム全体のバージョン番号を一元定義（代表ファイル）
   - 更新履歴（最新10件）を動的にDOM（設定画面）へ描画
   ========================================================================== */

window.VersionManager = {
  current: "v1.5.0",

  history: [
    {
      version: "v1.5.0",
      date: "2026/11/26",
      changes: "会社（職場）GPS拠点登録と滞在判定機能の搭載。移動速度（電車・車移動）自動検知センサー実装。時間帯・場所（自宅・会社・移動中）・天気に合わせたシチュエーション連動おしゃべりモード（自発の話しかけ・頻度切替）新設。長文時の自然な息継ぎ（ブレス）朗読およびセリフ長さ厳格制御の安定化。"
    },
    {
      version: "v1.4.4",
      date: "2026/11/25",
      changes: "高画質写真原本（PC鑑賞・保管専用）と完全バックアップ（全生命データ管理・スマホ復元）の責務を完全分離。PCビューワーを写真ギャラリー鑑賞と見開き絵日記エディターの2モード独立UIへ刷新し誤上書きを構造的に遮断。大掃除処理による会話ログ内画像混入の完全パージおよび純テキスト化（1.4MBを数KBへスリム化）。しりとりプログラム審判の完全物理分離。"
    },
    {
      version: "v1.4.3",
      date: "2026/11/24",
      changes: "おてつだいモードのGemini公式Googleリアルタイム検索（Grounding）連携および現在時刻・曜日・営業中考慮の深掘りナビゲーション搭載（ひらめき電球・お天気アドバイス連動）。なかよしモードのしりとりプログラム審判（文字一致・『ん』敗北判定）となぞなぞ・クイズの出題強化。"
    },
    {
      version: "v1.4.2",
      date: "2026/11/23",
      changes: "キャラクターバックアップの完全独立化（他キャラの写真・ログ混入の完全根絶）。ストレージキーファクトリの一元化。リアル装飾SVGのプラグイン側移行による完全プラガブル化。PCビューワーのマルチキャラクター動的対応およびスマホ復元時の会話ログ安全保護マージ機能搭載。"
    },
    {
      version: "v1.4.1",
      date: "2026/11/22",
      changes: "単一状態機械（State Machine）によるステータス完全同期。応答オブジェクト入口正規化（表示・発話・保存の乖離根絶）。ビューワーにおける写真なし日手描きスケッチカード完全同期。"
    },
    {
      version: "v1.4.0",
      date: "2026/11/22",
      changes: "家族・友人・ゲストの話者バトンタッチ機能および関連UI・判定ロジックを完全撤廃。ロジックの肥大化・誤爆を根絶し、おやびん（助手）と一対一で心を通わせる愛らしい対話エンジンへ完全回帰。"
    },
    {
      version: "v1.3.2",
      date: "2026/11/22",
      changes: "幼馴染かまぶー君の本名『かますか』および音声認識ゆれの文脈連動型スマート名寄せ検証。"
    },
    {
      version: "v1.3.1",
      date: "2026/11/20",
      changes: "直近写真の継続対話エンジン新設（撮影後も写真を見直しながら質問・会話が可能に）。二重敬称の完全根絶。クロちゃんのシンキング時にお座り後ろ足を追加し自然な両足着地造形へ刷新。"
    },
    {
      version: "v1.3.0",
      date: "2026/11/19",
      changes: "同伴シチュエーション挨拶エンジン搭載（出先での仕事終わりに『おかえり』を言わずポケットから労う相棒認識）。表示用テキストとVOICEVOX読み仮名（display / speech）のJSON完全分離。"
    },
    {
      version: "v1.2.1",
      date: "2026/11/19",
      changes: "クロちゃんのスタイリッシュな実写一致ベクター造形（澄んだゴールドライムアイ・気品ある体躯・両手バンザイ肉球Happyポーズ）へ刷新。映画タイトル・会社名のカギ括弧二重読みを物理根絶。VOICEVOXローカル直結待機時間を5.5秒に緩和。"
    }
  ],

  applyToDOM() {
    // 1. 設定モーダルのタイトル右端のバージョン表示
    const settingModalVer = document.getElementById('setting-modal-version-tag');
    if (settingModalVer) {
      settingModalVer.textContent = `${this.current}`;
    }

    // 2. フッターのバージョン表示（アクティブキャラ名付き）
    const footerVer = document.getElementById('app-footer-version-tag');
    if (footerVer) {
      const curChar = (typeof getCurChar === 'function') ? getCurChar() : { name: "クロちゃん", id: "kuro" };
      footerVer.textContent = curChar.id === 'shiro' ? `🦉 シロくん（ホウ博士） ${this.current}` : `🐾 クロちゃん ${this.current}`;
    }

    // 3. 設定画面の更新履歴リスト（最新10件）
    const container = document.getElementById('version-history-container');
    if (container) {
      container.innerHTML = '';
      this.history.slice(0, 10).forEach(item => {
        const row = document.createElement('div');
        row.className = 'version-history-row';
        row.innerHTML = `
          <div class="version-history-meta">
            <span class="version-tag-pill feature">${item.version}</span>
            <span class="version-date-text">${item.date}</span>
          </div>
          <div class="version-changes-text">${item.changes}</div>
        `;
        container.appendChild(row);
      });
    }
  }
};