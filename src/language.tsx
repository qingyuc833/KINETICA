import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { english } from './english';

type Language = 'en' | 'zh-CN';
const key = 'kinetica.language';
const Locale = createContext<{ language: Language; toggle: () => void }>({
  language: 'en',
  toggle: () => {},
});
function initial(): Language {
  try {
    if (localStorage.getItem(key) === 'zh-CN') return 'zh-CN';
  } catch {}
  return 'en';
}
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(initial);
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const toggle = () => {
    const next = language === 'en' ? 'zh-CN' : 'en';
    setLanguage(next);
    try {
      localStorage.setItem(key, next);
    } catch {}
  };
  return <Locale.Provider value={{ language, toggle }}>{children}</Locale.Provider>;
}
export const useLanguage = () => useContext(Locale);
const identity = (text: string) => text;
const translate = (text: string) => (Object.hasOwn(english, text) ? english[text] : text);
export const useText = () => (useLanguage().language === 'en' ? translate : identity);
const builtInNames = new Set([
  '夜航星环',
  '弦月谐振仪',
  '风铃花',
  '晚潮回声',
  '鸢尾星盘',
  '鹤影',
  '行星协奏',
  '对潮',
  '未命名作品',
  '潮汐织机 · 转入',
]);
export function useProjectName() {
  const tr = useText();
  return (name: string) => (builtInNames.has(name) ? tr(name) : name);
}

// Validation and worker messages may include a part ID, a timestamp or a range.
// Translate these at the display boundary, never in the simulation or in stored scenes.
function describe(message: string) {
  if (Object.hasOwn(english, message)) return translate(message);
  if (!/[\u3400-\u9fff]/.test(message)) return message;
  const sep = message.indexOf('　');
  if (sep >= 0) return message.slice(0, sep) + ' · ' + translate(message.slice(sep + 1));
  const range = message.match(/^(.*)应在 (.+) 至 (.+) 之间(.*)$/);
  if (range)
    return (
      (range[1] === '数值' ? 'Value' : translate(range[1])) +
      ' must be ' +
      (range[4].includes('整数') ? 'an integer ' : '') +
      'between ' +
      range[2] +
      ' and ' +
      range[3] +
      '.'
    );
  for (const suffix of Object.keys(english)) {
    if (suffix.startsWith(' ') && message.endsWith(suffix))
      return message.slice(0, -suffix.length) + english[suffix];
  }
  if (message.startsWith('缺少参数 ')) return 'Missing parameter ' + message.slice(5, -1) + '.';
  if (message.startsWith('未知机构参数 ')) return 'Unknown parameter ' + message.slice(7, -1) + '.';
  const param = message.match(/^(.+) 须为 (.+) 到 (.+) 之间的(.+)。$/);
  if (param)
    return (
      param[1] +
      ' must be ' +
      (param[4] === '整数' ? 'an integer ' : '') +
      'between ' +
      param[2] +
      ' and ' +
      param[3] +
      '.'
    );
  return 'Check the project format and parameter ranges.';
}
export const useMessage = () => (useLanguage().language === 'en' ? describe : identity);
