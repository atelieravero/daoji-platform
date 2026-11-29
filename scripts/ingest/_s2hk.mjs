// scripts/ingest/_s2hk.mjs
import fs from 'node:fs';
import path from 'node:path';
import * as OpenCC from 'opencc-js';

const DEFAULT_GLOSSARY_PATH = path.resolve('scripts/ingest/s2hk-glossary.json');

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function convertCurlyQuotesToCornerBrackets(text) {
  if (!text) return text;
  return text
    // 保留英文單字中間的撇號（如 Ajahn’s -> Ajahn's），避免誤轉為『』
    .replace(/([A-Za-z])\u2019([A-Za-z])/g, "$1'$2")
    .replace(/\u201C/g, '「')
    .replace(/\u201D/g, '」')
    .replace(/\u2018/g, '『')
    .replace(/\u2019/g, '』');
}

export function createS2HKConverter(glossaryPath = DEFAULT_GLOSSARY_PATH) {
  const Converter = OpenCC.Converter || OpenCC.default?.Converter;
  if (!Converter) {
    throw new Error('Failed to load OpenCC.Converter from opencc-js.');
  }

  const baseConvert = Converter({ from: 'cn', to: 'hk' });
  const glossary = fs.existsSync(glossaryPath)
    ? JSON.parse(fs.readFileSync(glossaryPath, 'utf8'))
    : {};

  // Single-pass longest-match regex: longer protected phrases (e.g. "松鼠")
  // win over shorter catch-all rules (e.g. "松": "鬆") at the same position.
  const keys = Object.keys(glossary)
    .filter((k) => k.length > 0)
    .sort((a, b) => b.length - a.length);

  const pattern =
    keys.length > 0 ? new RegExp(keys.map(escapeRegex).join('|'), 'g') : null;

  return function toTraditionalHK(text) {
    if (!text) return text;
    let out = baseConvert(text);
    if (pattern) {
      out = out.replace(pattern, (match) => glossary[match] ?? match);
    }
    return convertCurlyQuotesToCornerBrackets(out);
  };
}