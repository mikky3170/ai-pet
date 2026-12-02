// [バージョン一元管理 代表ファイル] 作業版 Rev.15
/* ==========================================================================
   AIペット システムバージョン管理 (version.js)
   - システム全体のバージョン番号を一元管理する代表ファイル
   - 設定画面モーダルおよびフッターDOMへの動的描画
   - 更新履歴（最新10件）の保持
   ========================================================================== */

const VersionManager = {
  current: "v1.5.3",
  releaseDate: "2026-12-02",
  history: [
    {
      version: "v1.5.3",
      date: "2026-12-02",
      description: "自発おしゃべりと無言あくびの完全分離（案A）、中央集権音声ライフサイクルによる口パク停止・アイドル復帰の徹底保証、読点自動補完順序是正と自然ブレス分割による早口防止"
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
    },
    {
      ver: "v1.3.5",
      date: "2026-11-14",
      desc: "新4大カラーテーマ（ノーマル・ダーク・フォレスト・キャンディ）実装、UIスタイリング刷新。"
    },
    {
      ver: "v1.3.0",
      date: "2026-11-07",
      desc: "砂時計キッチンタイマー、朝4時生活日切り替え絵日記帳、写真原本プール管理機能搭載。"
    },
    {
      ver: "v1.2.0",
      date: "2026-10-31",
      desc: "なかよしモード＆おてつだいモード（Function Calling店舗・ニュース検索）ハイブリッド対話基盤。"
    },
    {
      ver: "v1.1.0",
      date: "2026-10-23",
      desc: "実写完全一致ベクターSVGアバター生成、まぶた瞬き・メガネ位置リアルタイムキャリブレーション。"
    }
  ],

  applyToDOM() {
    const curChar = (typeof getCurChar === 'function') ? getCurChar() : { title: "クロちゃん", id: "kuro" };
    const isShiro = (curChar.id === 'shiro');

    const footerTag = document.getElementById('app-footer-version-tag');
    if (footerTag) {
      footerTag.textContent = isShiro ? `🦉 シロくん（ホウ博士） ${this.current}` : `🐾 クロちゃん ${this.current}`;
    }

    const settingsVerText = document.getElementById('settings-version-text');
    if (settingsVerText) {
      settingsVerText.textContent = `${this.current} (${this.releaseDate})`;
    }

    const historyContainer = document.getElementById('version-history-list');
    if (historyContainer) {
      historyContainer.innerHTML = this.history.map(item => `
        <div class="version-history-item" style="padding:6px 0; border-bottom:1px dashed var(--theme-border, #fed7aa); font-size:11.5px; line-height:1.5;">
          <div style="display:flex; justify-content:space-between; font-weight:800; color:var(--theme-primary-dark, #c2410c);">
            <span>${item.ver}</span>
            <span style="font-size:10.5px; opacity:0.8;">${item.date}</span>
          </div>
          <div style="color:var(--theme-text-main, #431407); margin-top:2px;">${item.desc}</div>
        </div>
      `).join('');
    }
  }
};

window.VersionManager = VersionManager;