import csv
import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
HUB_DIR = ROOT_DIR / "hub"
INDEX_FILE = ROOT_DIR / "hubIndex.js"


def normalize(value: str) -> str:
    return " ".join(str(value or "").strip().split())


def is_header(row: list[str]) -> bool:
    if len(row) < 2:
        return False
    return (
        normalize(row[0]).lower() in {"source", "learning", "learning language"}
        and normalize(row[1]).lower() in {"target", "translation", "user language"}
    )


def load_index() -> dict:
    text = INDEX_FILE.read_text(encoding="utf-8")
    prefix = "window.HUB_INDEX = "
    if not text.startswith(prefix) or not text.rstrip().endswith(";"):
        raise ValueError("hubIndex.js does not contain a valid HUB_INDEX assignment")
    return json.loads(text[len(prefix) :].rstrip()[:-1])


def validate_csv(path: Path) -> tuple[int, int, list[str]]:
    rows = 0
    variant_rows = 0
    errors = []

    with path.open(encoding="utf-8-sig", newline="") as stream:
        for line_number, row in enumerate(csv.reader(stream), start=1):
            if not row or not any(cell.strip() for cell in row):
                continue
            if line_number == 1 and is_header(row):
                continue
            if len(row) not in (2, 3):
                errors.append(f"{path}: line {line_number}: expected 2 or 3 columns")
                continue

            source = normalize(row[0])
            target = normalize(row[1])
            if not source or not target:
                errors.append(f"{path}: line {line_number}: source and target are required")
                continue

            variants = [normalize(value) for value in row[2].split(";")] if len(row) == 3 else []
            variants = [value for value in variants if value]
            if len(variants) != len(set(variants)):
                errors.append(f"{path}: line {line_number}: duplicate accepted variant")
            if source in variants:
                errors.append(f"{path}: line {line_number}: source repeated as a variant")

            if path.parent.name.lower().replace("_", " ") == "word pick":
                if len(variants) < 2:
                    errors.append(
                        f"{path}: line {line_number}: Word Pick needs at least two choices"
                    )
                correct_answers = [normalize(value) for value in target.split(";")]
                if any(answer not in variants for answer in correct_answers):
                    errors.append(
                        f"{path}: line {line_number}: a correct answer is missing from choices"
                    )

            rows += 1
            if variants:
                variant_rows += 1

    return rows, variant_rows, errors


def main() -> int:
    errors = []
    indexed_paths = set()
    indexed_count = 0
    row_count = 0
    variant_row_count = 0

    if not HUB_DIR.exists():
        errors.append(f"Missing HUB directory: {HUB_DIR}")

    try:
        index = load_index()
    except (OSError, ValueError, json.JSONDecodeError) as error:
        errors.append(str(error))
        index = {"entries": []}

    for entry in index.get("entries", []):
        for language_id, file_names in entry.get("files", {}).items():
            for file_name in file_names:
                folder_name = (
                    entry.get("fileFolders", {}).get(language_id, {}).get(file_name)
                    or entry.get("folders", {}).get(language_id)
                    or entry.get("folder")
                )
                relative_path = Path("hub") / language_id / folder_name / file_name
                indexed_paths.add(relative_path.as_posix())
                indexed_count += 1
                path = ROOT_DIR / relative_path
                if not path.exists():
                    errors.append(f"Indexed file does not exist: {relative_path}")

    physical_paths = {path.relative_to(ROOT_DIR).as_posix() for path in HUB_DIR.rglob("*.csv")}
    for path in sorted(physical_paths - indexed_paths):
        errors.append(f"CSV is not present in hubIndex.js: {path}")

    for relative_path in sorted(physical_paths):
        rows, variants, csv_errors = validate_csv(ROOT_DIR / relative_path)
        row_count += rows
        variant_row_count += variants
        errors.extend(csv_errors)

    print(
        f"Validated {len(physical_paths)} CSV files, {row_count} rows, "
        f"{variant_row_count} rows with accepted variants, {indexed_count} indexed files."
    )

    if errors:
        for error in errors:
            print(f"ERROR: {error}")
        return 1

    print("HUB validation passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
