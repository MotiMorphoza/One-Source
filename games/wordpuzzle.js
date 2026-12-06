import { t } from "../ui/interfaceLanguage.js";
import { GameInterface } from "./gameInterface.js";
import { formatTime, shuffle } from "../utils/helpers.js";
import { normalizeWhitespace, setDirection, tokenizeSentence } from "../utils/text.js";
import { AudioEngine } from "../core/audio.js";
import { SpeechEngine } from "../core/speech.js";

export class WordPuzzleGame extends GameInterface {
  constructor() {
    super("wordpuzzle");
    this.sentences = [];
    this.remainingSentences = [];
    this.skippedSentences = [];
    this.completedCount = 0;
    this.currentSentence = null;
    this.acceptedSources = [];
    this.sourceTokens = [];
    this.bankTokens = [];
    this.builtTokens = [];
    this.solved = false;
    this.canCountWrong = true;
  }

  async onInit() {
    this.engine.setCallbacks({
      onTick: (elapsed) => {
        if (this.timerValue) {
          this.timerValue.textContent = formatTime(elapsed);
        }
      },
    });

    this.sentences = [...this.context.data];
    this.remainingSentences = [...this.sentences];
    this.render();
    this.engine.start();
    this.loadSentence();
  }

  render() {
    this.container.innerHTML = `
      <section class="game-shell">
        <header class="game-header">
          <div>
            <p class="game-label">${t("Word Puzzle")}</p>
            <h2 id="puzzleTopicTitle"></h2>
            <p class="support-text" id="puzzleTopicLanguage"></p>
          </div>
          <div class="game-metrics">
            <span class="metric-pill">${t("Time")} <strong id="puzzleTimer">0s</strong></span>
            <span class="metric-pill">${t("Progress")} <strong id="puzzleProgress">0 / 0</strong></span>
          </div>
        </header>

        <div class="panel">
          <div class="translation-card">
            <span class="translation-label">${t("Translation")}</span>
            <p id="puzzleTranslation" dir="auto"></p>
          </div>
          <div class="token-zone token-zone--built" id="puzzleBuilt"></div>
          <div class="token-zone" id="puzzleBank"></div>
          <div class="button-row">
            <button type="button" class="button button-violet" id="puzzleHint">${t("Hint")}</button>
            <button type="button" class="button button-secondary" id="puzzleSpeak" disabled>${t("Speak sentence")}</button>
            <button type="button" class="button button-peach" id="puzzleNext">${t("Next sentence")}</button>
          </div>
        </div>
      </section>
    `;

    this.topicTitle = this.container.querySelector("#puzzleTopicTitle");
    this.topicLanguage = this.container.querySelector("#puzzleTopicLanguage");
    this.timerValue = this.container.querySelector("#puzzleTimer");
    this.progressValue = this.container.querySelector("#puzzleProgress");
    this.translationValue = this.container.querySelector("#puzzleTranslation");
    this.builtZone = this.container.querySelector("#puzzleBuilt");
    this.bankZone = this.container.querySelector("#puzzleBank");
    this.hintButton = this.container.querySelector("#puzzleHint");
    this.speakButton = this.container.querySelector("#puzzleSpeak");
    this.nextButton = this.container.querySelector("#puzzleNext");
    this.topicTitle.textContent = this.context.topic.name;
    this.topicLanguage.textContent = this.context.languageLabel || "";

    this.handleSpeak = () => {
      if (this.currentSentence) {
        SpeechEngine.speak(this.currentSentence.source, this.context.lang);
      }
    };

    this.handleNext = () => {
      if (!this.currentSentence) {
        return;
      }

      if (!this.solved) {
        this.skippedSentences.push(this.currentSentence);
      }

      this.loadSentence();
    };

    this.handleHint = () => {
      if (this.solved) {
        return;
      }

      const built = this.builtTokens.map((token) => token.text).join(" ");
      const canonicalPrefix = this.sourceTokens
        .slice(0, this.builtTokens.length)
        .join(" ");
      if (built !== canonicalPrefix) {
        this.builtZone.classList.add("token-zone--error");
        window.setTimeout(() => {
          this.builtZone?.classList.remove("token-zone--error");
        }, 440);
        return;
      }

      const nextText = this.sourceTokens[this.builtTokens.length];
      const tokenIndex = this.bankTokens.findIndex((token) => token.text === nextText);
      if (tokenIndex < 0) {
        return;
      }

      const [token] = this.bankTokens.splice(tokenIndex, 1);
      this.builtTokens.push(token);
      AudioEngine.play("click");
      this.renderTokens();
    };

    this.hintButton.addEventListener("click", this.handleHint);
    this.speakButton.addEventListener("click", this.handleSpeak);
    this.nextButton.addEventListener("click", this.handleNext);
  }

  loadSentence() {
    if (this.remainingSentences.length === 0) {
      if (this.skippedSentences.length > 0) {
        this.remainingSentences = this.skippedSentences;
        this.skippedSentences = [];
      } else {
        this.finishRound();
        return;
      }
    }

    this.currentSentence = this.remainingSentences.shift();
    this.acceptedSources = [
      this.currentSentence.source,
      ...(this.currentSentence.variants || []),
    ].map((sentence) => normalizeWhitespace(sentence));
    this.sourceTokens = tokenizeSentence(this.currentSentence.source);
    this.bankTokens = shuffle(
      this.sourceTokens.map((text, index) => ({
        id: `${this.currentSentence.id}:${index}`,
        text,
      })),
    );
    this.builtTokens = [];
    this.solved = false;
    this.canCountWrong = true;

    this.translationValue.textContent = this.currentSentence.target;
    setDirection(this.translationValue, this.currentSentence.target);

    this.progressValue.textContent = `${this.completedCount} / ${this.sentences.length}`;
    this.hintButton.disabled = false;
    this.speakButton.disabled = true;
    this.speakButton.classList.remove("button-sky");
    this.speakButton.classList.add("button-secondary");
    this.nextButton.disabled = false;
    this.nextButton.classList.remove("button-success");
    this.nextButton.classList.add("button-peach");

    this.renderTokens();
  }

  renderTokens() {
    this.builtZone.innerHTML = "";
    this.bankZone.innerHTML = "";

    const isSourceRTL = this.sourceTokens.some((token) => /[\u0591-\u07FF]/.test(token));
    this.builtZone.dir = isSourceRTL ? "rtl" : "ltr";
    this.bankZone.dir = isSourceRTL ? "rtl" : "ltr";

    this.builtTokens.forEach((token) => {
      this.builtZone.appendChild(this.createTokenButton(token, true));
    });

    this.bankTokens.forEach((token) => {
      this.bankZone.appendChild(this.createTokenButton(token, false));
    });

    this.evaluateSentence();
  }

  createTokenButton(token, fromBuiltZone) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "token-button";
    button.textContent = token.text;
    button.dir = "auto";
    button.classList.toggle("token-button--built", fromBuiltZone);
    button.addEventListener("click", () => {
      this.moveToken(token.id, fromBuiltZone);
    });
    return button;
  }

  moveToken(tokenId, fromBuiltZone) {
    if (this.solved) {
      return;
    }

    AudioEngine.play("click");
    this.canCountWrong = true;

    if (fromBuiltZone) {
      const index = this.builtTokens.findIndex((token) => token.id === tokenId);
      if (index >= 0) {
        this.bankTokens.push(this.builtTokens[index]);
        this.builtTokens.splice(index, 1);
      }
    } else {
      const index = this.bankTokens.findIndex((token) => token.id === tokenId);
      if (index >= 0) {
        const [token] = this.bankTokens.splice(index, 1);
        this.builtTokens.push(token);
        SpeechEngine.speak(token.text, this.context.lang);
      }
    }

    this.renderTokens();
  }

  evaluateSentence() {
    const built = this.builtTokens.map((token) => token.text).join(" ");
    const isAccepted = this.acceptedSources.includes(built);

    this.hintButton.disabled = this.solved;
    this.speakButton.disabled = !isAccepted;

    if (isAccepted && !this.solved) {
      this.solved = true;
      this.completedCount += 1;
      this.progressValue.textContent = `${this.completedCount} / ${this.sentences.length}`;
      this.speakButton.classList.remove("button-secondary");
      this.speakButton.classList.add("button-sky");
      this.nextButton.classList.remove("button-peach");
      this.nextButton.classList.add("button-success");
      this.engine.recordCorrect(this.currentSentence.id);
      return;
    }

    if (
      !isAccepted &&
      this.builtTokens.length === this.sourceTokens.length &&
      this.canCountWrong
    ) {
      this.canCountWrong = false;
      this.engine.recordWrong(this.currentSentence);
      this.builtZone.classList.add("token-zone--error");
      window.setTimeout(() => {
        this.builtZone?.classList.remove("token-zone--error");
      }, 440);
    }
  }

  finishRound() {
    const { stats, isBest, bestTime } = this.engine.end();

    this.container.innerHTML = `
      <section class="results-shell panel">
        <p class="game-label">${t("Word Puzzle")}</p>
        <h2>${t("Session complete")}</h2>
        <div class="results-grid">
          <div class="stat-tile"><strong>${formatTime(stats.time)}</strong><span>${t("Time")}</span></div>
          <div class="stat-tile"><strong>${stats.correct}</strong><span>${t("Solved")}</span></div>
          <div class="stat-tile"><strong>${stats.wrong}</strong><span>${t("Retries")}</span></div>
          <div class="stat-tile"><strong>${formatTime(bestTime)}</strong><span>${t("Best")}</span></div>
        </div>
        <p class="support-text">${isBest ? t("New best time.") : t("You can replay to improve your pace.")}</p>
        <div class="button-row">
          <button type="button" class="button button-success" id="puzzleRestart">${t("Restart")}</button>
        </div>
      </section>
    `;

    this.container
      .querySelector("#puzzleRestart")
      .addEventListener("click", () => this.emit("app:restart-topic"));
  }

  onDestroy() {
    this.hintButton?.removeEventListener("click", this.handleHint);
    this.speakButton?.removeEventListener("click", this.handleSpeak);
    this.nextButton?.removeEventListener("click", this.handleNext);
    SpeechEngine.stop();
  }
}
