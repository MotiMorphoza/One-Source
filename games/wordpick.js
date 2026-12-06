import { t } from "../ui/interfaceLanguage.js";
import { GameInterface } from "./gameInterface.js";
import { formatTime, shuffle } from "../utils/helpers.js";
import { isRTL, setDirection } from "../utils/text.js";
import { AudioEngine } from "../core/audio.js";
import { getWordPickGlosses } from "./wordpickGlosses.js";

export class WordPickGame extends GameInterface {
  constructor() {
    super("wordpick");
    this.questions = [];
    this.remainingQuestions = [];
    this.skippedQuestions = [];
    this.currentQuestion = null;
    this.correctAnswers = [];
    this.choices = [];
    this.solved = false;
    this.wrongRecorded = false;
    this.completedCount = 0;
    this.pendingTimeout = null;
  }

  async onInit() {
    this.engine.setCallbacks({
      onTick: (elapsed) => {
        if (this.timerValue) {
          this.timerValue.textContent = formatTime(elapsed);
        }
      },
    });

    this.questions = [...this.context.data];
    this.remainingQuestions = [...this.questions];
    this.render();
    this.engine.start();
    this.loadQuestion();
  }

  render() {
    this.container.innerHTML = `
      <section class="game-shell">
        <header class="game-header">
          <div>
            <p class="game-label">${t("Missing Word")}</p>
            <h2 id="pickTopicTitle"></h2>
            <p class="support-text" id="pickTopicLanguage"></p>
          </div>
          <div class="game-metrics">
            <span class="metric-pill">${t("Time")} <strong id="pickTimer">0s</strong></span>
            <span class="metric-pill">${t("Solved")} <strong id="pickProgress">0 / 0</strong></span>
          </div>
        </header>

        <div class="panel">
          <div class="word-pick-question" id="pickQuestion" dir="auto"></div>
          <p class="support-text word-pick-gloss-hint" id="pickGlossHint" hidden>${t("Tap an underlined word to see its translation.")}</p>
          <p class="word-pick-gloss" id="pickGloss" role="status" dir="auto"></p>
          <p class="translation-label">${t("Choose the missing word")}</p>
          <div class="word-pick-choices" id="pickChoices"></div>
          <div class="button-row">
            <button type="button" class="button button-peach" id="pickNext">${t("Next question")}</button>
          </div>
        </div>
      </section>
    `;

    this.topicTitle = this.container.querySelector("#pickTopicTitle");
    this.topicLanguage = this.container.querySelector("#pickTopicLanguage");
    this.timerValue = this.container.querySelector("#pickTimer");
    this.progressValue = this.container.querySelector("#pickProgress");
    this.questionValue = this.container.querySelector("#pickQuestion");
    this.glossHint = this.container.querySelector("#pickGlossHint");
    this.glossValue = this.container.querySelector("#pickGloss");
    this.choicesMount = this.container.querySelector("#pickChoices");
    this.nextButton = this.container.querySelector("#pickNext");
    this.topicTitle.textContent = this.context.topic.name;
    this.topicLanguage.textContent = this.context.languageLabel || "";

    this.handleNext = () => {
      if (!this.currentQuestion) {
        return;
      }

      if (!this.solved) {
        this.skippedQuestions.push(this.currentQuestion);
      }

      this.loadQuestion();
    };

    this.nextButton.addEventListener("click", this.handleNext);
  }

  loadQuestion() {
    if (this.remainingQuestions.length === 0) {
      if (this.skippedQuestions.length > 0) {
        this.remainingQuestions = this.skippedQuestions;
        this.skippedQuestions = [];
      } else {
        this.finishRound();
        return;
      }
    }

    this.currentQuestion = this.remainingQuestions.shift();
    this.correctAnswers = String(this.currentQuestion.target || "")
      .split(";")
      .map((answer) => answer.trim())
      .filter(Boolean);
    this.choices = [
      ...this.correctAnswers,
      ...(this.currentQuestion.variants || []),
    ].filter(Boolean);
    this.choices = [...new Set(this.choices)];
    this.choices = shuffle(this.choices);
    this.solved = false;
    this.wrongRecorded = false;

    this.questionValue.textContent = this.currentQuestion.source;
    this.glossHint.hidden = true;
    this.glossValue.textContent = "";
    setDirection(this.questionValue, this.currentQuestion.source);
    this.showGlosses();
    this.progressValue.textContent = `${this.completedCount} / ${this.questions.length}`;
    this.nextButton.disabled = false;
    this.nextButton.classList.remove("button-success");
    this.nextButton.classList.add("button-peach");
    this.renderChoices();
  }

  renderChoices() {
    this.choicesMount.innerHTML = "";

    this.choices.forEach((choice) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "word-pick-choice";
      button.textContent = choice;
      button.dir = "auto";
      button.classList.toggle("word-pick-choice--rtl", isRTL(choice));
      setDirection(button, choice);
      button.addEventListener("click", () => this.selectChoice(choice, button));
      this.choicesMount.appendChild(button);
    });
  }

  showGlosses(answer) {
    const question = this.currentQuestion.source;
    const words = getWordPickGlosses(question, this.context.lang);
    if (!words) return;

    const sentence = document.createElement("span");
    const wordButtons = [];
    const displayedQuestion = answer ? question.replace("___", answer) : question;
    for (const token of displayedQuestion.split(/([\p{L}\p{M}]+)/u)) {
      const translation = words.get(token);
      if (!translation) {
        sentence.append(token);
        continue;
      }

      const button = document.createElement("button");
      button.type = "button";
      button.className = "word-pick-gloss-word";
      button.textContent = token;
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-controls", "pickGloss");
      button.addEventListener("click", () => {
        wordButtons.forEach((wordButton) => {
          wordButton.setAttribute("aria-pressed", String(wordButton === button));
        });
        this.glossValue.textContent = translation;
      });
      wordButtons.push(button);
      sentence.append(button);
    }

    if (wordButtons.length > 0) {
      this.glossValue.lang = this.context.lang.split("-")[1];
      this.glossValue.textContent = "";
      this.questionValue.replaceChildren(sentence);
      this.glossHint.hidden = false;
    }
  }

  selectChoice(choice, button) {
    if (this.solved) {
      return;
    }

    if (this.correctAnswers.includes(choice)) {
      this.solved = true;
      this.completedCount += 1;
      this.progressValue.textContent = `${this.completedCount} / ${this.questions.length}`;
      button.classList.add("is-correct");
      this.choicesMount.querySelectorAll("button").forEach((choiceButton) => {
        choiceButton.disabled = true;
      });
      this.nextButton.classList.remove("button-peach");
      this.nextButton.classList.add("button-success");
      this.showGlosses(choice);
      this.engine.recordCorrect(this.currentQuestion.id);
      return;
    }

    if (!this.wrongRecorded) {
      this.wrongRecorded = true;
      this.engine.recordWrong(this.currentQuestion);
    }

    AudioEngine.play("error");
    button.classList.add("is-wrong");
    window.clearTimeout(this.pendingTimeout);
    this.pendingTimeout = window.setTimeout(() => {
      button.classList.remove("is-wrong");
    }, 440);
  }

  finishRound() {
    const { stats, isBest, bestTime } = this.engine.end();

    this.container.innerHTML = `
      <section class="results-shell panel">
        <p class="game-label">${t("Missing Word")}</p>
        <h2>${t("Session complete")}</h2>
        <div class="results-grid">
          <div class="stat-tile"><strong>${formatTime(stats.time)}</strong><span>${t("Time")}</span></div>
          <div class="stat-tile"><strong>${stats.correct}</strong><span>${t("Solved")}</span></div>
          <div class="stat-tile"><strong>${stats.wrong}</strong><span>${t("Wrong")}</span></div>
          <div class="stat-tile"><strong>${formatTime(bestTime)}</strong><span>${t("Best")}</span></div>
        </div>
        <p class="support-text">${isBest ? t("New best time.") : t("You can replay to improve your pace.")}</p>
        <div class="button-row">
          <button type="button" class="button button-success" id="pickRestart">${t("Restart")}</button>
        </div>
      </section>
    `;

    this.container
      .querySelector("#pickRestart")
      .addEventListener("click", () => this.emit("app:restart-topic"));
  }

  onDestroy() {
    window.clearTimeout(this.pendingTimeout);
    this.nextButton?.removeEventListener("click", this.handleNext);
  }
}
