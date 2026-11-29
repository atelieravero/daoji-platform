// scripts/ingest/import-wechat.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import TurndownService from 'turndown';
import {
  getAdminSupabase,
  getPublicR2,
  uploadBufferToPublicR2,
  upsertByColumn,
  upsertCollectionItem,
  attachTagsBySlug,
} from './_shared.mjs';
import { createS2HKConverter } from './_s2hk.mjs';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * Opening boilerplate lines to strip (checked within the first few lines after s2hk).
 */
const HEADER_STRIP_PATTERNS = [
  /惟法無派[，,\s]*利己利人.*?林中道跡的方向/,
  /點擊[瞭了]解[：:].*?林中道跡/,
  /^\[[^\]]*\]\(https?:\/\/mp\.weixin\.qq\.com\/[^)]+\)$/,
];

/**
 * Lines matching any of these patterns (after s2hk conversion) truncate
 * the article from that line through the end of the document.
 */
const FOOTER_CUTOFF_PATTERNS = [
  /^(?:#{1,6}\s*|\*\*)?[-–—－\s]*香港南傳禪修學會現任指導師/,
  /^(?:#{1,6}\s*|\*\*)?[-–—－\s]*(?:阿贊耀(?:尊者|法師|禪師)?簡介|導師簡介|法師簡介|禪師簡介|講者簡介|作者簡介|關於阿贊耀)/i,
  /^(?:#{1,6}\s*|\*\*)?[-–—－\s]*阿贊耀\s*[（(]?\s*Ajahn\s*Yiu\s*[）)]?(?:\s*簡介)?(?:\*\*)?$/i,
  /^(?:\*\*)?阿贊耀(?:尊者|法師)?(?:\s*[（(]Ajahn\s*Yiu[）)])?[，,、\s]*(?:出生|生於|自幼|原籍|香港|泰國|早年|曾於|出家|現任)/i,
];

function parseArgs(argv) {
  const args = {
    mode: null,
    albumUrl: null,
    manifest: null,
    tag: 'dhamma-discourse',
    limit: null,
    delayMs: 3000,
    refreshAlbum: false,
    refetch: false,
    forceUpload: false,
    withCovers: false,
    cookie: process.env.WECHAT_COOKIE?.trim() || null,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--prepare') args.mode = 'prepare';
    else if (token === '--reparse') args.mode = 'reparse';
    else if (token === '--commit') args.mode = 'commit';
    else if (token === '--refresh-album') args.refreshAlbum = true;
    else if (token === '--refetch') args.refetch = true;
    else if (token === '--force-upload') args.forceUpload = true;
    else if (token === '--with-covers') args.withCovers = true;
    else if (token === '--album' && argv[i + 1]) args.albumUrl = argv[++i];
    else if (token === '--manifest' && argv[i + 1]) args.manifest = path.resolve(argv[++i]);
    else if (token === '--tag' && argv[i + 1]) args.tag = argv[++i];
    else if (token === '--limit' && argv[i + 1]) args.limit = Number(argv[++i]) || null;
    else if (token === '--delay' && argv[i + 1]) args.delayMs = Number(argv[++i]) || 3000;
    else if (token === '--cookie' && argv[i + 1]) args.cookie = argv[++i];
  }
  return args;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseAlbumParams(rawUrl) {
  const url = new URL(rawUrl);
  const biz = url.searchParams.get('__biz');
  const albumId = url.searchParams.get('album_id');
  if (!biz || !albumId) {
    throw new Error('Album URL must contain both __biz and album_id query parameters.');
  }
  return { biz, albumId };
}

async function fetchText(url, { referer = 'https://mp.weixin.qq.com/', cookie = null } = {}) {
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-HK,zh-TW;q=0.9,zh-CN;q=0.8,en;q=0.7',
    'Cache-Control': 'no-cache',
    'Upgrade-Insecure-Requests': '1',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'same-origin',
    Referer: referer,
  };
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.text();
}

async function fetchAlbumMetadataAndList({ biz, albumId, cookie }) {
  let albumTitleRaw = `WeChat Album ${albumId}`;
  try {
    const html = await fetchText(
      `https://mp.weixin.qq.com/mp/appmsgalbum?__biz=${encodeURIComponent(biz)}&action=getalbum&album_id=${encodeURIComponent(albumId)}`,
      { cookie }
    );
    const $ = cheerio.load(html);
    const extracted =
      $('.album__label-title').first().text().trim() ||
      $('meta[property="og:title"]').attr('content')?.trim() ||
      $('title').text().trim();
    if (extracted) {
      albumTitleRaw = extracted.replace(/^#/, '').trim();
    }
  } catch (err) {
    console.warn(`  [WARN] Could not read album HTML title (${err.message}), using fallback.`);
  }

  const articles = [];
  const seenKeys = new Set();
  let beginMsgId = null;
  let beginItemIdx = null;
  let pageNum = 0;

  while (true) {
    pageNum++;
    const params = new URLSearchParams({
      __biz: biz,
      action: 'getalbum',
      album_id: albumId,
      count: '20',
      is_reverse: '1',
      f: 'json',
    });
    if (beginMsgId && beginItemIdx) {
      params.set('begin_msgid', String(beginMsgId));
      params.set('begin_itemidx', String(beginItemIdx));
    }

    const jsonUrl = `https://mp.weixin.qq.com/mp/appmsgalbum?${params.toString()}`;
    const raw = await fetchText(jsonUrl, { cookie });
    const parsed = JSON.parse(raw);

    const resp = parsed?.getalbum_resp;
    if (!resp) {
      throw new Error(`Unexpected album JSON response on page ${pageNum}: ${raw.slice(0, 300)}`);
    }

    const batch = Array.isArray(resp.article_list)
      ? resp.article_list
      : resp.article_list
      ? [resp.article_list]
      : [];

    if (batch.length === 0) break;

    for (const item of batch) {
      const key = `${item.msgid}_${item.itemidx}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      articles.push({
        msgid: String(item.msgid),
        itemidx: String(item.itemidx),
        title_raw: String(item.title || '').trim(),
        url: String(item.url || '').replace(/&amp;/g, '&'),
        create_time: Number(item.create_time) || null,
        cover_album: item.cover_img_1_1 || null,
      });
    }

    const continueFlag = String(resp.continue_flag ?? '0');
    const last = batch[batch.length - 1];
    if (continueFlag !== '1' || !last?.msgid) break;

    beginMsgId = last.msgid;
    beginItemIdx = last.itemidx || '1';
    await sleep(1000);
  }

  return { albumTitleRaw, articles };
}

function stripSubtitleDashes(text) {
  return String(text || '')
    .replace(/^(?:\\?[-–—－]|\s)+/, '')
    .replace(/(?:\\?[-–—－]|\s)+$/, '')
    .trim();
}

function isDashWrappedSubtitle(text) {
  return /^(?:\\?[-–—－]){1,4}\s*[^\-–—－\s\\].*?[^\-–—－\s]\s*(?:\\?[-–—－]){1,4}$/.test(text);
}

function buildTurndown() {
  const td = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    emDelimiter: '*',
    strongDelimiter: '**',
    codeBlockStyle: 'fenced',
  });

  td.remove([
    'script',
    'style',
    'noscript',
    'iframe',
    'svg',
    'img',
    'picture',
    'figure',
    'audio',
    'video',
    'mpvoice',
    'qqmusic',
    'mp-common-mpaudio',
  ]);

  td.addRule('wechatSection', {
    filter: 'section',
    replacement: (content) => {
      const trimmed = content.trim();
      return trimmed ? `\n\n${trimmed}\n\n` : '';
    },
  });

  return td;
}

function stripLeadingBoilerplate(markdown) {
  const lines = markdown.split('\n');
  let nonEmptyChecked = 0;

  for (let i = 0; i < lines.length && nonEmptyChecked < 5; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    nonEmptyChecked++;

    if (HEADER_STRIP_PATTERNS.some((re) => re.test(trimmed))) {
      lines[i] = '';
    }
  }

  return lines
    .join('\n')
    .replace(/^\s*(?:[-*_][ \t]*){3,}\s*\n+/, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripAjahnYiuFooter(markdown) {
  const lines = markdown.split('\n');
  let nonEmptySeen = 0;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    nonEmptySeen++;
    if (nonEmptySeen <= 2) continue;

    if (FOOTER_CUTOFF_PATTERNS.some((re) => re.test(trimmed))) {
      const kept = lines
        .slice(0, i)
        .join('\n')
        .replace(/(?:\n|^)[ \t]*(?:[-*_][ \t]*){3,}\s*$/, '')
        .trim();
      return {
        markdown: kept,
        footerStrippedAt: trimmed.slice(0, 60),
      };
    }
  }

  return { markdown: markdown.trim(), footerStrippedAt: null };
}

class WeChatBlockedError extends Error {
  constructor(msg) {
    super(msg);
    this.name = 'WeChatBlockedError';
  }
}

function parseArticleHtmlToMarkdown(html, turndown, toTrad) {
  if (html.includes('环境异常') || html.includes('環境異常') || html.includes('secitptpage')) {
    throw new WeChatBlockedError('WeChat anti-bot challenge triggered (环境异常).');
  }

  const $ = cheerio.load(html);

  const msgCdnMatch = html.match(/var\s+msg_cdn_url\s*=\s*["']([^"']+)["']/);
  const ogImage = $('meta[property="og:image"]').attr('content')?.trim() || null;
  const coverUrl = (msgCdnMatch?.[1] || ogImage || null)?.replace(/&amp;/g, '&') || null;

  const contentRoot = $('#js_content');
  if (!contentRoot.length) {
    throw new Error('Could not find #js_content in article HTML.');
  }

  // 1. Capture embedded audio titles as manifest hints, then remove all audio widgets
  const audioHints = [];
  contentRoot
    .find('mpvoice, mp-common-mpaudio, [data-pluginname="mpvoice"], .js_audio_frame, .audio_card')
    .each((_, el) => {
      const $el = $(el);
      const name = ($el.attr('name') || $el.find('.audio_card_title').text() || '').trim();
      if (name) audioHints.push(toTrad(name));
      $el.remove();
    });

  // 2. Strip all images, media embeds, hidden nodes, and empty banner <a> links
  contentRoot
    .find('script, style, svg, iframe, img, picture, figure, audio, video, qqmusic')
    .remove();
  contentRoot.find('[style*="display: none"], [style*="display:none"]').remove();
  contentRoot.find('a').each((_, el) => {
    const cleanText = $(el).text().replace(/[\u200B-\u200D\uFEFF\u00A0\s]/g, '');
    if (!cleanText) $(el).remove();
  });

  // 3. Preserve WeChat inline-CSS bold as <strong>
  contentRoot.find('span').each((_, el) => {
    const $el = $(el);
    const style = ($el.attr('style') || '').toLowerCase();
    if (/font-weight\s*:\s*(bold|[6-9]00)/.test(style)) {
      $el.replaceWith(`<strong>${$el.html() || ''}</strong>`);
    }
  });

  // 4. Promote single-block subtitles into <h1>
  contentRoot.find('p, section').each((_, el) => {
    const $el = $(el);
    if ($el.find('p, section, div, ul, ol, blockquote, table').length > 0) return;

    const text = $el.text().replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return;

    if (isDashWrappedSubtitle(text) && text.length <= 60) {
      const clean = stripSubtitleDashes(text);
      if (clean) $el.replaceWith(`<h1>${clean}</h1>`);
      return;
    }

    const style = ($el.attr('style') || '').toLowerCase();
    const fontSizeMatch = style.match(/font-size\s*:\s*(\d+(?:\.\d+)?)px/);
    const fontSize = fontSizeMatch ? Number(fontSizeMatch[1]) : 0;
    const isCentered = /text-align\s*:\s*center/.test(style);
    const endsWithPunct = /[。！？!?.，,；;：:]$/.test(text);

    const clone = $el.clone();
    clone.find('strong, b').remove();
    const isAllBold =
      ($el.find('strong, b').length > 0 &&
        clone.text().replace(/[\u200B-\u200D\uFEFF\u00A0\s]/g, '').length === 0) ||
      /font-weight\s*:\s*(bold|[6-9]00)/.test(style);

    if (!endsWithPunct && text.length <= 32 && (fontSize >= 18 || (isCentered && isAllBold))) {
      const clean = stripSubtitleDashes(text);
      if (clean) $el.replaceWith(`<h1>${clean}</h1>`);
    }
  });

  // 5. Clean existing headings and strip leading/trailing dashes
  contentRoot.find('h1, h2, h3, h4, h5, h6').each((_, el) => {
    const cleanText = stripSubtitleDashes(
      $(el).text().replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ').replace(/\s+/g, ' ').trim()
    );
    if (cleanText) {
      $(el).text(cleanText);
    } else {
      $(el).remove();
    }
  });

  // 6. Normalize <strong> / <b> so Markdown bold renders reliably
  contentRoot.find('strong strong, strong b, b strong, b b').each((_, el) => {
    $(el).replaceWith($(el).html() || '');
  });
  contentRoot.find('strong, b').each((_, el) => {
    const $el = $(el);
    const rawText = $el.text().replace(/[\u200B-\u200D\uFEFF]/g, '');
    if (!rawText.replace(/[\u00A0\s]/g, '')) {
      $el.remove();
      return;
    }
    const leadSpace = /^[\s\u00A0]+/.test(rawText) ? ' ' : '';
    const trailSpace = /[\s\u00A0]+$/.test(rawText) ? ' ' : '';
    $el.html(($el.html() || '').trim());
    if (leadSpace) $el.before(leadSpace);
    if (trailSpace) $el.after(trailSpace);
  });

  let md = turndown.turndown(contentRoot.html() || '');

  // 7. Strict pure-Markdown cleanup
  md = md
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\[\s*\]\([^)\n]+\)/g, '')
    .replace(/\*\*\*\*/g, '')
    .replace(/\*\*([ \t]+)([^\n*]+?)\*\*/g, '$1**$2**')
    .replace(/\*\*([^\n*]+?)([ \t]+)\*\*/g, '**$1**$2')
    .replace(/^\s*\*\*\s*\*\*\s*$/gm, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  md = md
    .split('\n\n')
    .map((block) => {
      const trimmed = block.trim();
      const plain = trimmed.replace(/^\*\*(.+)\*\*$/, '$1').trim();
      if (!plain.includes('\n') && isDashWrappedSubtitle(plain) && plain.length <= 60) {
        return `# ${stripSubtitleDashes(plain)}`;
      }
      if (/^#{1,6}\s+/.test(trimmed)) {
        const [, hashes, headingText] = trimmed.match(/^(#{1,6})\s+(.*)$/);
        const cleaned = stripSubtitleDashes(headingText.replace(/^\*\*(.+)\*\*$/, '$1'));
        return cleaned ? `${hashes} ${cleaned}` : '';
      }
      return trimmed;
    })
    .filter(Boolean)
    .join('\n\n');

  if (!/^# /m.test(md) && /^## /m.test(md)) {
    md = md.replace(/^(#{2,6}) /gm, (_, hashes) => `${hashes.slice(1)} `);
  }

  // 8. Convert to HK Traditional Chinese (s2hk + glossary + corner brackets)
  md = toTrad(md);

  // 9. Remove opening boilerplate link & trailing Ajahn Yiu bio footer
  md = stripLeadingBoilerplate(md);
  const { markdown: cleanedMd, footerStrippedAt } = stripAjahnYiuFooter(md);

  return {
    markdown: cleanedMd,
    coverUrl,
    audioHints: Array.from(new Set(audioHints)),
    footerStrippedAt,
  };
}

function extractRecordedDateHint(title) {
  const m = String(title || '').match(/(20\d{2})[年.\-/](\d{1,2})[月.\-/](\d{1,2})/);
  if (!m) return null;
  return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
}

function writeManifest({
  manifestPath,
  albumUrl,
  albumId,
  albumTitleZh,
  defaultTag,
  prevCollection,
  items,
}) {
  const manifestObj = {
    generated_at: new Date().toISOString(),
    source_album_url: albumUrl,
    note: 'Review staged .md files, footer_stripped_at, and titles before running --commit. Use --reparse after editing s2hk-glossary.json (no network calls).',
    collection: {
      include: prevCollection?.include ?? true,
      external_source_key: `wechat_album:${albumId}`,
      collection_type: 'article_series',
      title_zh: prevCollection?.title_zh || albumTitleZh,
      title_en: prevCollection?.title_en ?? null,
      description_zh: prevCollection?.description_zh ?? null,
      description_en: prevCollection?.description_en ?? null,
      slug: prevCollection?.slug ?? null,
      status: prevCollection?.status || 'published',
      tag_slugs: prevCollection?.tag_slugs || [defaultTag],
    },
    items,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifestObj, null, 2), 'utf8');
}

async function runPrepareOrReparse(args) {
  const isOfflineReparse = args.mode === 'reparse';

  if (!args.albumUrl) {
    throw new Error('Please provide a WeChat album URL via --album "https://mp.weixin.qq.com/..."');
  }

  const { biz, albumId } = parseAlbumParams(args.albumUrl);
  const toTrad = createS2HKConverter();
  const turndown = buildTurndown();

  const manifestPath =
    args.manifest || path.resolve(`scripts/ingest/manifests/wechat-${albumId}.manifest.json`);
  const stagingDir = path.resolve(`scripts/ingest/staging/wechat/${albumId}`);
  const htmlCacheDir = path.join(stagingDir, 'html');
  const albumCacheFile = path.join(stagingDir, '_album.json');

  fs.mkdirSync(htmlCacheDir, { recursive: true });
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });

  let albumData;
  if (fs.existsSync(albumCacheFile) && !args.refreshAlbum) {
    albumData = JSON.parse(fs.readFileSync(albumCacheFile, 'utf8'));
    console.log(
      `Loaded cached album ${albumId}: "${toTrad(albumData.albumTitleRaw)}" (${albumData.articles.length} articles)\n`
    );
  } else {
    if (isOfflineReparse) {
      throw new Error(`No cached album list found at ${albumCacheFile}. Run --prepare first.`);
    }
    console.log(`Fetching WeChat album ${albumId}...`);
    albumData = await fetchAlbumMetadataAndList({ biz, albumId, cookie: args.cookie });
    fs.writeFileSync(albumCacheFile, JSON.stringify(albumData, null, 2), 'utf8');
    console.log(
      `  Album: "${toTrad(albumData.albumTitleRaw)}" (${albumData.articles.length} articles cached)\n`
    );
    await sleep(2000);
  }

  const albumTitleZh = toTrad(albumData.albumTitleRaw);

  const prevByKey = new Map();
  let prevCollection = null;
  if (fs.existsSync(manifestPath)) {
    const prev = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    prevCollection = prev.collection || null;
    for (const item of prev.items || []) {
      prevByKey.set(item.external_source_key, item);
    }
  }

  const targetArticles = args.limit ? albumData.articles.slice(0, args.limit) : albumData.articles;
  const items = [];
  const subtitleReviewFiles = [];
  let fetchedFromNetwork = 0;
  let blockedAtIndex = null;

  for (let i = 0; i < targetArticles.length; i++) {
    const art = targetArticles[i];
    const externalSourceKey = `wechat:${biz}:${art.msgid}_${art.itemidx}`;
    const prev = prevByKey.get(externalSourceKey);
    const fileStem = `${String(i + 1).padStart(3, '0')}-${art.msgid}_${art.itemidx}`;
    const htmlFile = path.join(htmlCacheDir, `${fileStem}.html`);
    const mdFile = path.join(stagingDir, `${fileStem}.md`);

    const titleZh = isOfflineReparse ? toTrad(art.title_raw) : prev?.title_zh || toTrad(art.title_raw);
    let coverUrl = args.withCovers ? prev?.cover_url ?? art.cover_album ?? null : null;
    let audioHints = prev?.embedded_audio_hints || [];
    let footerStrippedAt = prev?.footer_stripped_at ?? null;
    let html = null;

    if (fs.existsSync(htmlFile) && !args.refetch) {
      html = fs.readFileSync(htmlFile, 'utf8');
    } else if (isOfflineReparse) {
      continue;
    } else {
      if (fetchedFromNetwork > 0 && fetchedFromNetwork % 20 === 0) {
        console.log('  [COOLDOWN] Pausing 15s to stay under WeChat rate limits...');
        await sleep(15000);
      }

      process.stdout.write(`  [${i + 1}/${targetArticles.length}] Fetching "${titleZh}"...`);
      try {
        html = await fetchText(art.url, { cookie: args.cookie });
        if (html.includes('环境异常') || html.includes('環境異常') || html.includes('secitptpage')) {
          throw new WeChatBlockedError('WeChat anti-bot challenge triggered (环境异常).');
        }
        fs.writeFileSync(htmlFile, html, 'utf8');
        fetchedFromNetwork++;
      } catch (err) {
        console.log(` FAILED: ${err.message}`);
        if (err instanceof WeChatBlockedError) {
          blockedAtIndex = i;
          break;
        }
        throw err;
      }

      if (i < targetArticles.length - 1) {
        const jitter = Math.floor(Math.random() * 1500);
        await sleep(args.delayMs + jitter);
      }
    }

    if (html && (isOfflineReparse || args.refetch || !fs.existsSync(mdFile))) {
      const parsed = parseArticleHtmlToMarkdown(html, turndown, toTrad);
      fs.writeFileSync(mdFile, parsed.markdown + '\n', 'utf8');
      if (args.withCovers && parsed.coverUrl) coverUrl = parsed.coverUrl;
      audioHints = parsed.audioHints;
      footerStrippedAt = parsed.footerStrippedAt;
      const footerNote = footerStrippedAt ? `footer cut @ "${footerStrippedAt}"` : 'NO FOOTER MATCH';
      const prefix = isOfflineReparse ? `  [${i + 1}/${targetArticles.length}] [REPARSED] "${titleZh}"` : '';
      console.log(`${prefix} OK (${parsed.markdown.length} chars | ${footerNote})`);
    } else {
      console.log(`  [${i + 1}/${targetArticles.length}] [CACHED] "${titleZh}"`);
    }

    const mdContent = fs.readFileSync(mdFile, 'utf8');
    if (/^# .+\n\n# /m.test(mdContent) || /\*\*\\-/.test(mdContent)) {
      subtitleReviewFiles.push({ titleZh, mdFile });
    }

    const publishedAt = art.create_time ? new Date(art.create_time * 1000).toISOString() : null;

    items.push({
      include: prev?.include ?? true,
      sort_order: i,
      external_source_key: externalSourceKey,
      wechat_url: art.url,
      markdown_file: mdFile,
      title_zh: titleZh,
      title_en: prev?.title_en ?? null,
      slug: prev?.slug ?? null,
      summary_zh: prev?.summary_zh ?? null,
      summary_en: prev?.summary_en ?? null,
      cover_url: coverUrl,
      published_at: prev?.published_at || publishedAt,
      recorded_date_hint: extractRecordedDateHint(titleZh),
      embedded_audio_hints: audioHints,
      footer_stripped_at: footerStrippedAt,
      status: prev?.status || 'published',
      tag_slugs: prev?.tag_slugs || [args.tag],
    });
  }

  writeManifest({
    manifestPath,
    albumUrl: args.albumUrl,
    albumId,
    albumTitleZh,
    defaultTag: args.tag,
    prevCollection,
    items,
  });

  const unmatchedFooters = items.filter((it) => !it.footer_stripped_at).length;

  if (blockedAtIndex !== null) {
    console.log(
      `\nPaused at article ${blockedAtIndex + 1}/${targetArticles.length} due to WeChat rate limit (环境异常).`
    );
    console.log(`  Saved ${items.length} completed articles to manifest & HTML cache.`);
    console.log(
      '  Wait a few minutes (or open one mp.weixin.qq.com article in Chrome to pass verification), then re-run the exact same --prepare command to resume automatically.'
    );
    process.exit(2);
  }

  console.log(
    `\nPrepared ${items.length} articles (${unmatchedFooters} without footer match | ${subtitleReviewFiles.length} with split-subtitle hints).`
  );
  if (subtitleReviewFiles.length > 0) {
    console.log('\nFiles flagged for quick manual subtitle check:');
    for (const f of subtitleReviewFiles) {
      console.log(`  - ${f.titleZh} -> ${f.mdFile}`);
    }
  }
  console.log(`\n  Staged Markdown: ${stagingDir}`);
  console.log(`  Manifest:        ${manifestPath}`);
}

function extFromContentType(contentType, url) {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('png')) return { ext: '.png', mime: 'image/png' };
  if (ct.includes('webp')) return { ext: '.webp', mime: 'image/webp' };
  if (ct.includes('gif')) return { ext: '.gif', mime: 'image/gif' };
  if (url.includes('wx_fmt=png')) return { ext: '.png', mime: 'image/png' };
  if (url.includes('wx_fmt=webp')) return { ext: '.webp', mime: 'image/webp' };
  if (url.includes('wx_fmt=gif')) return { ext: '.gif', mime: 'image/gif' };
  return { ext: '.jpg', mime: 'image/jpeg' };
}

async function mirrorImageToR2AndAssets(supabase, r2, { imageUrl, folder, fileStem, altTextZh, forceUpload }) {
  const res = await fetch(imageUrl, {
    headers: {
      'User-Agent': USER_AGENT,
      Referer: 'https://mp.weixin.qq.com/',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed downloading image (${res.status}): ${imageUrl}`);
  }

  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  const { ext, mime } = extFromContentType(res.headers.get('content-type'), imageUrl);
  const hash = crypto.createHash('sha256').update(imageUrl).digest('hex').slice(0, 12);
  const s3Key = `${folder}/${fileStem || hash}${ext}`;

  const upload = await uploadBufferToPublicR2(r2, {
    buffer,
    s3Key,
    contentType: mime,
    force: forceUpload,
  });

  const { record: asset } = await upsertByColumn(supabase, 'assets', 's3_key', s3Key, {
    file_url: upload.fileUrl,
    file_name: path.basename(s3Key),
    mime_type: mime,
    file_size_bytes: buffer.length,
    alt_text_zh: altTextZh || null,
    is_system: false,
  });

  return { asset, fileUrl: upload.fileUrl };
}

async function runCommit(args) {
  if (!args.manifest || !fs.existsSync(args.manifest)) {
    throw new Error('Please pass a valid manifest file via --manifest "/path/to/wechat-*.manifest.json"');
  }

  const parsed = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
  const items = (parsed.items || []).filter((item) => item.include !== false);

  if (items.length === 0) {
    console.log('No items marked include: true. Nothing to commit.');
    return;
  }

  for (const item of items) {
    if (!fs.existsSync(item.markdown_file)) {
      throw new Error(`Missing staged Markdown file: ${item.markdown_file}`);
    }
    if (!item.title_zh?.trim()) {
      throw new Error(`Missing title_zh on ${item.external_source_key}`);
    }
  }

  const supabase = getAdminSupabase();
  const r2 = items.some((it) => Boolean(it.cover_url)) ? getPublicR2() : null;

  let collectionId = null;
  if (parsed.collection && parsed.collection.include !== false) {
    const col = parsed.collection;
    const { record: savedCol, action: colAction } = await upsertByColumn(
      supabase,
      'collections',
      'external_source_key',
      col.external_source_key,
      {
        collection_type: col.collection_type || 'article_series',
        title_zh: col.title_zh.trim(),
        title_en: col.title_en?.trim() || null,
        description_zh: col.description_zh?.trim() || null,
        description_en: col.description_en?.trim() || null,
        slug: col.slug?.trim() || null,
        status: col.status || 'published',
        updated_at: new Date().toISOString(),
      }
    );
    collectionId = savedCol.id;

    if (col.tag_slugs?.length) {
      await attachTagsBySlug(supabase, {
        taggableId: savedCol.id,
        taggableType: 'collection',
        tagSlugs: col.tag_slugs,
      });
    }
    console.log(
      `Collection [${colAction.toUpperCase()}]: ${savedCol.title_zh} (id=${savedCol.short_id})\n`
    );
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const finalMd = fs.readFileSync(item.markdown_file, 'utf8').trim();

    let coverAssetId = null;
    if (item.cover_url && r2) {
      const stem = item.external_source_key.replace(/[^a-zA-Z0-9_-]/g, '_');
      const mirroredCover = await mirrorImageToR2AndAssets(supabase, r2, {
        imageUrl: item.cover_url,
        folder: 'articles/wechat/covers',
        fileStem: stem,
        altTextZh: `${item.title_zh} 封面`,
        forceUpload: args.forceUpload,
      });
      coverAssetId = mirroredCover.asset.id;
    }

    const { record: page, action } = await upsertByColumn(
      supabase,
      'content_pages',
      'external_source_key',
      item.external_source_key,
      {
        type: 'teaching',
        title_zh: item.title_zh.trim(),
        title_en: item.title_en?.trim() || null,
        summary_zh: item.summary_zh?.trim() || null,
        summary_en: item.summary_en?.trim() || null,
        body_zh: finalMd,
        body_en: null,
        cover_asset_id: coverAssetId,
        cover_original_asset_id: coverAssetId,
        is_pinned_in_feed: false,
        is_standalone: false,
        slug: item.slug?.trim() || null,
        status: item.status || 'published',
        published_at: item.published_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
    );

    if (item.tag_slugs?.length) {
      await attachTagsBySlug(supabase, {
        taggableId: page.id,
        taggableType: 'content_page',
        tagSlugs: item.tag_slugs,
      });
    }

    if (collectionId) {
      await upsertCollectionItem(supabase, {
        collectionId,
        articleId: page.id,
        sortOrder: item.sort_order ?? i,
      });
    }

    console.log(
      `  [${i + 1}/${items.length}] [${action.toUpperCase()}] ${page.title_zh} -> /zh/teaching/${page.slug || page.short_id}`
    );
  }

  console.log('\nWeChat album committed successfully.');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.mode === 'prepare' || args.mode === 'reparse') {
    await runPrepareOrReparse(args);
  } else if (args.mode === 'commit') {
    await runCommit(args);
  } else {
    console.log('Usage:');
    console.log(
      '  node --env-file=.env.local scripts/ingest/import-wechat.mjs --prepare --album "<url>" [--tag dhamma-discourse] [--limit 3] [--delay 3000] [--refresh-album]'
    );
    console.log(
      '  node --env-file=.env.local scripts/ingest/import-wechat.mjs --reparse --album "<url>" [--tag dhamma-discourse] [--limit 3]'
    );
    console.log(
      '  node --env-file=.env.local scripts/ingest/import-wechat.mjs --commit --manifest "<manifest.json>"'
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nError:', err.message);
  process.exit(1);
});