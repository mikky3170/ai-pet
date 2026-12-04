// [バージョン一元管理 代表ファイル] 作業版 Rev.18
/* ==========================================================================
   AIペット システムバージョン管理 (version.js)
   - システム全体のバージョン番号を一元管理する代表ファイル
   - 設定画面モーダルおよびフッターDOMへの動的描画
   - 更新履歴（最新10件）の保持
   ========================================================================== */

const VersionManager = {
  current: "v1.6.2",
  releaseDate: "2026-12-04",
  history: [
    {
      version: "v1.6.2",
      date: "2026-12-04",
      description: "STEP 2 UI＆PC連携完成。スマホ日記帳への「絵日記／会話ログ」ワンタップ切替タブ新設、14日超過IndexedDB過去ログ透過読み出し、PCビューワー過去全期間会話・写真完全連動。"
    },
    {
      version: "v1.6.1",
      date: "2026-12-04",
      description: "データ基盤改革＆写真プール1元管理（二重保持根絶）。スマホ内IndexedDB会話ログ自動退避（直近14日超は安全退避）、PCビューワー写真除去クリーンバックアップ出力機能を実装。"
    },
    {
      version: "v1.6.0",
      date: "2026-12-02",
      description: "インカメラ無音お顔認識・対面認識機能搭載。家族・お友達・同僚の3大区分お顔登録＆関係性に応じた自律対話、完全無音フレームキャプチャ、極小サムネイル安全管理を実装。"
    },
    {
      ver: "v1.5.3",
      date: "2026-12-02",
      desc: "自発おしゃべりと無言あくびの完全分離（案A）、中央集権音声ライフサイクルによる口パク停止・アイドル復帰の徹底保証、読点自動補完順序是正と自然ブレス分割による早口防止。"
    },
    {
      ver: "v1.5.2",
      date: "2026-12-02",
      desc: "全画面表示（フルスクリーン）ワンタップ切替機能追加、上部通知メッセージの完全センタリング。"
    },
    {
      ver: "v1.5.1",
      date: "2026-12-02",
      desc: "長文自然息継ぎ・自動読点補完、GPS穏やか自動追従、全ひらがな表示防止厳格スキーマ＆自己修復ガード導入。"
    },
    {
      ver: "v1.5.0",
      date: "2026-11-30",
      desc: "会社（職場）GPS拠点判定、電車・車高速移動検知、自発おしゃべり動的シチュエーション生成、マナーモード消音連携。"
    },
    {
      ver: "v1.4.1",
      date: "2026-11-27",
      desc: "絵日記写真集計正常化、会話ログスキーマ純化、起動時ゴミ清掃v5、完全独立バックアップ実装。"
    },
    {
      ver: "v1.4.0",
      date: "2026-11-24",
      desc: "シロくん（ホウ博士）知性派メガネフクロウプラグイン追加、パートナー完全切り替え対応。"
    },
    {
      ver: "v1.3.8",
      date: "2026-11-20",
      desc: "PCローカルTTS待機時間8.5秒拡大、Tailscale直結安定化、音声認識自声エコー完全根絶。"
    }
  ],

  applyToDOM() {
    const curChar = (typeof getCurChar === 'function') ? getCurChar() : { title: "クロちゃん", id: "kuro" };
    const isShiro = (curChar.id === 'shiro');

    const footerTag = document.getElementById('app-footer-version-tag');
    if (footerTag) {
      footerTag.textContent = isShiro ? `🦉 シロくん（ホウ博士） ${this.current}` : `🐾 クロちゃん ${this.current}`;
    }

    const settingsVerText = document.getElementById('setting-modal-version-tag');
    if (settingsVerText) {
      settingsVerText.textContent = `${this.current} (${this.releaseDate})`;
    }

    const historyContainer = document.getElementById('version-history-container');
    if (historyContainer) {
      historyContainer.innerHTML = this.history.map(item => `
        <div class="version-history-row">
          <div class="version-history-meta">
            <span class="version-tag-pill ${item.version === 'v1.6.2' ? 'major' : 'feature'}">${item.version || item.ver}</span>
            <span class="version-date-text">${item.date}</span>
          </div>
          <div class="version-changes-text">${item.description || item.desc}</div>
        </div>
      `).join('');
    }
  }
};

window.VersionManager = VersionManager;