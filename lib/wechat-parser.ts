// lib/wechat-parser.ts
import * as cheerio from 'cheerio';
import TurndownService from 'turndown';
import { toTraditionalHK } from '@/lib/s2hk';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const FOOTER_MARKERS = [
  '香港南傳禪修學會現任指導師',
  '香港南传禅修学会现任指导师',
  '阿贊耀簡介',
  '阿赞耀简介',
  '長按二維碼關注',
  '长按二维码关注',
  '歡迎掃碼關注',
  '欢迎扫码关注',
];

export interface ParsedWeChatArticle {
  titleZh: string;
  bodyZh: string;
  publishedAt: string | null;
  embeddedAudioHints: string[];
  footerStrippedAt: string | null;
}

export async function fetchAndParseWeChatArticle(
  rawUrl: string
): Promise<ParsedWeChatArticle> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (!/mp\.weixin\.qq\.com$/i.test(url.hostname)) {
    throw new Error('URL must be a WeChat Official Account link (mp.weixin.qq.com).');
  }

  const res = await fetch(url.toString(), {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-HK,zh-TW;q=0.9,zh-CN;q=0.8,en;q=0.7',
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`WeChat returned HTTP ${res.status}.`);
  }

  const html = await res.text();
  if (/环境异常|wappoc_appmsgcaptcha|去验证/.test(html)) {
    throw new Error(
      'WeChat temporarily rate-limited this request (环境异常). Please try again shortly or use the local CLI importer.'
    );
  }

  const $ = cheerio.load(html);

  const rawTitle =
    $('#activity-name').text().trim() ||
    $('meta[property="og:title"]').attr('content')?.trim() ||
    $('title').text().trim() ||
    '';

  if (!rawTitle) {
    throw new Error('Could not locate article title in the fetched WeChat page.');
  }

  // Extract publish timestamp if embedded in script
  let publishedAt: string | null = null;
  const ctMatch = html.match(/(?:var\s+ct|create_time)\s*[:=]\s*["']?(\d{10})["']?/);
  if (ctMatch) {
    const ts = Number(ctMatch[1]) * 1000;
    if (Number.isFinite(ts) && ts > 0) {
      publishedAt = new Date(ts).toISOString();
    }
  }

  const $content = $('#js_content');
  if ($content.length === 0) {
    throw new Error('Could not locate #js_content body in the WeChat page.');
  }

  // Capture embedded audio hints before stripping widgets
  const embeddedAudioHints: string[] = [];
  $content.find('mpvoice, mp-common-mpaudio, .audio_card_title').each((_, el) => {
    const hint =
      $(el).attr('name') ||
      $(el).attr('data-name') ||
      $(el).text().trim() ||
      '';
    if (hint) embeddedAudioHints.push(toTraditionalHK(hint.replace(/\s+/g, ' ').trim()));
  });

  // Strip decorative images, media embeds, scripts, styles
  $content
    .find(
      'img, picture, figure, svg, iframe, video, audio, mpvoice, mp-common-mpaudio, mp-common-profile, script, style'
    )
    .remove();

  // Remove empty banner links
  $content.find('a').each((_, el) => {
    const text = $(el).text().replace(/\u00A0/g, ' ').trim();
    if (!text) $(el).remove();
  });

  // Promote prominent centered/colored subtitle blocks to <h1>
  $content.find('p, section, h1, h2, h3').each((_, el) => {
    const $el = $(el);
    if ($el.children('p, section, div').length > 0) return;
    const text = $el.text().replace(/\u00A0/g, ' ').trim();
    if (!text || text.length > 42) return;

    const style = ($el.attr('style') || '').toLowerCase();
    const isDashWrapped = /^[-–—－·•\s]{1,4}[^-–—－]+[-–—－·•\s]{1,4}$/.test(text);
    const isCenteredBold =
      style.includes('text-align: center') &&
      ($el.find('strong, b').length > 0 || style.includes('font-weight: bold'));

    if (isDashWrapped || isCenteredBold) {
      const cleanedHeading = text
        .replace(/^[-–—－·•\s]+/, '')
        .replace(/[-–—－·•\s]+$/, '')
        .trim();
      if (cleanedHeading) {
        $el.replaceWith(`<h1>${cleanedHeading}</h1>`);
      }
    }
  });

  const turndown = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    strongDelimiter: '**',
  });

  // Keep links as plain text unless they carry a real external URL
  turndown.addRule('stripEmptyOrWechatPromoLinks', {
    filter: 'a',
    replacement(content, node) {
      const text = content.trim();
      if (!text || /^林中道[迹跡]$/.test(text)) return '';
      const href = (node as any).getAttribute?.('href') || '';
      if (!href || href.startsWith('javascript:')) return text;
      return `[${text}](${href})`;
    },
  });

  let md = turndown.turndown($content.html() || '');
  md = toTraditionalHK(md);

  // Strip leading 林中道跡 promo lines
  md = md
    .replace(/\r\n?/g, '\n')
    .replace(/^\s*(?:\*\*|#+)?\s*林中道跡\s*(?:\*\*)?\s*\n+/g, '')
    .replace(/\u00A0/g, ' ');

  // Truncate recurring Ajahn Yiu bio footer
  let footerStrippedAt: string | null = null;
  for (const marker of FOOTER_MARKERS) {
    const tradMarker = toTraditionalHK(marker);
    const idx = md.indexOf(tradMarker);
    if (idx !== -1) {
      // Back up to preceding blank line / divider if present
      const before = md.slice(0, idx).replace(/(?:\n\s*(?:---+|\*\*\*+)\s*)+\s*$/, '');
      md = before.trim();
      footerStrippedAt = tradMarker;
      break;
    }
  }

  // Normalize excessive blank lines and dash-wrapped headings
  md = md
    .replace(/^#\s*[-–—－·•\s]*(.+?)[-–—－·•\s]*$/gm, '# $1')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    titleZh: toTraditionalHK(rawTitle),
    bodyZh: md,
    publishedAt,
    embeddedAudioHints,
    footerStrippedAt,
  };
}