import { initializeInterfaceLanguage, t } from "../ui/interfaceLanguage.js";
import { AudioEngine } from "./audio.js";
import { EventBus } from "./eventBus.js";
import { HubAdapter } from "./hubAdapter.js";
import {
  buildCustomPairRecord,
  getAvailableLanguagePairs,
  getLanguagePairLabels,
  isCreateNewLanguagePairValue,
  resolveLanguageLabel,
} from "./languagePairs.js";
import { Router } from "./router.js";
import { SessionEngine } from "./engine.js";
import { SpeechEngine } from "./speech.js";
import { Storage } from "./storage.js";
import {
  SENTENCE_TOPIC_NAME,
  createWordPuzzleTemplateList,
  isSystemTemplateList,
} from "./systemTemplates.js";
import { FlashCardsGame } from "../games/flashcards.js";
import { WordMatchGame } from "../games/wordmatch.js";
import { WordPuzzleGame } from "../games/wordpuzzle.js";
import { WordPickGame } from "../games/wordpick.js";
import { formatTopicName, renderAccordionTree } from "../ui/accordion.js";
import { renderLibraryRows, renderLibraryTopics } from "../ui/library.js";
import { Modal } from "../ui/modals.js";
import { renderStats } from "../ui/stats.js";
import { parseCsv } from "../utils/csv.js";
import { isMissingWordQuestion, isWordMatchPair, MIN_WORD_MATCH_PAIRS, normalizeWhitespace } from "../utils/text.js";

const GAME_REGISTRY = {
  flashcards: FlashCardsGame,
  wordmatch: WordMatchGame,
  wordpuzzle: WordPuzzleGame,
  wordpick: WordPickGame,
};
const LOCAL_LISTS_TITLE = "My lists";

function parseAcceptedVariants(value, source = "") {
  const normalizedSource = normalizeWhitespace(source);
  return [
    ...new Set(
      String(value || "")
        .split(/[;\r\n]+/)
        .map((variant) => normalizeWhitespace(variant))
        .filter((variant) => variant && variant !== normalizedSource),
    ),
  ];
}

function formatAcceptedVariants(row) {
  return Array.isArray(row?.variants) ? row.variants.join("\n") : "";
}

function getCategoryForTopic(topicName, record = {}) {
  return HubAdapter.inferCategory(topicName, record);
}

function getAllowedGamesForTopic(topicName, record = {}) {
  return HubAdapter.getAllowedGamesForTopic(topicName, record);
}

function getGameLabel(gameId) {
  const labels = {
    flashcards: "Flash Cards",
    wordmatch: "Word Match",
    wordpuzzle: "Word Puzzle",
    wordpick: "Missing Word",
  };

  return labels[gameId] || "Session";
}

function createDelimitedTextBlob(rows) {
  const lines = rows.map((row) => {
    const source = String(row.source || "")
      .replace(/\r?\n/g, " ")
      .replace(/\|/g, "-")
      .trim();
    const target = String(row.target || "")
      .replace(/\r?\n/g, " ")
      .replace(/\|/g, "-")
      .trim();
    const variants = Array.isArray(row.variants)
      ? row.variants
          .map((variant) => String(variant || "")
            .replace(/\r?\n/g, " ")
            .replace(/\|/g, "-")
            .replace(/;/g, ",")
            .trim())
          .filter(Boolean)
      : [];

    return [source, target, variants.join("; ")].filter((value, index) => index < 2 || value).join("|");
  });

  return new Blob(["\uFEFF", lines.join("\n")], { type: "text/plain;charset=utf-8" });
}

function createPathSeparator() {
  const separator = document.createElement("span");
  separator.className = "library-path__sep";
  separator.textContent = "|";
  return separator;
}

function flattenTopicTree(tree) {
  const records = [];

  Object.values(tree).forEach((groups) => {
    Object.values(groups).forEach((topics) => {
      topics.forEach((topic) => {
        records.push({
          ...topic,
          rowsCount:
            typeof topic.rowsCount === "number"
              ? topic.rowsCount
              : Array.isArray(topic.rows)
                ? topic.rows.length
                : null,
        });
      });
    });
  });

  return records;
}

function populateSelectOptions(select, options, placeholderLabel, selectedValue = "") {
  select.innerHTML = "";

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = t(placeholderLabel);
  select.appendChild(placeholder);

  options.forEach((entry) => {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = entry.id.startsWith("topic:") ? entry.title : t(entry.title);
    select.appendChild(option);
  });

  if (selectedValue && options.some((entry) => entry.id === selectedValue)) {
    select.value = selectedValue;
    return;
  }

  select.value = "";
}

class HubManager {
  constructor() {
    this.router = new Router();
    this.activeGame = null;
    this.selectedLang = null;
    this.selectedGame = null;
    this.selectedTopic = null;
    this.editingTopicId = null;
    this.librarySearchTimer = null;
    this.openTopicRoot = "";
    this.homeTopicLaunchInFlight = false;
  }

  init() {
    this.cacheDom();
    this.registerScreens();
    this.restorePreferences();
    const hiddenOriginMigration = Storage.migrateLegacyHiddenOrigins();
    if (hiddenOriginMigration.failed) {
      console.warn("Legacy hidden HUB origins could not be migrated.");
    }
    HubAdapter.init();
    this.populateLanguages(Storage.getPreference("studyLanguagePair", ""));
    this.selectedLang = this.dom.languageSelect.value || null;
    this.populateLibraryLanguages(this.selectedLang);
    this.populateLibraryTopicOptions();
    this.bindUi();
    this.bindAppEvents();
    this.router.navigate("home", { record: false });
    this.renderLibraryTopicList();
    this.renderQuickPractice();
    this.registerServiceWorker();
    document.body.classList.remove("app-booting");
  }

  cacheDom() {
    this.dom = {
      home: document.getElementById("screen-home"),
      library: document.getElementById("screen-library"),
      libraryEditor: document.getElementById("screen-library-editor"),
      game: document.getElementById("screen-game"),
      stats: document.getElementById("screen-stats"),
      contact: document.getElementById("screen-contact"),
      topbarControls: document.getElementById("topbarControls"),
      openHomeTopButton: document.getElementById("openHomeTopButton"),
      openAboutTopButton: document.getElementById("openAboutTopButton"),
      languageSelect: document.getElementById("languageSelect"),
      gameButtons: [...document.querySelectorAll("[data-game]")],
      gameChoicePanel: document.getElementById("gameChoicePanel"),
      changeGameButton: document.getElementById("changeGameButton"),
      topicPanel: document.getElementById("topicPanel"),
      topicTree: document.getElementById("topicTree"),
      openLibraryButton: document.getElementById("openLibraryButton"),
      libraryLangSelect: document.getElementById("libraryLangSelect"),
      libraryCustomPairFields: document.getElementById("libraryCustomPairFields"),
      libraryCustomSourceLabelInput: document.getElementById("libraryCustomSourceLabelInput"),
      libraryCustomTargetLabelInput: document.getElementById("libraryCustomTargetLabelInput"),
      libraryTopicInput: document.getElementById("libraryTopicInput"),
      libraryTopicSelect: document.getElementById("libraryTopicSelect"),
      libraryCustomTopicField: document.getElementById("libraryCustomTopicField"),
      libraryTopicNameInput: document.getElementById("libraryTopicNameInput"),
      createLibraryTopicButton: document.getElementById("createLibraryTopicButton"),
      importLibraryFileButton: document.getElementById("importLibraryFileButton"),
      libraryTopicsMount: document.getElementById("libraryTopicsMount"),
      libraryEditorMeta: document.getElementById("libraryEditorMeta"),
      addLibraryRowButton: document.getElementById("addLibraryRowButton"),
      exportLibraryTopicButton: document.getElementById("exportLibraryTopicButton"),
      renameLibraryTopicButton: document.getElementById("renameLibraryTopicButton"),
      librarySearchInput: document.getElementById("librarySearchInput"),
      libraryRowsMount: document.getElementById("libraryRowsMount"),
      backFromLibraryEditorTopButton: document.getElementById("backFromLibraryEditorTopButton"),
      backFromLibraryEditorButton: document.getElementById("backFromLibraryEditorButton"),
      openStatsButton: document.getElementById("openStatsButton"),
      gameMount: document.getElementById("gameMount"),
      statsMount: document.getElementById("statsMount"),
      openContactButton: document.getElementById("openContactButton"),
      resetStatsButton: document.getElementById("resetStatsButton"),
      toggleSound: document.getElementById("toggleSound"),
      toggleSpeech: document.getElementById("toggleSpeech"),
      importFileInput: document.getElementById("importFileInput"),
    };
  }

  registerScreens() {
    this.router.register("home", this.dom.home);
    this.router.register("library", this.dom.library);
    this.router.register("libraryEditor", this.dom.libraryEditor);
    this.router.register("game", this.dom.game);
    this.router.register("stats", this.dom.stats);
    this.router.register("contact", this.dom.contact);
  }

  restorePreferences() {
    AudioEngine.setEnabled(Storage.getPreference("audioEnabled", true));
    SpeechEngine.setEnabled(Storage.getPreference("speechEnabled", true));
    this.updateToggleLabels();
  }

  bindUi() {
    this.dom.languageSelect.addEventListener("change", (event) => {
      this.handleLanguageChange(event.target.value);
    });

    this.dom.libraryLangSelect.addEventListener("change", () => {
      this.handleLibraryLanguageChange();
    });

    this.dom.gameButtons.forEach((button) => {
      button.addEventListener("click", () => {
        this.handleGameSelection(button.dataset.game);
      });
    });

    const backupInput = document.querySelector("#restoreBackupInput");
    document.querySelector("#downloadBackupButton").addEventListener("click", () => {
      try {
        const url = URL.createObjectURL(new Blob([JSON.stringify(Storage.createBackup())], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "one-source-backup.json";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      } catch {
        Modal.error("Could not create the backup.");
      }
    });
    document.querySelector("#restoreBackupButton").addEventListener("click", () => backupInput.click());
    backupInput.addEventListener("change", async () => {
      const file = backupInput.files?.[0];
      backupInput.value = "";
      if (!file) return;
      try {
        const backup = JSON.parse(await file.text());
        if (!Storage.validateBackup(backup)) {
          Modal.error("This is not a valid ONE SOURCE backup.");
          return;
        }
        if (!await Modal.confirm("Restore this backup and replace the lists, progress and settings on this device?")) return;
        if (!Storage.restoreBackup(backup)) {
          Modal.error("Could not restore the backup.");
          return;
        }
        window.location.reload();
      } catch {
        Modal.error("Could not restore the backup.");
      }
    });

    this.dom.changeGameButton.addEventListener("click", () => {
      this.resetHomeGameSelection();
    });

    this.dom.openHomeTopButton.addEventListener("click", () => {
      if (!this.router.backToHome()) this.showHome();
    });

    this.dom.openAboutTopButton.addEventListener("click", async () => {
      const selectedLanguageId =
        this.selectedLang
        || this.dom.languageSelect.value
        || this.dom.libraryLangSelect.value
        || "";
      const activeLanguageId = isCreateNewLanguagePairValue(selectedLanguageId)
        ? ""
        : selectedLanguageId;
      const labels = getLanguagePairLabels(activeLanguageId);
      const action = await Modal.about({
        defaultLearningLanguage: labels.sourceLabel || "",
        defaultUserLanguage: labels.targetLabel || "",
      });
      if (action === "import") {
        this.showLibrary(activeLanguageId || this.dom.libraryLangSelect.value);
        this.triggerLibraryImport();
      }
    });

    this.dom.openLibraryButton.addEventListener("click", () => {
      this.showLibrary();
    });

    this.dom.createLibraryTopicButton.addEventListener("click", () => {
      this.createLibraryTopic();
    });

    this.dom.importLibraryFileButton.addEventListener("click", () => {
      this.triggerLibraryImport();
    });

    this.dom.libraryTopicSelect.addEventListener("change", () => {
      this.updateCustomTopicField();
    });

    this.dom.backFromLibraryEditorTopButton.addEventListener("click", () => {
      if (!this.router.backToLibrary()) this.showLibrary();
    });

    this.dom.backFromLibraryEditorButton.addEventListener("click", () => {
      if (!this.router.backToLibrary()) this.showLibrary();
    });

    this.dom.librarySearchInput.addEventListener("input", () => {
      window.clearTimeout(this.librarySearchTimer);
      this.librarySearchTimer = window.setTimeout(() => {
        this.renderLibraryEditor();
      }, 120);
    });

    this.dom.addLibraryRowButton.addEventListener("click", () => {
      this.addLibraryRow();
    });

    this.dom.renameLibraryTopicButton.addEventListener("click", () => {
      this.renameLibraryTopic();
    });

    this.dom.exportLibraryTopicButton.addEventListener("click", () => {
      this.exportLibraryTopic();
    });

    this.dom.openStatsButton.addEventListener("click", () => {
      this.showStats();
    });

    this.dom.openContactButton.addEventListener("click", () => {
      this.showContact();
    });

    this.dom.resetStatsButton.addEventListener("click", async () => {
      const confirmed = await Modal.confirm(
        "Delete saved sessions, records, and hard-item counts?",
      );

      if (!confirmed) {
        return;
      }

      Storage.clearNamespace("sessions");
      Storage.clearNamespace("best");
      Storage.clearNamespace("hard");
      this.cleanupUnusedLocalLanguagePairs();
      this.showStats();
    });

    this.dom.toggleSound.addEventListener("click", () => {
      const enabled = AudioEngine.toggle();
      Storage.setPreference("audioEnabled", enabled);
      this.updateToggleLabels();
    });

    this.dom.toggleSpeech.addEventListener("click", () => {
      const enabled = SpeechEngine.toggle();
      Storage.setPreference("speechEnabled", enabled);
      this.updateToggleLabels();
    });

    this.dom.importFileInput.addEventListener("change", async (event) => {
      await this.handleImportedFile(event.target.files?.[0] || null);
      event.target.value = "";
    });
  }

  bindAppEvents() {
    EventBus.on("app:show-home", () => {
      if (!this.router.backToHome()) this.showHome();
    });

    EventBus.on("app:restart-topic", () => {
      this.restartTopic();
    });

    EventBus.on("route:change", ({ name, topicId, restore }) => {
      this.updateTopbarState(name);
      if (!restore) return;

      if (name !== "game") this.destroyActiveGame();
      if (name === "home" || (name === "game" && !this.activeGame)) {
        this.showHome();
      } else if (name === "library") {
        this.renderLibraryTopicList();
      } else if (name === "libraryEditor") {
        this.showLibraryEditor(topicId);
      } else if (name === "stats") {
        this.showStats();
      }
    });
  }

  updateToggleLabels() {
    this.dom.toggleSound.textContent = AudioEngine.enabled ? t("Sound on") : t("Sound off");
    this.dom.toggleSpeech.textContent = SpeechEngine.enabled
      ? t("Speech on")
      : t("Speech off");
  }

  updateTopbarState(screenName = this.router.currentScreen) {
    const showHomeButton = screenName !== "home";
    const showAboutButton = screenName === "home";
    const showAudioButtons = screenName === "game";
    const showSpeechButton = showAudioButtons && this.selectedGame !== "wordmatch";
    const showOnlyAboutButton =
      showAboutButton && !showHomeButton && !showAudioButtons && !showSpeechButton;
    this.dom.openHomeTopButton.hidden = !showHomeButton;
    this.dom.openAboutTopButton.hidden = !showAboutButton;
    this.dom.toggleSound.hidden = !showAudioButtons;
    this.dom.toggleSpeech.hidden = !showSpeechButton;
    this.dom.openAboutTopButton.style.display = showAboutButton ? "" : "none";
    this.dom.toggleSound.style.display = showAudioButtons ? "" : "none";
    this.dom.toggleSpeech.style.display = showSpeechButton ? "" : "none";
    this.dom.openHomeTopButton.style.display = showHomeButton ? "" : "none";
    this.dom.topbarControls.classList.toggle("toggle-row--home-about-only", showOnlyAboutButton);
    this.dom.topbarControls.hidden = false;
  }

  handleStorageFailure(message) {
    const error = Storage.consumeLastError();
    if (!error) {
      return false;
    }

    const detail = error?.message ? ` ${error.message}` : "";
    Modal.error(`${message}${detail}`);
    return true;
  }

  populateLanguages(selectedValue = this.selectedLang || this.dom.languageSelect.value) {
    populateSelectOptions(
      this.dom.languageSelect,
      getAvailableLanguagePairs(),
      "Select a language pair",
      selectedValue,
    );
  }

  populateLibraryLanguages(selectedValue = this.dom.libraryLangSelect.value) {
    populateSelectOptions(
      this.dom.libraryLangSelect,
      getAvailableLanguagePairs({ includeCreateOption: true }),
      "Choose a language pair",
      selectedValue,
    );
    this.updateCustomLanguagePairFields();
  }

  populateLibraryTopicOptions() {
    const options = HubAdapter.getTopicSuggestions().map((topicName) => ({
      id: `topic:${topicName}`,
      title: formatTopicName(topicName),
    }));
    options.push({ id: "new", title: "Create new topic" });
    populateSelectOptions(
      this.dom.libraryTopicSelect,
      options,
      "Choose a topic",
      this.dom.libraryTopicSelect.value,
    );
    this.updateCustomTopicField();
  }

  updateCustomTopicField() {
    this.dom.libraryCustomTopicField.hidden = this.dom.libraryTopicSelect.value !== "new";
  }

  getSelectedLibraryTopicName() {
    const { value } = this.dom.libraryTopicSelect;
    const rawTopic = value === "new"
      ? normalizeWhitespace(this.dom.libraryTopicInput.value)
      : value.slice("topic:".length);
    return rawTopic ? HubAdapter.normalizeTopicName(rawTopic) : "";
  }

  updateCustomLanguagePairFields() {
    const showCustomPairFields = isCreateNewLanguagePairValue(this.dom.libraryLangSelect.value);
    this.dom.libraryCustomPairFields.hidden = !showCustomPairFields;
    this.dom.libraryCustomSourceLabelInput.disabled = !showCustomPairFields;
    this.dom.libraryCustomTargetLabelInput.disabled = !showCustomPairFields;
  }

  handleLibraryLanguageChange() {
    this.updateCustomLanguagePairFields();
  }

  isMobileViewport() {
    return window.matchMedia("(max-width: 768px)").matches;
  }

  scrollHomeToTopicPanel() {
    if (!this.isMobileViewport() || this.dom.topicPanel.hidden) {
      return;
    }

    window.requestAnimationFrame(() => {
      this.dom.topicPanel.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  }

  setHomeTopicIdleState() {
    if (!this.dom.startButton) {
      return;
    }

    this.dom.startButton.disabled = true;
    this.dom.startButton.textContent = t("Select a topic first");
  }

  setHomeTopicLoadingState() {
    if (!this.dom.startButton) {
      return;
    }

    this.dom.startButton.disabled = true;
    this.dom.startButton.textContent = t("Loading...");
  }

  setHomeTopicReadyState() {
    if (!this.dom.startButton) {
      return;
    }

    this.dom.startButton.disabled = false;
    this.dom.startButton.textContent = t("Start {game}", { game: t(getGameLabel(this.selectedGame)) });
  }

  handleLanguageChange(lang) {
    this.selectedLang = lang || null;
    if (lang) Storage.setPreference("studyLanguagePair", lang);
    this.resetHomeGameSelection();
    this.renderQuickPractice();
  }

  renderQuickPractice() {
    const last = Storage.getPreference("lastPractice");
    const topic = last?.lang === this.selectedLang
      ? flattenTopicTree(HubAdapter.buildTree(last.lang, {
        gameId: last.gameId,
        sourceScope: last.source === "hub" ? "hub" : "local",
        preferManagedCopies: false,
      })).find((entry) => last.source === "hub" ? entry.path === last.path : entry.id === last.id)
      : null;
    const review = this.selectedLang ? HubAdapter.getHardListTopics(this.selectedLang) : [];
    const recentButton = document.querySelector("#repeatPracticeButton");
    const reviewButton = document.querySelector("#reviewMistakesButton");
    recentButton.hidden = !topic;
    recentButton.onclick = topic ? () => this.startLibraryTopic(topic, last.gameId) : null;
    reviewButton.hidden = !review.length;
    reviewButton.onclick = review.length ? () => this.startLibraryTopic(review[0], "flashcards") : null;
    recentButton.parentElement.hidden = !topic && !review.length;
  }

  resetHomeGameSelection() {
    this.selectedGame = null;
    this.selectedTopic = null;
    this.dom.topicPanel.hidden = true;
    this.setHomeTopicIdleState();
    this.dom.topicTree.innerHTML = "";
    this.dom.gameChoicePanel.classList.remove("has-selected-game");
    this.dom.changeGameButton.hidden = true;

    this.dom.gameButtons.forEach((button) => {
      button.classList.remove("is-selected");
    });
  }

  handleGameSelection(gameId) {
    if (!this.selectedLang) {
      Modal.alert("Choose a language pair first.");
      return;
    }

    this.selectedGame = gameId;
    this.selectedTopic = null;
    this.openTopicRoot = "";
    this.setHomeTopicIdleState();
    this.dom.gameChoicePanel.classList.add("has-selected-game");
    this.dom.changeGameButton.hidden = false;

    this.dom.gameButtons.forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.game === gameId);
    });

    this.renderTopicTree();
    this.scrollHomeToTopicPanel();
  }

  renderTopicTree() {
    if (!this.selectedLang || !this.selectedGame) {
      return;
    }

    const hubTree = HubAdapter.buildTree(this.selectedLang, {
      gameId: this.selectedGame,
      preferManagedCopies: false,
      includeManagedHubCopies: false,
      sourceScope: "hub",
    });
    const localTree = HubAdapter.buildTree(this.selectedLang, {
      gameId: this.selectedGame,
      sourceScope: "local",
      includeGeneratedHardLists: true,
    });
    const tree = {};

    if (hubTree[HubAdapter.getRootTitle()]) {
      tree[HubAdapter.getRootTitle()] = hubTree[HubAdapter.getRootTitle()];
    }

    if (localTree[HubAdapter.getRootTitle()]) {
      tree[LOCAL_LISTS_TITLE] = localTree[HubAdapter.getRootTitle()];
    }

    const availableTopics = flattenTopicTree(tree);
    const selectedStillVisible =
      this.selectedTopic &&
      availableTopics.some((topic) => {
        if (this.selectedTopic.source === "hub" && topic.source === "hub") {
          return topic.path === this.selectedTopic.path;
        }

        return topic.id === this.selectedTopic.id;
      });

    if (!selectedStillVisible) {
      this.selectedTopic = null;
      this.setHomeTopicIdleState();
    }

    this.dom.topicPanel.hidden = false;
    this.dom.topicTree.innerHTML = "";
    this.dom.topicTree.appendChild(
      renderAccordionTree(tree, {
        selectedId: this.selectedTopic?.id || null,
        openFirstRoot: false,
        openBranchName: this.openTopicRoot,
        onSelect: (fileMeta, branchName) => this.handleHomeTopicSelection(fileMeta, branchName),
      }),
    );
  }

  async handleHomeTopicSelection(fileMeta, branchName) {
    if (!this.selectedGame || this.homeTopicLaunchInFlight) {
      return;
    }

    this.selectedTopic = fileMeta;
    this.openTopicRoot = branchName || "";
    this.homeTopicLaunchInFlight = true;
    this.setHomeTopicLoadingState();
    this.renderTopicTree();

    try {
      const result = await this.launchGame(this.selectedGame, fileMeta);
      if (result?.redirected) {
        return;
      }
      this.setHomeTopicReadyState();
    } catch (error) {
      Modal.error(t("Could not start the session: {error}", { error: error.message }));
      this.setHomeTopicReadyState();
      this.renderTopicTree();
    } finally {
      this.homeTopicLaunchInFlight = false;
    }
  }

  createUniqueTopicName(baseName, lang, topicName, excludeId = null) {
    const cleanBase = normalizeWhitespace(baseName) || "Untitled";

    if (!Storage.topicTitleExists(cleanBase, { lang, topicName, excludeId })) {
      return cleanBase;
    }

    let index = 2;
    let candidate = `${cleanBase} (${index})`;

    while (Storage.topicTitleExists(candidate, { lang, topicName, excludeId })) {
      index += 1;
      candidate = `${cleanBase} (${index})`;
    }

    return candidate;
  }

  getCustomLanguagePairDraft() {
    return buildCustomPairRecord(
      this.dom.libraryCustomSourceLabelInput.value,
      this.dom.libraryCustomTargetLabelInput.value,
    );
  }

  rollbackCreatedLibraryArtifacts(topicIds = [], pairId = null) {
    [...topicIds].reverse().forEach((topicId) => {
      if (topicId) {
        Storage.removeLibraryTopic(topicId);
      }
    });

    if (pairId) {
      Storage.removeLocalLanguagePair(pairId);
    }
  }

  redirectSystemTemplateLaunch(topicMeta) {
    if (!topicMeta?.id) {
      return true;
    }

    this.selectedTopic = null;
    this.setHomeTopicIdleState();
    this.showLibraryEditor(topicMeta.id);
    return true;
  }

  async prepareTopicForLaunch(gameId, topicMeta) {
    if (topicMeta.source === "hub") {
      const rows = await HubAdapter.loadTopic(topicMeta);
      const cachedTopic = HubAdapter.ensureLocalTopic(topicMeta, rows, {
        category: topicMeta.category,
        allowedGames: topicMeta.allowedGames,
        source: "hub-cache",
      });
      if (!cachedTopic) {
        this.handleStorageFailure(
          "The session started, but the local cached copy could not be saved.",
        );
      }
      this.renderLibraryTopicList();

      return {
        topicMeta,
        data: rows,
      };
    }

    const data = topicMeta.source === "hub-cache"
      ? (await HubAdapter.refreshCachedTopic(topicMeta)).rows
      : await HubAdapter.loadTopic(topicMeta);
    return { topicMeta, data };
  }

  async launchGame(gameId, topicMeta) {
    const managedHubCopy = topicMeta?.source === "hub"
      ? HubAdapter.findManagedCopy(topicMeta.path)
      : null;
    const latestTopic =
      managedHubCopy ||
      (topicMeta?.source && topicMeta.source !== "hub" && topicMeta.id
        ? Storage.getLibraryTopic(topicMeta.id) || topicMeta
        : topicMeta);

    if (isSystemTemplateList(latestTopic)) {
      this.redirectSystemTemplateLaunch(latestTopic);
      return { launched: false, redirected: true };
    }

    const prepared = await this.prepareTopicForLaunch(gameId, latestTopic);
    this.selectedTopic = prepared.topicMeta;

    if (this.selectedTopic.lang) {
      this.selectedLang = this.selectedTopic.lang;
      this.dom.languageSelect.value = this.selectedLang;
    }

    this.selectedGame = gameId;
    this.renderTopicTree();

    const launched = await this.launchGameWithData(gameId, prepared.topicMeta, prepared.data);
    return { launched, redirected: false };
  }

  async launchGameWithData(gameId, topicMeta, data) {
    if (!data.length && gameId !== "wordmatch") {
      throw new Error("The selected file does not contain usable rows.");
    }

    const playableData = gameId === "wordmatch"
      ? data.filter(isWordMatchPair)
      : data;
    if (gameId === "wordmatch" && playableData.length < MIN_WORD_MATCH_PAIRS) {
      Modal.alert("Word Match needs at least 7 short pairs. Choose a different list or game.");
      return false;
    }

    if (gameId === "wordpick" && !playableData.every(isMissingWordQuestion)) {
      Modal.alert("Every Missing Word question needs a blank, an answer, and at least one wrong choice.");
      return false;
    }

    const GameModule = GAME_REGISTRY[gameId];
    if (!GameModule) {
      throw new Error(`Unknown game "${gameId}"`);
    }

    this.destroyActiveGame();
    const engine = new SessionEngine(gameId, {
      id: topicMeta.id,
      name: topicMeta.name,
      path: topicMeta.path,
      originPath: topicMeta.originPath || null,
      lang: topicMeta.lang,
      topicName: topicMeta.topicName,
      category: topicMeta.category,
      allowedGames: topicMeta.allowedGames,
      isSystemTemplate: topicMeta.isSystemTemplate === true,
      systemTemplateKind: topicMeta.systemTemplateKind || null,
    });

    this.activeGame = new GameModule();
    await this.activeGame.init(
      this.dom.gameMount,
      {
        lang: topicMeta.lang,
        languageLabel: resolveLanguageLabel(topicMeta.lang),
        topic: topicMeta,
        data: playableData,
      },
      engine,
    );

    if (topicMeta.source !== "hard-list") {
      const { id, lang, path, source } = topicMeta;
      Storage.setPreference("lastPractice", { id, lang, path, source, gameId });
    }
    this.router.navigate("game");
    if (this.isMobileViewport()) {
      const game = this.activeGame;
      window.requestAnimationFrame(() => {
        if (this.activeGame === game && this.router.currentScreen === "game") {
          const board = gameId === "wordmatch" ? this.dom.gameMount.querySelector("#matchBoard") : null;
          const target = board || this.dom.gameMount;
          target.scrollIntoView({
            block: board ? "start" : "end",
            inline: "nearest",
            behavior: "instant",
          });
        }
      });
    }
    return true;
  }

  triggerLibraryImport() {
    this.dom.importFileInput.click();
  }

  async handleImportedFile(file) {
    if (!file) return;

    try {
      const data = parseCsv(await file.text(), `import-${file.name}`);
      if (!data.length) throw new Error(t("The selected file does not contain usable rows."));

      const pairs = getAvailableLanguagePairs();
      const topics = HubAdapter.getTopicSuggestions();
      const fileBaseName = file.name.replace(/\.[^./]+$/, "").trim();
      const missingWord = data.every(isMissingWordQuestion);
      const defaultTopic = this.getSelectedLibraryTopicName()
        || (missingWord ? "word pick" : "vocabulary");
      const fields = await Modal.form({
        title: "Import list",
        message: t("{count} rows. First row: {source} → {target}", {
          count: data.length,
          source: data[0].source,
          target: data[0].target,
        }),
        confirmLabel: "Import list",
        fields: [
          { id: "lang", label: "Language pair", value: pairs.some(({ id }) => id === this.dom.libraryLangSelect.value) ? this.dom.libraryLangSelect.value : this.selectedLang,
            options: [{ value: "", label: "Choose a language pair" }, ...pairs.map(({ id, title }) => ({ value: id, label: title }))] },
          { id: "topicName", label: "Topic", value: defaultTopic,
            options: [...new Set([...topics, defaultTopic])].map((name) => ({ value: name, label: formatTopicName(name) })) },
          { id: "name", label: "List name", value: normalizeWhitespace(this.dom.libraryTopicNameInput.value) || fileBaseName },
          { id: "afterImport", label: "After import", value: "practice",
            options: [{ value: "practice", label: "Start practice" }, { value: "edit", label: "Open in editor" }] },
        ],
        validate: ({ lang, topicName }) => {
          if (!pairs.some((pair) => pair.id === lang)) return "Choose a language pair";
          if (getAllowedGamesForTopic(topicName).includes("wordpick") && !missingWord) {
            return "Every Missing Word question needs a blank, an answer, and at least one wrong choice.";
          }
          return null;
        },
      });
      if (!fields) return;

      const { lang, topicName } = fields;
      const category = getCategoryForTopic(topicName);
      const uniqueName = this.createUniqueTopicName(
        normalizeWhitespace(fields.name) || fileBaseName || "Imported file", lang, topicName,
      );
      const topic = Storage.createLibraryTopic({
        name: uniqueName,
        fileName: file.name,
        lang,
        topicName,
        source: "import",
        category,
        allowedGames: getAllowedGamesForTopic(topicName),
        rows: data,
      });

      if (!topic) {
        if (
          this.handleStorageFailure(
            "The file could not be saved to the local library.",
          )
        ) {
          return;
        }
        throw new Error("The file could not be saved to the local library.");
      }

      this.dom.libraryTopicNameInput.value = "";
      this.renderLibraryTopicList();
      this.renderTopicTreeIfReady();

      if (fields.afterImport === "practice") {
        const game = topic.allowedGames.includes("wordpick") ? "wordpick" : category === "sentences" ? "wordpuzzle" : "flashcards";
        await this.startLibraryTopic(topic, game);
        return;
      }

      this.editingTopicId = topic.id;
      this.showLibraryEditor(topic.id);
    } catch (error) {
      Modal.error(t("Could not import the file: {error}", { error: error.message }));
    }
  }

  renderTopicTreeIfReady() {
    if (this.selectedLang && this.selectedGame) {
      this.renderTopicTree();
    }
  }

  showLibrary(selectedLanguage = this.selectedLang || this.dom.libraryLangSelect.value, options) {
    this.destroyActiveGame();
    this.populateLibraryLanguages(selectedLanguage);
    this.populateLibraryTopicOptions();
    this.renderLibraryTopicList();
    this.router.navigate("library", options);
  }

  renderLibraryTopicList() {
    this.populateLibraryTopicOptions();
    const languages = getAvailableLanguagePairs().map((language) => language.id);
    const seen = new Set();
    const topics = languages
      .flatMap((languageId) =>
        flattenTopicTree(
          HubAdapter.buildTree(languageId, {
            sourceScope: "all",
            includeGeneratedHardLists: true,
          }),
        ),
      )
      .filter((topic) => {
        if (topic.source === "hub") {
          return false;
        }

        const key = topic.originPath || topic.path || topic.id;
        if (seen.has(key)) {
          return false;
        }

        seen.add(key);
        return true;
      })
      .sort((a, b) => {
        const left = `${resolveLanguageLabel(a.lang)}|${a.topicName}|${a.name}`.toLowerCase();
        const right = `${resolveLanguageLabel(b.lang)}|${b.topicName}|${b.name}`.toLowerCase();
        return left.localeCompare(right);
      });

    renderLibraryTopics(this.dom.libraryTopicsMount, {
      topics,
      onEdit: (topicMeta) => this.manageLibraryTopic(topicMeta),
      onDelete: (topicMeta) => this.deleteTopicFromLibrary(topicMeta),
      onStart: (topicMeta, gameId) => this.startLibraryTopic(topicMeta, gameId),
    });
  }

  createLibraryTopic() {
    const selectedLanguage = this.dom.libraryLangSelect.value;
    const topicName = this.getSelectedLibraryTopicName();
    const name = normalizeWhitespace(this.dom.libraryTopicNameInput.value);

    if (!selectedLanguage) {
      Modal.alert("Choose a language pair before creating a local list.");
      return;
    }

    if (!topicName) {
      Modal.alert("Type a topic before creating a local list.");
      return;
    }

    if (!name) {
      Modal.alert("Type a name for the new local list.");
      return;
    }

    let lang = selectedLanguage;
    let createdPair = null;
    const createdTopicIds = [];

    if (isCreateNewLanguagePairValue(selectedLanguage)) {
      const pairDraft = this.getCustomLanguagePairDraft();

      if (!pairDraft.sourceLabel || !pairDraft.targetLabel) {
        Modal.alert("Type both language labels before creating the new list.");
        return;
      }

      const existingPair = Storage.findLocalLanguagePairByLabels(
        pairDraft.sourceLabel,
        pairDraft.targetLabel,
      );
      if (existingPair) {
        Modal.alert("That custom language pair already exists. Choose it from the selector.");
        return;
      }

      createdPair = Storage.createLocalLanguagePair(pairDraft);
      if (!createdPair) {
        if (this.handleStorageFailure("The custom language pair could not be created.")) {
          return;
        }
        Modal.error("The custom language pair could not be created.");
        return;
      }

      lang = createdPair.id;
    }

    const category = getCategoryForTopic(topicName);
    const allowedGames = getAllowedGamesForTopic(topicName);

    if (Storage.topicTitleExists(name, { lang, category, topicName })) {
      if (createdPair) {
        this.rollbackCreatedLibraryArtifacts([], createdPair.id);
      }
      Modal.alert("A local list with this name already exists for that language and type.");
      return;
    }

    if (createdPair && topicName !== SENTENCE_TOPIC_NAME) {
      const templateTopic = Storage.createLibraryTopic(createWordPuzzleTemplateList(lang));
      if (!templateTopic) {
        this.rollbackCreatedLibraryArtifacts([], createdPair.id);
        if (this.handleStorageFailure("The required Word Puzzle setup list could not be created.")) {
          return;
        }
        Modal.error("The required Word Puzzle setup list could not be created.");
        return;
      }

      createdTopicIds.push(templateTopic.id);
    }

    const topic = Storage.createLibraryTopic({
      name,
      lang,
      topicName,
      source: "local",
      category,
      allowedGames,
      rows: [],
    });

    if (!topic) {
      this.rollbackCreatedLibraryArtifacts(createdTopicIds, createdPair?.id || null);
      if (this.handleStorageFailure("The list could not be created.")) {
        return;
      }
      Modal.error("The list could not be created.");
      return;
    }

    this.dom.libraryTopicNameInput.value = "";
    this.dom.libraryCustomSourceLabelInput.value = "";
    this.dom.libraryCustomTargetLabelInput.value = "";
    this.selectedLang = lang;
    this.selectedTopic = null;
    this.populateLanguages(lang);
    this.dom.languageSelect.value = lang;
    this.populateLibraryLanguages(lang);
    this.renderLibraryTopicList();
    this.renderTopicTreeIfReady();
    this.showLibraryEditor(topic.id);
  }

  showLibraryEditor(topicId) {
    this.editingTopicId = topicId;
    window.clearTimeout(this.librarySearchTimer);
    this.dom.librarySearchInput.value = "";
    if (!this.getEditingTopic()) {
      this.showLibrary(this.dom.libraryLangSelect.value, { record: false });
      return;
    }
    this.renderLibraryEditor();
    this.router.navigate("libraryEditor", { topicId });
  }

  getEditingTopic() {
    if (!this.editingTopicId) {
      return null;
    }

    return Storage.getLibraryTopic(this.editingTopicId)
      || HubAdapter.getVirtualTopicById(this.editingTopicId);
  }

  refreshLanguageSelectors(selectedValue = this.selectedLang || "") {
    this.populateLanguages(selectedValue);
    this.populateLibraryLanguages(
      this.dom.libraryLangSelect.value || selectedValue,
    );
  }

  cleanupUnusedLocalLanguagePair(lang) {
    const pair = Storage.getLocalLanguagePair(lang);
    if (!pair) {
      return false;
    }

    const hasTopics = Storage.hasLibraryTopicsForLanguage(lang);
    const hasHardItems = Storage.getHardListSummary(lang).total > 0;
    if (hasTopics || hasHardItems) {
      return false;
    }

    const removed = Storage.removeLocalLanguagePair(lang);
    if (!removed) {
      return false;
    }

    if (Storage.getPreference("studyLanguagePair") === lang) Storage.setPreference("studyLanguagePair", null);

    if (this.selectedLang === lang) {
      this.selectedLang = null;
      this.selectedTopic = null;
      this.selectedGame = null;
      this.setHomeTopicIdleState();
    }

    if (this.dom.libraryLangSelect.value === lang) {
      this.dom.libraryLangSelect.value = "";
    }

    this.refreshLanguageSelectors();
    return true;
  }

  cleanupUnusedLocalLanguagePairs() {
    Storage.getLocalLanguagePairs().forEach((pair) => {
      this.cleanupUnusedLocalLanguagePair(pair.id);
    });
  }

  isHardListTopic(topic) {
    return topic?.source === "hard-list";
  }

  ensureMineTopic(topic) {
    if (!topic || topic.source !== "hub-cache") {
      return topic;
    }

    const promoted = Storage.saveLibraryTopic({
      ...topic,
      source: "hub-copy",
    }, topic.rows);

    return promoted ? Storage.getLibraryTopic(topic.id) : topic;
  }

  renderLibraryEditor() {
    const topic = this.getEditingTopic();

    if (!topic) {
      this.showLibrary();
      return;
    }

    this.dom.libraryEditorMeta.textContent = "";
    this.dom.libraryEditorMeta.dir = "ltr";

    const lang = document.createElement("span");
    lang.className = "library-path__lang";
    lang.dir = "auto";
    lang.textContent = resolveLanguageLabel(topic.lang);

    const topicName = document.createElement("span");
    topicName.className = "library-path__topic";
    topicName.dir = "auto";
    topicName.textContent = topic.topicName;

    const name = document.createElement("span");
    name.className = "library-topic-card__name library-path__name";
    name.dir = "auto";
    name.textContent = topic.name;

    this.dom.libraryEditorMeta.append(
      lang,
      createPathSeparator(),
      topicName,
      createPathSeparator(),
      name,
    );

    const isHardList = this.isHardListTopic(topic);
    this.dom.addLibraryRowButton.hidden = isHardList;
    this.dom.renameLibraryTopicButton.hidden = isHardList;

    const query = normalizeWhitespace(this.dom.librarySearchInput.value).toLowerCase();
    const rows = topic.rows.filter((row) => {
      if (!query) {
        return true;
      }

      return (
        row.source.toLowerCase().includes(query) || row.target.toLowerCase().includes(query)
      );
    });

    renderLibraryRows(this.dom.libraryRowsMount, {
      rows,
      onEdit: (rowId) => this.editLibraryRow(rowId),
      onDelete: (rowId) => this.deleteLibraryRow(rowId),
      showEdit: !isHardList,
    });
  }

  async addLibraryRow() {
    let topic = this.getEditingTopic();
    if (!topic) {
      return;
    }

    if (this.isHardListTopic(topic)) {
      Modal.alert("Hard lists are generated from mistakes and cannot be edited manually.");
      return;
    }

    topic = this.ensureMineTopic(topic);

    const sourceLabel =
      topic.category === "sentences" ? "Source sentence" : "Learning language";
    const fields = [
      {
        id: "source",
        label: sourceLabel,
        value: "",
        placeholder: sourceLabel,
      },
      {
        id: "target",
        label: "Translation",
        value: "",
        placeholder: "Translation",
      },
    ];
    if (topic.category === "sentences") {
      fields.push({
        id: "variants",
        label: "Accepted alternatives",
        value: "",
        placeholder: "One alternative per line",
        multiline: true,
        rows: 3,
      });
    }

    const rowValues = await Modal.form({
      title: topic.category === "sentences" ? "Add sentence" : "Add row",
      message: "Add a new source and translation pair.",
      confirmLabel: "Save",
      fields,
      validate: (values) => (
        !normalizeWhitespace(values.source) || !normalizeWhitespace(values.target)
          ? "Both sides of the row are required."
          : ""
      ),
    });

    if (!rowValues) {
      return;
    }

    const updated = Storage.addLibraryRow(topic.id, {
      source: rowValues.source,
      target: rowValues.target,
      variants: parseAcceptedVariants(rowValues.variants, rowValues.source),
    });

    if (this.handleStorageFailure("The row could not be saved locally.")) {
      return;
    }

    if (!updated) {
      Modal.alert("Both sides of the row are required.");
      return;
    }

    this.renderLibraryTopicList();
    this.renderLibraryEditor();
    this.renderTopicTreeIfReady();

    if (this.selectedTopic?.id === topic.id) {
      this.selectedTopic = updated;
    }
  }

  async editLibraryRow(rowId) {
    let topic = this.getEditingTopic();
    const row = topic?.rows.find((entry) => entry.id === rowId);

    if (!topic || !row) {
      return;
    }

    if (this.isHardListTopic(topic)) {
      Modal.alert("Hard lists are generated from mistakes. Delete a row to remove it from the hard list.");
      return;
    }

    const fields = [
      {
        id: "source",
        label: "Source",
        value: row.source,
        placeholder: "Source",
      },
      {
        id: "target",
        label: "Translation",
        value: row.target,
        placeholder: "Translation",
      },
    ];
    if (topic.category === "sentences") {
      fields.push({
        id: "variants",
        label: "Accepted alternatives",
        value: formatAcceptedVariants(row),
        placeholder: "One alternative per line",
        multiline: true,
        rows: 3,
      });
    }

    const rowValues = await Modal.form({
      title: "Edit row",
      message: "Update the source and translation text.",
      confirmLabel: "Save changes",
      fields,
      validate: (values) => (
        !normalizeWhitespace(values.source) || !normalizeWhitespace(values.target)
          ? "Both sides of the row are required."
          : ""
      ),
    });

    if (!rowValues) {
      return;
    }

    topic = this.ensureMineTopic(topic);

    const updated = Storage.updateLibraryRow(topic.id, rowId, {
      source: rowValues.source,
      target: rowValues.target,
      variants: parseAcceptedVariants(rowValues.variants, rowValues.source),
    });

    if (this.handleStorageFailure("The row changes could not be saved locally.")) {
      return;
    }

    if (!updated) {
      Modal.alert("Both sides of the row are required.");
      return;
    }

    this.renderLibraryTopicList();
    this.renderLibraryEditor();
    this.renderTopicTreeIfReady();

    if (this.selectedTopic?.id === topic.id) {
      this.selectedTopic = updated;
    }
  }

  async deleteLibraryRow(rowId) {
    let topic = this.getEditingTopic();
    if (!topic) {
      return;
    }

    if (this.isHardListTopic(topic)) {
      const removed = Storage.removeHardItemEverywhere(rowId);
      if (!removed) {
        Modal.error("The hard row could not be removed.");
        return;
      }

      const refreshedTopic = HubAdapter.getVirtualTopicById(topic.id);
      if (!refreshedTopic) {
        this.editingTopicId = null;
        this.cleanupUnusedLocalLanguagePair(topic.lang);
        this.renderLibraryTopicList();
        this.renderTopicTreeIfReady();
        this.showLibrary();
        return;
      }

      this.renderLibraryTopicList();
      this.renderLibraryEditor();
      this.renderTopicTreeIfReady();
      return;
    }

    topic = this.ensureMineTopic(topic);

    const updatedTopic = Storage.removeLibraryRow(topic.id, rowId);

    if (this.handleStorageFailure("The row could not be deleted locally.")) {
      return;
    }

    if (!updatedTopic) {
      if (topic.originPath) {
        Storage.hideLibraryOrigin(topic.originPath);
      }

      if (this.selectedTopic?.id === topic.id) {
        this.selectedTopic = null;
        this.setHomeTopicIdleState();
      }

      this.editingTopicId = null;
      this.cleanupUnusedLocalLanguagePair(topic.lang);
      this.renderLibraryTopicList();
      this.renderTopicTreeIfReady();
      this.showLibrary();
      return;
    }

    this.renderLibraryTopicList();
    this.renderLibraryEditor();
    this.renderTopicTreeIfReady();

    if (this.selectedTopic?.id === topic.id) {
      this.selectedTopic = updatedTopic;
    }
  }

  async renameLibraryTopic() {
    let topic = this.getEditingTopic();
    if (!topic) {
      return;
    }

    if (this.isHardListTopic(topic)) {
      Modal.alert("Generated hard lists cannot be renamed.");
      return;
    }

    const nextName = await Modal.prompt("", topic.name, {
      title: "Rename list",
      label: "List name",
      confirmLabel: "Save",
      placeholder: "List name",
      validate: (values) => (
        !normalizeWhitespace(values.value) ? "List name is required." : ""
      ),
    });
    if (nextName === null) {
      return;
    }

    const cleanName = normalizeWhitespace(nextName);
    if (!cleanName) {
      return;
    }

    topic = this.ensureMineTopic(topic);

    if (Storage.topicTitleExists(cleanName, {
      lang: topic.lang,
      category: topic.category,
      topicName: topic.topicName,
      excludeId: topic.id,
    })) {
      Modal.alert("A local list with this name already exists.");
      return;
    }

    Storage.renameLibraryTopic(topic.id, cleanName);
    if (this.handleStorageFailure("The list rename could not be saved locally.")) {
      return;
    }
    this.renderLibraryTopicList();
    this.renderLibraryEditor();
    this.renderTopicTreeIfReady();

    if (this.selectedTopic?.id === topic.id) {
      this.selectedTopic = Storage.getLibraryTopic(topic.id);
    }
  }

  exportLibraryTopic() {
    const topic = this.getEditingTopic();
    if (!topic) {
      return;
    }

    const blob = createDelimitedTextBlob(topic.rows);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = (topic.fileName || `${topic.name}.txt`).replace(/\.(csv|txt)$/i, ".txt");
    link.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(link.href);
    }, 0);
  }

  async manageLibraryTopic(topicMeta) {
    if (topicMeta.source === "hard-list") {
      this.showLibraryEditor(topicMeta.id);
      return;
    }

    if (topicMeta.source === "hub") {
      try {
        const rows = await HubAdapter.loadTopic(topicMeta);
        const localTopic = HubAdapter.ensureLocalTopic(topicMeta, rows, {
          category: topicMeta.category,
          allowedGames: topicMeta.allowedGames,
          source: "hub-cache",
        });
        if (!localTopic) {
          this.handleStorageFailure("The hub list could not be opened for local editing.");
          return;
        }
        this.renderLibraryTopicList();
        this.renderTopicTreeIfReady();
        this.showLibraryEditor(localTopic.id);
      } catch (error) {
        Modal.error(t("Could not open the hub list: {error}", { error: error.message }));
      }
      return;
    }

    if (topicMeta.source === "hub-cache") {
      const cached = Storage.getLibraryTopic(topicMeta.id);
      if (cached) await HubAdapter.refreshCachedTopic(cached);
    }
    this.showLibraryEditor(topicMeta.id);
  }

  async deleteTopicFromLibrary(topicMeta) {
    if (!topicMeta) {
      return;
    }

    if (topicMeta.source === "hard-list") {
      const confirmed = await Modal.confirm(
        t("Remove all items from {name}?", { name: topicMeta.name }),
      );

      if (!confirmed) {
        return;
      }

      const removed = Storage.clearHardItemsForLanguageCategory(
        topicMeta.lang,
        topicMeta.category,
      );
      if (!removed) {
        Modal.error("The hard list could not be cleared.");
        return;
      }

      if (this.editingTopicId === topicMeta.id) {
        this.editingTopicId = null;
      }

      if (this.selectedTopic?.id === topicMeta.id) {
        this.selectedTopic = null;
        this.setHomeTopicIdleState();
      }

      this.cleanupUnusedLocalLanguagePair(topicMeta.lang);
      this.renderLibraryTopicList();
      this.renderTopicTreeIfReady();
      return;
    }

    if (topicMeta.source === "hub") {
      const confirmed = await Modal.confirm(
        "Remove this hub list from the Library? It will remain available in Home.",
      );

      if (!confirmed) {
        return;
      }

      Storage.hideLibraryOrigin(topicMeta.path);
      this.renderLibraryTopicList();
      return;
    }

    const confirmed = await Modal.confirm("Delete this local list from the Library?");
    if (!confirmed) {
      return;
    }

    const removed = Storage.removeLibraryTopic(topicMeta.id);
    if (!removed) {
      Modal.error("The list could not be deleted.");
      return;
    }

    if (topicMeta.originPath) {
      Storage.hideLibraryOrigin(topicMeta.originPath);
    }

    if (this.editingTopicId === topicMeta.id) {
      this.editingTopicId = null;
    }

    if (this.selectedTopic?.id === topicMeta.id) {
      this.selectedTopic = null;
      this.setHomeTopicIdleState();
    }

    this.cleanupUnusedLocalLanguagePair(topicMeta.lang);
    this.renderLibraryTopicList();
    this.renderTopicTreeIfReady();
  }

  async startLibraryTopic(topicMeta, gameId) {
    const topic =
      topicMeta.source === "hub" || topicMeta.source === "hard-list"
        ? topicMeta
        : Storage.getLibraryTopic(topicMeta.id);

    if (!topic) {
      Modal.alert("The selected topic could not be found.");
      this.renderLibraryTopicList();
      return;
    }

    this.selectedLang = topic.lang;
    this.selectedGame = gameId;
    const launchTopic = {
      ...topic,
      localId: topic.source === "hub" ? null : topic.id,
    };
    this.selectedTopic = launchTopic;
    this.dom.languageSelect.value = topic.lang;
    this.dom.gameButtons.forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.game === gameId);
    });
    this.dom.gameChoicePanel.classList.add("has-selected-game");
    this.dom.changeGameButton.hidden = false;
    this.renderTopicTree();

    try {
      const result = await this.launchGame(gameId, launchTopic);
      if (result?.launched === false) {
        return;
      }
    } catch (error) {
      Modal.error(t("Could not start the session: {error}", { error: error.message }));
    }
  }

  async restartTopic() {
    if (!this.selectedGame || !this.selectedTopic) {
      this.showHome();
      return;
    }

    try {
      const result = await this.launchGame(this.selectedGame, this.selectedTopic);
      if (result?.launched === false) {
        return;
      }
    } catch (error) {
      Modal.error(t("Could not restart the session: {error}", { error: error.message }));
      this.showHome();
    }
  }

  showHome() {
    this.destroyActiveGame();
    this.router.navigate("home", { record: false });
    const preferred = Storage.getPreference("studyLanguagePair");
    if (preferred && preferred !== this.selectedLang) {
      this.selectedLang = preferred;
      this.resetHomeGameSelection();
    }
    this.renderQuickPractice();
    this.openTopicRoot = "";

    if (this.selectedLang) {
      this.dom.languageSelect.value = this.selectedLang;
    }

    this.dom.gameButtons.forEach((button) => {
      button.classList.toggle("is-selected", button.dataset.game === this.selectedGame);
    });
    this.dom.gameChoicePanel.classList.toggle("has-selected-game", Boolean(this.selectedGame));
    this.dom.changeGameButton.hidden = !this.selectedGame;

    if (this.selectedLang && this.selectedGame) {
      this.renderTopicTree();
    }

    if (this.selectedTopic) {
      this.setHomeTopicReadyState();
    } else {
      this.setHomeTopicIdleState();
    }
  }

  showStats() {
    this.destroyActiveGame();
    const hardSummary = Storage.getHardListSummary();
    renderStats(this.dom.statsMount, {
      sessions: Storage.getAllSessions(),
      hardSummary,
      storageUsage: Storage.getUsage(),
    });
    this.router.navigate("stats");
  }

  showContact() {
    this.destroyActiveGame();
    this.router.navigate("contact");
  }

  destroyActiveGame() {
    if (!this.activeGame) {
      return;
    }

    this.activeGame.destroy();
    this.activeGame = null;
    this.dom.gameMount.innerHTML = "";
  }

  registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      return;
    }

    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js?v=20261205-2", { updateViaCache: "none" })
        .then((registration) => registration.update().catch(() => {}))
        .catch((error) => {
          console.warn("Service worker registration failed", error);
        });
    });
  }
}

function boot() {
  initializeInterfaceLanguage(() => {
    const app = new HubManager();
    app.init();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
