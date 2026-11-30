// lib/s2hk.ts
import fs from 'node:fs';
import path from 'node:path';
import * as OpenCC from 'opencc-js';

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function convertCurlyQuotesToCornerBrackets(text: string): string {
  if (!text) return text;
  return text
    .replace(/([A-Za-z])\u2019([A-Za-z])/g, "$1'$2")
    .replace(/\u201C/g, '「')
    .replace(/\u201D/g, '」')
    .replace(/\u2018/g, '『')
    .replace(/\u2019/g, '』');
}

let cachedConverter: ((text: string) => string) | null = null;

export function getS2HKConverter(): (text: string) => string {
  if (cachedConverter) return cachedConverter;

  const Converter =
    (OpenCC as any).Converter || (OpenCC as any).default?.Converter;
  if (!Converter) {
    throw new Error('Failed to load OpenCC.Converter from opencc-js.');
  }

  const baseConvert = Converter({ from: 'cn', to: 'hk' });
  const glossaryPath = path.join(
    process.cwd(),
    'scripts',
    'ingest',
    's2hk-glossary.json'
  );

  let glossary: Record<string, string> = {};
  try {
    if (fs.existsSync(glossaryPath)) {
      glossary = JSON.parse(fs.readFileSync(glossaryPath, 'utf8'));
    }
  } catch (err) {
    console.warn('[lib/s2hk] Failed loading glossary:', err);
  }

  const keys = Object.keys(glossary)
    .filter((k) => k.length > 0)
    .sort((a, b) => b.length - a.length);

  const pattern =
    keys.length > 0 ? new RegExp(keys.map(escapeRegex).join('|'), 'g') : null;

  cachedConverter = (text: string) => {
    if (!text) return text;
    let out = baseConvert(text);
    if (pattern) {
      out = out.replace(pattern, (match) => glossary[match] ?? match);
    }
    return convertCurlyQuotesToCornerBrackets(out);
  };

  return cachedConverter;
}

export function toTraditionalHK(text?: string | null): string {
  if (!text) return '';
  return getS2HKConverter()(text);
}