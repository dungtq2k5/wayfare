// Hermes has no complete Intl.PluralRules, and ICU plurals (`{count, plural, …}`) need it: without
// it every plural renders as its raw message. The polyfills install only where they are missing.
// Intl.Locale first: Hermes lacks it too, and PluralRules' best-fit matching calls
// `new Intl.Locale(tag).maximize()` for any tag without its own data (zh-Hans, zh-Hant, es-MX), so
// without it those plurals throw and the message shows raw.
import '@formatjs/intl-locale/polyfill.js';
import '@formatjs/intl-pluralrules/polyfill.js';
// Every served language: a long-tail switch shows that language's machine-translated bundle.
import '@formatjs/intl-pluralrules/locale-data/en.js';
import '@formatjs/intl-pluralrules/locale-data/vi.js';
import '@formatjs/intl-pluralrules/locale-data/zh.js';
import '@formatjs/intl-pluralrules/locale-data/ja.js';
import '@formatjs/intl-pluralrules/locale-data/ko.js';
import '@formatjs/intl-pluralrules/locale-data/fr.js';
import '@formatjs/intl-pluralrules/locale-data/de.js';
import '@formatjs/intl-pluralrules/locale-data/es.js';
import '@formatjs/intl-pluralrules/locale-data/ru.js';
import '@formatjs/intl-pluralrules/locale-data/th.js';
import '@formatjs/intl-pluralrules/locale-data/id.js';
import '@formatjs/intl-pluralrules/locale-data/ms.js';
import '@formatjs/intl-pluralrules/locale-data/hi.js';
