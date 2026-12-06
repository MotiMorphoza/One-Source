export function normalizeWhitespace(text) {
  return String(text || "").trim().replace(/\s+/g, " ");
}

export const MIN_WORD_MATCH_PAIRS = 7;

function fitsMatchCard(text) {
  const clean = normalizeWhitespace(text);
  return clean.length > 0
    && clean.split(" ").length <= 4
    && [...clean.replace(/\p{M}/gu, "")].length <= 40;
}

export function isWordMatchPair({ source, target }) {
  return fitsMatchCard(source) && fitsMatchCard(target);
}

export function isRTL(text) {
  return /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/.test(text || "");
}

export function setDirection(element, text) {
  if (!element) {
    return;
  }

  element.dir = isRTL(text) ? "rtl" : "ltr";
}

export function tokenizeSentence(text) {
  return normalizeWhitespace(text).split(" ").filter(Boolean);
}

export function escapeHtml(text) {
  return String(text).replace(/[&<>'"]/g, (character) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "'": "&#39;",
      '"': "&quot;",
    };

    return map[character];
  });
}

export function isMissingWordQuestion({ source, target, variants }) {
  const answers = new Set(String(target || "").split(";").map(normalizeWhitespace).filter(Boolean));
  return /_{2,}/.test(source)
    && answers.size > 0
    && (variants || []).some((choice) => normalizeWhitespace(choice) && !answers.has(normalizeWhitespace(choice)));
}
