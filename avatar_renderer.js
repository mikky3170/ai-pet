// [アバター描画＆アニメーションエンジン] 作業版 Rev.5 - 指先座標連動厳格サニタイズ＆セリフ被り防止上品極楽スキンシップエフェクト実装
/* ==========================================================================
   AIペット アバターレンダラー (avatar_renderer.js)
   - 【責務】ペットの外観描画、SVG動的変形、瞬き・まぶた制御、装飾調整
   - CatAvatarRenderer:
     - 4大ポーズ（idle, talking, thinking, happy）と感情切り替え
     - ベクターSVGアバター ＆ リアル写真モードの動的切替
     - プラグイン委譲型まぶた幾何学変形（cur.applyEyelidTransform）
     - リアル装飾（メガネ・帽子）の位置・スケール・回転CSS適用
     - ポフ煙・電球・ハート・あくび・空中くるりん着地トリガー
     - なでなで連続コンボ極楽スキンシップ演出（指先座標連動・NaN完全排除・セリフ被り完全防止設計）
     - クロちゃん・シロくん・みーちゅのマルチキャラクター完全対応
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
      this.wrapper.classList.remove('is-char-kuro', 'is-char-shiro', 'is-char-meechu');
      this.wrapper.classList.add(`is-char-${cur.id}`);
    }
    const adjustStage = document.getElementById('adjust-preview-stage');
    if (adjustStage) {
      adjustStage.classList.remove('is-char-kuro', 'is-char-shiro', 'is-char-meechu');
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
          if (img.src.endsWith('.png') || cur.id === 'shiro' || cur.id === 'meechu') img.classList.add('is-png');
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
        if (img.currentSrc?.endsWith('.png') || img.src?.endsWith('.png') || cur.id === 'shiro' || cur.id === 'meechu') {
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
    const isSleeping = (typeof AppCore !== 'undefined' && !AppCore.state.isRunning) || this.wrapper?.classList.contains('is-sleeping');
    const shouldClose = isSleeping || (typeof AppCore !== 'undefined' && AppCore.state.isCalibratingEyelid);

    if (typeof cur.applyEyelidTransform === 'function') {
      cur.applyEyelidTransform(c, leftEl, rightEl, shouldClose);
    } else {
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

  triggerComboEffect(comboCount = 1, clickX = null, clickY = null) {
    if (!this.wrapper) return;
    const cur = getCurChar();
    const isShiro = (cur.id === 'shiro');

    const icons = isShiro 
      ? ['🪶', '✨', '🌰', '🦉✨']
      : ['🐾', '✨', '💖', '💖✨'];

    const chosenIcon = icons[Math.min(comboCount - 1, icons.length - 1)];

    const spark = document.createElement('div');
    spark.className = 'combo-floating-stamp';
    if (comboCount >= 4) {
      spark.classList.add('is-combo-max');
    }
    spark.textContent = chosenIcon;

    const isValidX = (clickX !== null && typeof clickX === 'number' && Number.isFinite(clickX));
    const isValidY = (clickY !== null && typeof clickY === 'number' && Number.isFinite(clickY));

    if (isValidX && isValidY) {
      const wrapWidth = this.wrapper.clientWidth > 0 ? this.wrapper.clientWidth : 320;
      const wrapHeight = this.wrapper.clientHeight > 0 ? this.wrapper.clientHeight : 310;
      const clampedX = Math.max(30, Math.min(clickX, wrapWidth - 30));
      const clampedY = Math.max(50, Math.min(clickY, wrapHeight - 30));
      spark.style.left = `${clampedX}px`;
      spark.style.top = `${clampedY}px`;
    } else {
      const randomOffsetX = (Math.random() - 0.5) * 80;
      spark.style.left = `calc(50% + ${randomOffsetX}px)`;
      spark.style.top = `48%`;
    }

    this.wrapper.appendChild(spark);
    setTimeout(() => { spark.remove(); }, 850);

    if (comboCount >= 4) {
      this.triggerTouchHeart();
      if (this.catStageBox) {
        this.catStageBox.classList.remove('cat-stage-ecstasy'); void this.catStageBox.offsetWidth;
        this.catStageBox.classList.add('cat-stage-ecstasy');
        setTimeout(() => { if (this.catStageBox) this.catStageBox.classList.remove('cat-stage-ecstasy'); }, 600);
      }
    }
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