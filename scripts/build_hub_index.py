import csv
import json
import unicodedata
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
HUB_DIR = ROOT_DIR / "hub"
INDEX_FILE = ROOT_DIR / "hubIndex.js"

VERSION = 4
ROOT_TITLE = "Choose a topic"

LANGUAGE_TITLES = {
    "ar-he": "Arabic -> Hebrew",
    "de-pt": "German -> Portuguese",
    "en-pl": "English -> Polish",
    "es-he": "Spanish -> Hebrew",
    "he-en": "Hebrew -> English",
    "he-pl": "Hebrew -> Polish",
}

POLISH_LANGUAGE_IDS = {"he-pl"}

POLISH_TOPIC_TITLES = {
    "grammer": "Gramatyka",
    "sentences": "Zdania",
    "daily use": "Na co dzień",
    "lessons": "Lessons",
}

TOPIC_TITLES = {
    "grammer": "Grammar",
    "sentences": "Sentences",
    "daily use": "Daily Use",
    "lessons": "Lessons",
    "word pick": "Word Pick",
}

FILE_TITLES = {
    "أَدَوَات السُّؤَال": "Question Words",
    "Fragewörter": "Question Words",
    "Czasownik bierny": "Passive Verbs",
    "Czasowniki i czynności": "Verbs and Actions",
    "Czasowniki zwrotne": "Reflexive Verbs",
    "Dodatkowe czasowniki": "Additional Verbs",
    "Mniej więcej A": "More or Less A",
    "Mniej więcej B": "More or Less B",
    "Nazwy czynności": "Action Nouns",
    "Teraz": "Now",
    "Zrobię": "I Will",
    "Zrobiłem": "I Did",
    "Biuro": "Office",
    "Podstawy": "Basics",
    "W drodze": "On the Road",
    "أَفْعَال إِضَافِيَّة": "Additional Verbs",
    "أَفْعَال اِنْعِكَاسِيَّة": "Reflexive Verbs",
    "أَفْعَال وَمَصَادِر": "Verbs and Nouns",
    "أَكْتَر أَو أَقَلّ A": "More or Less A",
    "أَكْتَر أَو أَقَلّ B": "More or Less B",
    "اَلْمَبْنِيّ لِلْمَجْهُول": "Passive Voice",
    "دِلْوَقْتي": "Now",
    "عَمِلت": "I Did",
    "مَصَادِر": "Nouns",
    "هَعمَل": "I Will",
    "أَساسِيّات": "Basics",
    "المَكتَب": "Office",
    "في الطَّريق": "On the Road",
    "أَسافِر وِلّا لأ": "To Leave or Not",
    "بَسيطة": "Simple",
    "رِحلِة عَمِيقة": "Deep Journey",
    "Głęboka podróż": "Deep Journey",
    "Proste": "Simple",
    "Wyjechać czy nie": "To Leave or Not",
}

PREFERRED_TOPIC_ORDER = [
    "vocabulary",
    "grammer",
    "misc",
    "daily",
    "kitchen",
    "sentences",
    "word pick",
]

TOPIC_ALIASES = {
    "daily use": "daily use",
    "daily": "daily use",
    "na co dzień": "daily use",
    "يومي": "daily use",
    "يَومِيّ": "daily use",
    "grammer": "grammer",
    "grammar": "grammer",
    "gramatyka": "grammer",
    "قواعد": "grammer",
    "قَواعِد": "grammer",
    "sentences": "sentences",
    "zdania": "sentences",
    "جمل": "sentences",
    "جُمَل": "sentences",
    "word pick": "word pick",
    "wordpick": "word pick",
}


def is_csv(path: Path) -> bool:
    return path.is_file() and path.suffix.lower() == ".csv"

def count_word_match_pairs(path: Path) -> int:
    # Apply the same card limits as isWordMatchPair in utils/text.js.
    def fits_card(text):
        words = text.split()
        return 0 < len(words) <= 4 and sum(
            not unicodedata.category(char).startswith("M") for char in " ".join(words)
        ) <= 40

    headers = {
        ("learning", "translation"),
        ("learning language", "translation"),
        ("learning language", "user language"),
        ("source", "target"),
    }
    with path.open(encoding="utf-8-sig", newline="") as data:
        return sum(
            len(row) >= 2
            and (index != 0 or tuple(" ".join(cell.lower().split()) for cell in row[:2]) not in headers)
            and all(fits_card(cell) for cell in row[:2])
            for index, row in enumerate(csv.reader(data))
        )


def normalize_topic_name(topic_name: str) -> str:
    cleaned = topic_name.strip().replace("_", " ").lower()
    normalized = " ".join(cleaned.split())
    return TOPIC_ALIASES.get(normalized, normalized)


def sort_topics(topic_names):
    preferred_index = {name: index for index, name in enumerate(PREFERRED_TOPIC_ORDER)}
    return sorted(
        topic_names,
        key=lambda name: (preferred_index.get(name, len(PREFERRED_TOPIC_ORDER)), name),
    )


def write_index(index):
    content = "window.HUB_INDEX = " + json.dumps(
        index,
        ensure_ascii=False,
        indent=2,
    ) + ";"
    INDEX_FILE.write_text(content, encoding="utf-8")


def build_index():
    index = {
        "version": VERSION,
        "rootTitle": ROOT_TITLE,
        "languages": [],
        "topics": [],
        "entries": [],
    }

    if not HUB_DIR.exists():
        write_index(index)
        return index

    # Keep English–Polish available for personal lists even without bundled content.
    languages_seen = {"en-pl"}
    topics_seen = set()
    entry_map = {}

    for lang_dir in sorted(HUB_DIR.iterdir(), key=lambda item: item.name):
        if not lang_dir.is_dir():
            continue

        lang_id = lang_dir.name
        language_has_files = False

        for topic_dir in sorted(lang_dir.iterdir(), key=lambda item: item.name):
            if not topic_dir.is_dir():
                continue

            csv_files = [
                file_path
                for file_path in sorted(topic_dir.iterdir(), key=lambda item: item.name.lower())
                if is_csv(file_path)
            ]
            if not csv_files:
                continue

            topic_id = normalize_topic_name(topic_dir.name)
            if not topic_id:
                continue

            language_has_files = True
            languages_seen.add(lang_id)
            topics_seen.add(topic_id)

            if topic_id not in entry_map:
                entry_map[topic_id] = {
                    "topic": topic_id,
                    "folder": topic_dir.name,
                    "folders": {},
                    "files": {},
                    "fileFolders": {},
                    "topicTitles": {},
                    "fileTitles": {},
                    "wordMatchCounts": {},
                }

            entry = entry_map[topic_id]
            entry["folders"][lang_id] = topic_dir.name
            entry["files"].setdefault(lang_id, [])
            entry["fileFolders"].setdefault(lang_id, {})
            entry["topicTitles"][lang_id] = (
                POLISH_TOPIC_TITLES.get(topic_id, topic_dir.name)
                if lang_id in POLISH_LANGUAGE_IDS
                else TOPIC_TITLES.get(topic_id, topic_id.title())
            )
            entry["fileTitles"].setdefault(lang_id, {})
            entry["wordMatchCounts"].setdefault(lang_id, {})

            for file_path in csv_files:
                entry["files"][lang_id].append(file_path.name)
                entry["fileFolders"][lang_id][file_path.name] = topic_dir.name
                entry["wordMatchCounts"][lang_id][file_path.name] = count_word_match_pairs(file_path)
                stem = file_path.stem
                title = stem
                if lang_id not in POLISH_LANGUAGE_IDS:
                    base, separator, part = stem.rpartition(" (")
                    if separator and part.endswith(")") and part[:-1].isdigit():
                        title = f"{FILE_TITLES.get(base, base)} ({part}"
                    else:
                        title = FILE_TITLES.get(stem, stem)
                entry["fileTitles"][lang_id][file_path.name] = title

        if not language_has_files:
            continue

    for language_id in sorted(languages_seen):
        index["languages"].append(
            {
                "id": language_id,
                "title": LANGUAGE_TITLES.get(language_id, language_id),
            }
        )

    for topic_id in sort_topics(topics_seen):
        index["topics"].append(
            {
                "id": topic_id,
                "title": topic_id,
            }
        )
        index["entries"].append(entry_map[topic_id])

    write_index(index)
    return index


if __name__ == "__main__":
    result = build_index()
    print(
        f"Rebuilt hubIndex.js with {len(result['languages'])} languages, "
        f"{len(result['topics'])} topics, and {len(result['entries'])} entries."
    )
