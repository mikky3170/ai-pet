// [バージョン管理代表ファイル] v1.7.8 (作業版 Rev.22)
/* ==========================================================================
   AIペット アプリケーション・バージョン＆更新履歴統括管理 (version.js)
   - 【単一情報源の原則 (Single Source of Truth)】
     - 本ファイルのみでバージョン番号および公式更新履歴を一元管理します。
     - HTMLフッター、設定モーダル、システム診断ログへのバージョン自動注入を担います。
   ========================================================================== */

const VersionManager = {
  current: "v1.7.8",
  releaseDate: "2026-12-11",
  history: [
    {
      version: "v1.7.8",
      date: "2026-12-11",
      type: "fix",
      changes: "みーちゅ自然なしりとりラリー改善（パス戻し防止・キャッチボール継続）・名前呼びかけ厳重抑制＆倒置除去・キャッシュバスティング同期更新"
    },
    {
      version: "v1.7.7",
      date: "2026-12-11",
      type: "fix",
      changes: "気象予報エンジン高精度化（過去雨引きずり完全防止・時間帯推移自動生成・現在〜夜の正確な降水確率算出・ヘッダー＆絵日記整合性保護）"
    },
    {
      version: "v1.7.6",
      date: "2026-12-09",
      type: "feature",
      changes: "3頭の同居感＆スキンシップパック実装（パートナー交代引き継ぎバトンタッチセリフ・なでなで連続コンボ＆極楽スキンシップ演出）"
    },
    {
      version: "v1.7.5",
      date: "2026-12-09",
      type: "feature",
      changes: "気象予報連動・毎朝の服装＆傘アドバイス（最高/最低気温・降水確率判定）・朝のラッキーカラー＆コーデ判定・相談と言葉チェックの聞き分け最適化"
    },
    {
      version: "v1.7.4",
      date: "2026-12-09",
      type: "feature",
      changes: "PCビューワー3大フォント動的切替＆2大デザインテーマ・本文二重ヘッダー解消・スナップ枚数整合・みーちゅ完全統合・マナーモード朗読トースト案内"
    },
    {
      version: "v1.7.2",
      date: "2026-12-06",
      type: "fix",
      changes: "ちゅ〜る長音発音＆波ダッシュ正規化・絵日記ひとこと表記ゆれ完全吸収＆二重被り解消・朗読エンジン整合性改修"
    },
    {
      version: "v1.7.1",
      date: "2026-12-06",
      type: "feature",
      changes: "白猫みーちゅ手足解剖学整合・キャットアイ眼鏡＆立体ベレー帽刷新・まぶた首傾き角度連動・自然な博多美人調声＆呼びかけ適正化・パートナー選択ボタンUI改善"
    },
    {
      version: "v1.6.5",
      date: "2026-12-05",
      type: "fix",
      changes: "静的同期スクリプト読み込み化・依存順序完全保証・起動ライフサイクル安定化・特定ゴミ写真安全消去機能"
    },
    {
      version: "v1.6.0",
      date: "2026-12-04",
      type: "major",
      changes: "新パートナー「みーちゅ（白猫お姉さま）」完全統合・3大キャラクター切替・個別装飾＆まぶた独立管理"
    },
    {
      version: "v1.5.2",
      date: "2026-12-02",
      type: "feature",
      changes: "インカメラ対面お顔認識（家族・お友達・同僚お顔帳）・これなんだ？（物体当てクイズ）・服装表情パトロール実装"
    }
  ],

  applyToDOM() {
    const cur = (typeof getCurChar === 'function') ? getCurChar() : { id: 'kuro', name: 'クロちゃん' };
    const footerVerTag = document.getElementById('app-footer-version-tag');
    if (footerVerTag) {
      if (cur.id === 'shiro') {
        footerVerTag.textContent = `🦉 シロくん（ホウ博士） ${this.current}`;
      } else if (cur.id === 'meechu') {
        footerVerTag.textContent = `💋 みーちゅ ${this.current}`;
      } else {
        footerVerTag.textContent = `🐾 クロちゃん ${this.current}`;
      }
    }

    const modalVerTag = document.getElementById('setting-modal-version-tag');
    if (modalVerTag) {
      modalVerTag.textContent = `${this.current} (${this.releaseDate})`;
    }

    const container = document.getElementById('version-history-container');
    if (container) {
      container.innerHTML = this.history.map(item => `
        <div class="version-history-row">
          <div class="version-history-meta">
            <span class="version-tag-pill ${item.type}">${item.version}</span>
            <span class="version-date-text">${item.date}</span>
          </div>
          <div class="version-changes-text">${item.changes}</div>
        </div>
      `).join('');
    }

    if (typeof Logger !== 'undefined' && Logger.log) {
      Logger.log(`[VersionManager] システムバージョン: ${this.current} (${this.releaseDate}) 適用完了`, "info");
    }
  }
};

window.VersionManager = VersionManager;