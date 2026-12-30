/**
 * 動画解析中に「かいせきちゅう、かいせきちゅう…」とダサいロボット声＋
 * チープな8bit電子ビープ音（矩形波）を延々と流すためのモジュール。
 */

const ROBOT_PHRASES = [
  'かいせきちゅう。かいせきちゅう。',
  'かいせきちゅう。',
  'ぴぽぱぽ、かいせきちゅう。',
  'かいせきちゅう。かいせきちゅう。',
];

class RobotAnalyzingLoop {
  private timerId: number | null = null;
  private audioCtx: AudioContext | null = null;
  private phraseIndex = 0;
  private active = false;

  private playRetroBeep(): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.audioCtx) {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }

      const now = this.audioCtx.currentTime;
      const notes = [440, 660, 520, 880]; // 昭和SFおもちゃロボット風のチープな電子音
      notes.forEach((freq, i) => {
        if (!this.audioCtx) return;
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, now + i * 0.075);

        gain.gain.setValueAtTime(0.045, now + i * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.065);

        osc.connect(gain);
        gain.connect(this.audioCtx.destination);

        osc.start(now + i * 0.075);
        osc.stop(now + i * 0.075 + 0.07);
      });
    } catch {
      // AudioContext非対応環境では無音で継続
    }
  }

  private speakOnce(): void {
    if (!this.active) return;

    this.playRetroBeep();

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const text = ROBOT_PHRASES[this.phraseIndex % ROBOT_PHRASES.length];
        this.phraseIndex += 1;

        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ja-JP';
        // できるだけダサいロボットっぽく：極端に低いピッチ＆やや単調なテンポ
        u.pitch = 0.25;
        u.rate = 0.88;
        u.volume = 0.9;
        window.speechSynthesis.speak(u);
      } catch {
        // 読み上げ非対応環境では無視
      }
    }
  }

  start(): void {
    this.stop();
    this.active = true;
    this.phraseIndex = 0;
    this.speakOnce();
    this.timerId = window.setInterval(() => {
      this.speakOnce();
    }, 2600);
  }

  stop(): void {
    this.active = false;
    if (this.timerId != null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }
}

export const robotAnalyzingVoice = new RobotAnalyzingLoop();
