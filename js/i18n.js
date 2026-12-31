// The page's language: picked from the browser's, changeable at any time.
//
// A message is a string, or { key, values } from msg(). Values may be messages
// themselves, or functions for what has to be formatted anew per language.

import { LANGUAGES, TEXTS } from "./texts.js";

const STORAGE_KEY = "language";
let current = "en";

export const language = () => current;
export const msg = (key, values = {}) => ({ key, values });

export function translate(message) {
  if (typeof message === "function") return translate(message());
  if (Array.isArray(message)) return message.map(translate).join(" ");
  if (message?.key === undefined) return String(message ?? "");
  return TEXTS[current][message.key].replace(/\{(\w+)\}/g, (_, name) => translate(message.values[name]));
}

// An error whose text can be shown in any language.
export class Explained extends Error {
  constructor(key, values) {
    super(translate(msg(key, values)));
    this.explanation = msg(key, values);
  }
}
export const explain = (err) => err.explanation ?? err.message ?? String(err);

// saved: the language chosen by hand earlier, if any; preferred: the browser's
// languages, best first, such as "pt-BR". English when none of them is there.
export function pickLanguage(saved, preferred) {
  if (Object.hasOwn(LANGUAGES, saved ?? "")) return saved;
  const known = preferred.map((code) => code.toLowerCase().split("-")[0]).find((code) => Object.hasOwn(LANGUAGES, code));
  return known ?? "en";
}

// ---- on the page ----------------------------------------------------------

const said = new Map(); // element -> { property: message }

// Shows a message and keeps it in the current language from then on.
export function say(element, message, property = "textContent") {
  if (!said.has(element)) said.set(element, {});
  said.get(element)[property] = message;
  element[property] = translate(message);
}

// The element's property is no longer a message, but what somebody typed.
export function unsay(element, property = "textContent") {
  delete said.get(element)?.[property];
}

const listeners = [];
export const onLanguage = (listener) => listeners.push(listener); // called after every change

function useLanguage(code) {
  current = code;
  document.documentElement.lang = code;
  for (const [element, messages] of said) {
    if (!element.isConnected) said.delete(element);
    else for (const [property, message] of Object.entries(messages)) element[property] = translate(message);
  }
  for (const listener of listeners) listener();
}

// What is remembered in this browser until the next visit. Private windows and
// strict settings may refuse it; then it simply lasts as long as the page.
export function stored(action) {
  try {
    return action(localStorage);
  } catch {
    return null;
  }
}

export function startLanguage(select) {
  // data-i18n="key" is the text of an element, data-i18n-title="key" its title, and so on.
  const properties = { i18n: "textContent", i18nTitle: "title", i18nLabel: "ariaLabel", i18nContent: "content" };
  for (const [name, property] of Object.entries(properties)) {
    const attribute = "data-" + name.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
    for (const element of document.querySelectorAll(`[${attribute}]`)) say(element, msg(element.dataset[name]), property);
  }
  for (const [code, name] of Object.entries(LANGUAGES)) {
    const option = new Option(name, code);
    option.lang = code;
    select.append(option);
  }
  useLanguage(pickLanguage(stored((s) => s.getItem(STORAGE_KEY)), navigator.languages ?? [navigator.language]));
  select.value = current;
  select.onchange = () => {
    useLanguage(select.value);
    stored((s) => s.setItem(STORAGE_KEY, select.value));
  };
}
