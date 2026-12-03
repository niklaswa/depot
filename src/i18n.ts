import type { ReactNode } from 'react';
import { Fragment, createElement } from 'react';
import { dataName, langOf, type Lang } from '../shared/i18n.ts';
import en from './i18n/en.ts';

const KEY = 'depot.lang';
const stored = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();

/** The language of this page load. Switching reloads the page, so labels may be read at module level. */
export const lang: Lang = stored === 'de' || stored === 'en' ? stored : langOf(navigator.language);
export const locale = lang === 'de' ? 'de-DE' : 'en-GB';
document.documentElement.lang = lang;

export function setLang(next: Lang) {
  try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
  location.reload();
}

const fill = (s: string, vars?: Record<string, string | number>) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);

/** Text in the current language. The German text is the key, `{name}` marks a value. */
export function t(de: string, vars?: Record<string, string | number>): string {
  return fill(lang === 'de' ? de : en[de] ?? de, vars);
}

/** Like `t`, for sentences that carry markup: values may be elements. */
export function tn(de: string, vars: Record<string, ReactNode>): ReactNode {
  const parts = (lang === 'de' ? de : en[de] ?? de).split(/\{(\w+)\}/g);
  return createElement(Fragment, null, ...parts.map((p, i) => (i % 2 ? (p in vars ? vars[p] : `{${p}}`) : p)));
}

/** A country, region, sector or currency name that arrived as data. */
export const td = (name: string): string => dataName(name, lang);
