// Contextual translations keyed by the exact question text. Each pair contains Polish and English.
const avivGlosses = {
  "גברת אביב מלאה באנרגיה וכבר מהבוקר מתחילה לעשות דברים. היא אישה צעירה ו___.": {"מתחילה": ["zaczyna", "starts"], "לעשות": ["robić", "to do"], "ונמרצת": ["i pełna energii", "and energetic"]},
  "השיער שלה יוצר תלתלים קטנים. יש לה שיער ארוך ו___.": {"יוצר": ["tworzy", "forms"], "תלתלים": ["loki", "curls"], "יש": ["ma", "has"], "ומתולתל": ["i kręcone", "and curly"]},
  "גברת אביב לא גרה בקומת הקרקע. כדי להגיע לדירה שלה היא עולה לקומה ה___.": {"גרה": ["mieszka", "lives"], "להגיע": ["dotrzeć", "to get to"], "עולה": ["wchodzi na", "goes up to"], "השלישית": ["trzecim", "third"]},
  "יש לגברת אביב חתול אפור. כשהיא קוראת ״פיסטוק!״, היא קוראת ___.": {"יש": ["ma", "has"], "אפור": ["szary", "gray"], "חתול": ["kot", "cat"], "קוראת": ["woła", "calls"]},
  "גברת אביב מתפרנסת מציור. היא ___ במקצועה.": {"מתפרנסת": ["utrzymuje się", "makes a living"], "מציור": ["z malowania", "from painting"], "ציירת": ["malarka", "painter"]},
  "בסטודיו יש חלונות גדולים, ואור השמש נכנס דרכם. החדר ___.": {"יש": ["są", "there are"], "נכנס": ["wpada", "comes in"], "דרכם": ["przez nie", "through them"], "מואר": ["jasny", "well lit"]},
  "גברת אביב יוצאת לטבע כדי ___ נופים ופרחים על בד.": {"יוצאת": ["wychodzi", "goes out"], "לצייר": ["namalować", "to paint"], "נופים": ["krajobrazy", "landscapes"], "בד": ["płótno", "canvas"]},
  "בתערוכה המבקרים יכולים לראות את הציורים ולקנות אותם. גברת אביב גם ___ שם את העבודות שלה.": {"בתערוכה": ["na wystawie", "at the exhibition"], "יכולים": ["mogą", "can"], "לראות": ["zobaczyć", "to see"], "ולקנות": ["i kupić", "and to buy"], "מוכרת": ["sprzedaje", "sells"]},
  "כדי שייכנס אוויר צח לחדר, גברת אביב ___ את החלון.": {"שייכנס": ["żeby wpadło", "so it can come in"], "צח": ["świeże", "fresh"], "פותחת": ["otwiera", "opens"]},
  "כשהאדמה בעציצים יבשה, גברת אביב ___ את הצמחים במרפסת.": {"בעציצים": ["w doniczkach", "in the pots"], "יבשה": ["sucha", "dry"], "משקה": ["podlewa", "waters"]},
  "גברת אביב מכינה שייק מתותים ובננות. היא מכינה אותו ___ טריים.": {"מכינה": ["przygotowuje", "makes"], "מתותים": ["z truskawek", "from strawberries"], "מפירות": ["z owoców", "from fruit"], "טריים": ["świeżych", "fresh"]},
  "לפני שהיא יוצאת מהבית, גברת אביב ___ בלוח הפגישות כדי לדעת מתי עליה להגיע.": {"יוצאת": ["wychodzi", "leaves"], "מסתכלת": ["zagląda", "looks"], "בלוח": ["do kalendarza", "at the calendar"], "לדעת": ["wiedzieć", "to know"], "עליה": ["powinna", "she should"], "להגיע": ["dotrzeć", "to arrive"]},
  "כדי לקחת איתה את המחברת ואת המכחולים, היא שמה אותם ___ תיק גדול.": {"לקחת": ["zabrać", "to take"], "המחברת": ["zeszyt", "notebook"], "המכחולים": ["pędzle", "paintbrushes"], "שמה": ["wkłada", "puts"]},
  "במקום לנסוע באוטובוס, גברת אביב מעדיפה ___ לעבודה ברגל.": {"לנסוע": ["jechać", "to ride"], "מעדיפה": ["woli", "prefers"], "להגיע": ["dotrzeć", "to get there"], "ברגל": ["pieszo", "on foot"]},
  "בצהריים גברת אביב ___ עם חברה בבית קפה קטן.": {"בצהריים": ["w południe", "at noon"], "נפגשת": ["spotyka się", "meets"], "חברה": ["przyjaciółka", "friend"]},
  "המלצר הביא מרק וסלט. אחרי המנות האלה החברות ביקשו מהתפריט משהו מתוק, אז הן הזמינו ___.": {"המלצר": ["kelner", "waiter"], "הביא": ["przyniósł", "brought"], "ביקשו": ["poprosiły", "asked for"], "מהתפריט": ["z menu", "from the menu"], "הזמינו": ["zamówiły", "ordered"], "קינוח": ["deser", "dessert"]},
  "בארוחה כל אחת מהחברות נותנת לשנייה מתכון ומקבלת ממנה מתכון אחר. הן ___ מתכונים.": {"נותנת": ["daje", "gives"], "מתכון": ["przepis", "recipe"], "ומקבלת": ["i dostaje", "and receives"], "מחליפות": ["wymieniają się", "exchange"]},
  "פעמיים בשבוע גברת אביב לומדת להכין כלי חימר. היא משתתפת בחוג ___.": {"לומדת": ["uczy się", "is learning"], "להכין": ["robić", "to make"], "חימר": ["glina", "clay"], "משתתפת": ["bierze udział", "takes part"], "בחוג": ["w zajęciach", "in a class"]},
  "לפני שריפת הכלים בתנור, גברת אביב מכינה קערות וכדים ___ רך שאפשר לעצב בידיים.": {"שריפת": ["wypalaniem", "firing"], "מכינה": ["robi", "makes"], "קערות": ["miski", "bowls"], "מחימר": ["z gliny", "from clay"], "לעצב": ["formować", "to shape"]},
  "אחרי שהיא עובדת עם חימר, הידיים שלה מלוכלכות והיא צריכה ___ אותן.": {"עובדת": ["pracuje", "works"], "מלוכלכות": ["brudne", "dirty"], "צריכה": ["musi", "needs to"], "לשטוף": ["umyć", "to wash"]},
  "ביום שישי גברת אביב מבקרת בשוק של השכונה. היא מעדיפה לקנות בשוק ה___.": {"מבקרת": ["odwiedza", "visits"], "השכונה": ["okolicy", "neighborhood"], "מעדיפה": ["woli", "prefers"], "לקנות": ["kupować", "to shop"], "המקומי": ["lokalny", "local"]},
  "בשוק גברת אביב בוחרת פרחים וגבינות, משלמת ולוקחת אותם הביתה. היא ___ אותם.": {"בוחרת": ["wybiera", "chooses"], "וגבינות": ["i sery", "and cheeses"], "משלמת": ["płaci", "pays"], "ולוקחת": ["i zabiera", "and takes"], "קונה": ["kupuje", "buys"]},
  "אם המחיר נראה לה גבוה מדי, גברת אביב מנסה להגיע למחיר נמוך יותר. היא ___ עם המוכר.": {"נראה": ["wydaje się", "seems"], "מנסה": ["próbuje", "tries"], "להגיע": ["dojść", "to get to"], "מתמקחת": ["targuje się", "haggles"]},
  "בזמן שהיא מבשלת, גברת אביב אוהבת ___ לפודקאסט באוזניות.": {"מבשלת": ["gotuje", "cooks"], "אוהבת": ["lubi", "likes"], "להאזין": ["słuchać", "to listen"], "באוזניות": ["w słuchawkach", "with headphones"]},
  "היא כבר מדברת קצת איטלקית, ___ היא רוצה ללמוד גם יפנית.": {"מדברת": ["mówi", "speaks"], "רוצה": ["chce", "wants"], "ללמוד": ["nauczyć się", "to learn"]},
  "כשהיא שומעת מילה מעניינת, היא ___ אותה במחברת כדי שתוכל לקרוא אותה אחר כך.": {"שומעת": ["słyszy", "hears"], "מעניינת": ["ciekawe", "interesting"], "רושמת": ["zapisuje", "writes down"], "שתוכל": ["żeby mogła", "so she can"], "לקרוא": ["przeczytać", "to read"]},
  "בסוף השבוע גברת אביב יוצאת לטיול בהרים. בדרך היא הולכת ___ שעולה בין העצים.": {"יוצאת": ["wyrusza", "sets out"], "לטיול": ["na wycieczkę", "on a hike"], "הולכת": ["idzie", "walks"], "בשביל": ["ścieżką", "along a path"], "שעולה": ["która prowadzi w górę", "that goes uphill"]},
  "כשהיא רואה ציפור יפה, היא מוציאה את המצלמה כדי ___ אותה.": {"רואה": ["widzi", "sees"], "מוציאה": ["wyjmuje", "takes out"], "לצלם": ["sfotografować", "to photograph"]},
  "קר בחוץ, אז היא מדליקה ___ ועל האש מבשלת את ארוחת הערב.": {"מדליקה": ["rozpala", "lights"], "מדורה": ["ognisko", "campfire"], "מבשלת": ["gotuje", "cooks"]},
  "לפני השינה היא קוראת רומן ___. בספר יש תעלומה ובלש שמנסה לגלות מי הפושע.": {"קוראת": ["czyta", "reads"], "בלשי": ["kryminalna", "detective"], "יש": ["jest", "there is"], "ובלש": ["i detektyw", "and a detective"], "שמנסה": ["który próbuje", "who tries"], "לגלות": ["odkryć", "to find out"]},
  "כשגברת אביב קוראת סיפור עם תעלומה, היא מנסה ___ מי האשם לפני שהיא מגיעה לסוף.": {"קוראת": ["czyta", "reads"], "תעלומה": ["zagadka", "mystery"], "מנסה": ["próbuje", "tries"], "לנחש": ["zgadnąć", "to guess"], "האשם": ["winowajca", "the culprit"], "מגיעה": ["dociera", "gets to"]},
  "הספר עדיין פתוח על השמיכה, אבל גברת אביב כבר לא קוראת. העיניים שלה נעצמו והיא ___.": {"פתוח": ["otwarta", "open"], "קוראת": ["czyta", "reads"], "נעצמו": ["zamknęły się", "closed"], "נרדמה": ["zasnęła", "fell asleep"]},
};

export function getWordPickGlosses(question, pair) {
  const column = pair === "he-pl" ? 0 : pair === "he-en" ? 1 : null;
  const words = Object.hasOwn(avivGlosses, question) ? avivGlosses[question] : null;
  if (column === null || !words) return null;

  return new Map(Object.entries(words).map(([word, translations]) => [word, translations[column]]));
}
