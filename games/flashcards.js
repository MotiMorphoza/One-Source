import { t } from "../ui/interfaceLanguage.js";
import { GameInterface } from "./gameInterface.js";
import { formatTime, safePercent, shuffle } from "../utils/helpers.js";
import { setDirection } from "../utils/text.js";
import { AudioEngine } from "../core/audio.js";
import { SpeechEngine } from "../core/speech.js";

export class FlashCardsGame extends GameInterface {
  constructor() {
    super("flashcards");
    this.deck = [];
    this.currentIndex = 0;
    this.flipped = false;
    this.direction = "source";
  }

  async onInit() {
    this.engine.setCallbacks({
      onTick: (elapsed) => {
        if (this.timerValue) {
          this.timerValue.textContent = formatTime(elapsed);
        }
      },
    });

    this.startRound();
  }

  startRound() {
    this.deck = [...this.context.data];
    this.currentIndex = 0;
    this.flipped = false;
    this.direction = "source";

    this.render();
    this.bindEvents();
    this.engine.start();
    this.loadCard();
  }

  render() {
    this.container.innerHTML = `
      <section class="game-shell">
        <header class="game-header">
          <div>
            <p class="game-label">${t("Flash Cards")}</p>
            <h2 id="flashTopicTitle"></h2>
            <p class="support-text" id="flashTopicLanguage"></p>
          </div>
          <div class="game-metrics">
            <span class="metric-pill">${t("Time")} <strong id="flashTimer">0s</strong></span>
            <span class="metric-pill">${t("Remaining")} <strong id="flashRemaining">0</strong></span>
            <button type="button" class="button button-success button-small metric-action" id="flashSpeak">${t("Speak")}</button>
          </div>
        </header>

        <div class="panel flash-panel">
          <button type="button" class="flash-card" id="flashCard">
            <span id="flashCardText" dir="auto"></span>
          </button>
          <p class="support-text">${t("Tap the card to flip it.")}</p>
        </div>

        <div class="button-row flash-actions">
          <button type="button" class="button button-violet" id="flashKnown">${t("I knew it")}</button>
          <button type="button" class="button button-danger" id="flashUnknown">${t("Another round")}</button>
        </div>

        <div class="button-row flash-actions">
          <button type="button" class="button button-forest" id="flashShuffle">${t("Shuffle")}</button>
          <button type="button" class="button button-secondary" id="flashDirection">${t("Flip direction")}</button>
        </div>
      </section>
    `;

    this.topicTitle = this.container.querySelector("#flashTopicTitle");
    this.topicLanguage = this.container.querySelector("#flashTopicLanguage");
    this.timerValue = this.container.querySelector("#flashTimer");
    this.remainingValue = this.container.querySelector("#flashRemaining");
    this.cardButton = this.container.querySelector("#flashCard");
    this.cardText = this.container.querySelector("#flashCardText");
    this.knownButton = this.container.querySelector("#flashKnown");
    this.unknownButton = this.container.querySelector("#flashUnknown");
    this.shuffleButton = this.container.querySelector("#flashShuffle");
    this.directionButton = this.container.querySelector("#flashDirection");
    this.speakButton = this.container.querySelector("#flashSpeak");
    this.topicTitle.textContent = this.context.topic.name;
    this.topicLanguage.textContent = this.context.languageLabel || "";
    this.speakButton.hidden = !SpeechEngine.supported;
    this.speakButton.style.display = SpeechEngine.supported ? "" : "none";
  }

  bindEvents() {
    this.handleFlip = () => {
      this.flipped = !this.flipped;
      AudioEngine.play("flip");
      this.updateCard();
    };

    this.handleKnown = () => {
      const current = this.deck[this.currentIndex];
      if (!current) {
        return;
      }

      this.engine.recordCorrect(current.id);
      this.currentIndex += 1;
      this.flipped = false;
      this.loadCard();
    };

    this.handleUnknown = () => {
      const current = this.deck[this.currentIndex];
      if (!current) {
        return;
      }

      this.engine.recordWrong(current);
      this.deck.push(current);
      this.currentIndex += 1;
      this.flipped = false;
      this.loadCard();
    };

    this.handleDirection = () => {
      this.direction = this.direction === "source" ? "target" : "source";
      this.flipped = false;
      this.updateCard();
    };

    this.handleSpeak = () => {
      const current = this.deck[this.currentIndex];
      if (!current) {
        return;
      }

      const frontKey = this.direction;
      const backKey = this.direction === "source" ? "target" : "source";
      const text = this.flipped ? current[backKey] : current[frontKey];
      SpeechEngine.speak(text, this.context.lang);
    };

    this.handleShuffle = () => {
      const remaining = this.deck.slice(this.currentIndex);
      if (remaining.length <= 1) {
        return;
      }

      this.deck = [
        ...this.deck.slice(0, this.currentIndex),
        ...shuffle(remaining),
      ];
      this.flipped = false;
      this.updateCard();
    };

    this.cardButton.addEventListener("click", this.handleFlip);
    this.handleResize = () => this.fitCardText();
    window.addEventListener("resize", this.handleResize);
    // The game screen is hidden until after initialization. Fit once the card has a width.
    let previousWidth = 0;
    this.cardResizeObserver = new ResizeObserver(([entry]) => {
      const { width } = entry.contentRect;
      if (width !== previousWidth) {
        previousWidth = width;
        this.fitCardText();
      }
    });
    this.cardResizeObserver.observe(this.cardButton);
    this.knownButton.addEventListener("click", this.handleKnown);
    this.unknownButton.addEventListener("click", this.handleUnknown);
    this.shuffleButton.addEventListener("click", this.handleShuffle);
    this.directionButton.addEventListener("click", this.handleDirection);
    this.speakButton?.addEventListener("click", this.handleSpeak);
  }

  loadCard() {
    if (this.currentIndex >= this.deck.length) {
      this.finishRound();
      return;
    }

    this.updateCard();
  }

  updateCard() {
    const current = this.deck[this.currentIndex];
    if (!current) {
      return;
    }

    const frontKey = this.direction;
    const backKey = this.direction === "source" ? "target" : "source";
    const text = this.flipped ? current[backKey] : current[frontKey];

    const words = text.split(/(\s+)/).filter(Boolean).map((part) => {
      if (/^\s/.test(part)) {
        return part;
      }
      const word = document.createElement("span");
      word.className = "flash-card__word";
      word.textContent = part;
      return word;
    });
    this.cardText.replaceChildren(...words);
    setDirection(this.cardText, text);
    this.fitCardText();
    this.remainingValue.textContent = String(this.deck.length - this.currentIndex);
  }

  fitCardText() {
    if (!this.cardText.isConnected || !this.cardText.textContent || !this.cardButton.clientWidth) {
      return;
    }

    const textStyle = this.cardText.style;
    textStyle.removeProperty("font-size");
    const baseSize = parseFloat(getComputedStyle(this.cardText).fontSize);
    const maxHeight = Math.max(baseSize * 1.15, window.innerHeight * 0.32);
    let low = 1;
    let high = Math.floor(maxHeight / 1.15);

    while (low < high) {
      const size = Math.ceil((low + high) / 2);
      textStyle.fontSize = `${size}px`;

      if (
        this.cardText.scrollWidth <= this.cardText.clientWidth &&
        this.cardText.getBoundingClientRect().height <= maxHeight
      ) {
        low = size;
      } else {
        high = size - 1;
      }
    }
    textStyle.fontSize = `${low}px`;
  }

  finishRound() {
    this.cardResizeObserver.disconnect();
    window.removeEventListener("resize", this.handleResize);
    const result = this.engine.end();
    const { stats, isBest, bestTime } = result;

    this.container.innerHTML = `
      <section class="results-shell panel">
        <p class="game-label">${t("Flash Cards")}</p>
        <h2>${t("Session complete")}</h2>
        <div class="results-grid">
          <div class="stat-tile"><strong>${formatTime(stats.time)}</strong><span>${t("Time")}</span></div>
          <div class="stat-tile"><strong>${stats.correct}</strong><span>${t("Correct")}</span></div>
          <div class="stat-tile"><strong>${stats.wrong}</strong><span>${t("Wrong")}</span></div>
          <div class="stat-tile"><strong>${safePercent(stats.correct, stats.attempts)}%</strong><span>${t("Accuracy")}</span></div>
        </div>
        <p class="support-text">${isBest ? t("New best time.") : t("Best time: {time}", { time: formatTime(bestTime) })}</p>
        <div class="button-row">
          <button type="button" class="button button-success" id="flashRestart">${t("Restart")}</button>
        </div>
      </section>
    `;

    this.container
      .querySelector("#flashRestart")
      .addEventListener("click", () => this.emit("app:restart-topic"));
  }

  onDestroy() {
    this.cardResizeObserver?.disconnect();
    window.removeEventListener("resize", this.handleResize);
    this.cardButton?.removeEventListener("click", this.handleFlip);
    this.knownButton?.removeEventListener("click", this.handleKnown);
    this.unknownButton?.removeEventListener("click", this.handleUnknown);
    this.shuffleButton?.removeEventListener("click", this.handleShuffle);
    this.directionButton?.removeEventListener("click", this.handleDirection);
    this.speakButton?.removeEventListener("click", this.handleSpeak);
  }
}
