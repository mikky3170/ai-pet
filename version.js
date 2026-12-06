// [バージョン一元管理 代表ファイル v1.7.0] 作業版 Rev.22
/* ==========================================================================
   AIペット システムバージョン管理 (version.js)
   - システム全体のバージョン番号を一元管理する代表ファイル
   - 設定画面モーダルおよびフッターDOMへの動的描画
   - 更新履歴（最新10件）の保持
   ========================================================================== */

const VersionManager = {
  current: "v1.7.0",
  releaseDate: "2026-12-06",
  history: [
    {
      version: "v1.7.0",
      date: "2026-12-06",
      description: "新キャラクター「みーちゅ（博多弁の白猫お姉さま）」完全統合（char_meechu.js、VOICEVOX話者ID:14、ベレー帽＆黒縁メガネ、艶やか癒やし対話・絵日記）、静的同期スクリプト読み込み化による起動ライフサイクル完全安定化、getCurChar重複宣言およびFIXED_LITE_MODELS多重定義の解消。"
    },
    {
      version: "v1.6.5",
      date: "2026-12-05",
      description: "基盤およびアプリエンジンの完全責務分離（storage_engine, io_engine, avatar_renderer, ai_thought, app.js）。スクリプトローダー依存解決、おやつ・スキンシップ・挨拶のキャラクタープラグイン委譲（ポリモーフィズム純化）。"
    },
    {
      version: "v1.6.4",
      date: "2026-12-05",
      description: "音声認識Watchdog（ゾンビ接続自動蘇生）機構搭載、カメラ・画面復帰時の音声ライフサイクル完全保証、キャラクタープラグイン仕様拡張（まぶた幾何学計算・おやつ・スキンシップ委譲による共通コア純化）。"
    },
    {
      version: "v1.6.3",
      date: "2026-12-05",
      description: "カメラ写真縦長バグ修正（アスペクト比忠実維持）、写真の直近3日ハイブリッド退避確立（4日以前はスマホ内IndexedDBへ自動退避・手動お掃除不要化）、完全バックアップ1本化＆PC記憶帳・辞書単体安全マージ読込を実装。"
    },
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
    }
  ],

  applyToDOM() {
    const curChar = (typeof getCurChar === 'function') ? getCurChar() : { title: "クロちゃん", id: "kuro" };

    const footerTag = document.getElementById('app-footer-version-tag');
    if (footerTag) {
      if (curChar.id === 'shiro') {
        footerTag.textContent = `🦉 シロくん（ホウ博士） ${this.current}`;
      } else if (curChar.id === 'meechu') {
        footerTag.textContent = `💋 みーちゅ ${this.current}`;
      } else {
        footerTag.textContent = `🐾 クロちゃん ${this.current}`;
      }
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
            <span class="version-tag-pill ${item.version === 'v1.7.0' ? 'major' : 'feature'}">${item.version || item.ver}</span>
            <span class="version-date-text">${item.date}</span>
          </div>
          <div class="version-changes-text">${item.description || item.desc}</div>
        </div>
      `).join('');
    }
  }
};

window.VersionManager = VersionManager;