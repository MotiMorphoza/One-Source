import { interfaceTranslations } from "./interfaceTranslations.js";

const STORAGE_KEY = "LLH_v4_interfaceLanguage";
const supportedLanguages = new Set(["en", "he", "pl"]);
let language = "en";

export function t(message, replacements = {}) {
  const translations = Object.hasOwn(interfaceTranslations, message)
    ? interfaceTranslations[message]
    : null;
  const text = (language === "he" ? translations?.[0] : language === "pl" ? translations?.[1] : null) ?? message;
  return text.replace(/\{(\w+)\}/g, (token, key) =>
    Object.hasOwn(replacements, key) ? String(replacements[key]) : token,
  );
}

export function initializeInterfaceLanguage(startApp) {
  const dialog = document.getElementById("interfaceLanguageDialog");
  const openButton = document.getElementById("interfaceLanguageButton");
  const cancelForm = document.getElementById("interfaceLanguageCancel");
  let chosenLanguage;
  try {
    chosenLanguage = localStorage.getItem(STORAGE_KEY);
  } catch {
    // The app can still use the chosen language when browser storage is unavailable.
  }

  let started = false;
  function start(code) {
    language = code;
    document.documentElement.lang = code;
    document.documentElement.dir = code === "he" ? "rtl" : "ltr";

    document.querySelectorAll("[data-ui-text]").forEach((element) => {
      element.textContent = t(element.textContent.trim());
    });
    document.querySelectorAll("[data-ui-placeholder]").forEach((element) => {
      element.placeholder = t(element.placeholder);
    });

    started = true;
    cancelForm.hidden = false;
    startApp();
  }

  openButton.addEventListener("click", () => dialog.showModal());
  dialog.addEventListener("cancel", (event) => {
    if (!started) event.preventDefault();
  });
  dialog.querySelectorAll("[data-interface-language]").forEach((button) => {
    button.addEventListener("click", () => {
      const code = button.dataset.interfaceLanguage;
      let saved = false;
      try {
        localStorage.setItem(STORAGE_KEY, code);
        saved = true;
      } catch {
        // A session-only preference can be passed to the reloaded app.
      }
      dialog.close();

      if (!started) {
        start(code);
      } else if (code !== language) {
        if (!saved) {
          window.history.replaceState({ ...window.history.state, interfaceLanguage: code }, "");
        }
        window.location.reload();
      }
    });
  });

  const temporaryLanguage = window.history.state?.interfaceLanguage;
  if (supportedLanguages.has(temporaryLanguage)) {
    chosenLanguage = temporaryLanguage;
    const { interfaceLanguage, ...historyState } = window.history.state;
    window.history.replaceState(historyState, "");
  }

  if (supportedLanguages.has(chosenLanguage)) {
    start(chosenLanguage);
  } else {
    dialog.showModal();
  }
}
