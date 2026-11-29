// scripts/ingest/match-article-resources.mjs
import fs from 'node:fs';
import path from 'node:path';
import { getAdminSupabase } from './_shared.mjs';

const DEFAULT_MANIFEST_PATH = path.resolve(
  'scripts/ingest/manifests/article-resources.manifest.json'
);
const DEFAULT_MANIFESTS_DIR = path.resolve('scripts/ingest/manifests');
const VALID_RELATIONS = new Set(['source_audio', 'source_video', 'related']);

function parseArgs(argv) {
  const args = {
    mode: null,
    manifest: DEFAULT_MANIFEST_PATH,
    manifestsDir: DEFAULT_MANIFESTS_DIR,
    includeExisting: false,
    onlyHigh: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--prepare') args.mode = 'prepare';
    else if (token === '--commit') args.mode = 'commit';
    else if (token === '--include-existing') args.includeExisting = true;
    else if (token === '--only-high') args.onlyHigh = true;
    else if (token === '--manifest' && argv[i + 1]) args.manifest = path.resolve(argv[++i]);
    else if (token === '--manifests-dir' && argv[i + 1]) {
      args.manifestsDir = path.resolve(argv[++i]);
    }
  }
  return args;
}

function decodeHtmlSpaces(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractDateString(text) {
  const s = decodeHtmlSpaces(text);
  const sep = s.match(/(20\d{2})[年.\-/](\d{1,2})[月.\-/](\d{1,2})日?/);
  if (sep) {
    return `${sep[1]}-${String(sep[2]).padStart(2, '0')}-${String(sep[3]).padStart(2, '0')}`;
  }
  const compact = s.match(/\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/);
  if (compact) {
    return `${compact[1]}-${compact[2]}-${compact[3]}`;
  }
  return null;
}

function detectLanguage(text) {
  const s = decodeHtmlSpaces(text);
  if (/粵語|廣東話|Cantonese/i.test(s)) return 'cantonese';
  if (/普通話|國語|Mandarin/i.test(s)) return 'mandarin';
  if (/英語|英文|English/i.test(s)) return 'english';
  return null;
}

function detectSessionKind(text) {
  const s = decodeHtmlSpaces(text);
  if (/法工/.test(s)) return 'volunteer';
  if (/晚間禪修課/.test(s)) return 'evening_class';
  if (/雨安居/.test(s)) return 'vassa';
  if (/禪修課/.test(s)) return 'meditation_class';
  if (/墨爾本/.test(s)) return 'melbourne';
  if (/生日/.test(s)) return 'birthday';
  return null;
}

/**
 * Load embedded_audio_hints from local wechat-*.manifest.json files so we can
 * distinguish Cantonese vs Mandarin talks and session types on the same date.
 */
function loadLocalWeChatHints(manifestsDir) {
  const map = new Map();
  if (!fs.existsSync(manifestsDir)) return map;

  const files = fs
    .readdirSync(manifestsDir)
    .filter((f) => /^wechat-.*\.manifest\.json$/.test(f));

  for (const file of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(manifestsDir, file), 'utf8'));
      for (const item of parsed.items || []) {
        if (!item.external_source_key) continue;
        const hints = (item.embedded_audio_hints || [])
          .map(decodeHtmlSpaces)
          .filter(Boolean);
        map.set(item.external_source_key, {
          hints,
          recorded_date_hint: item.recorded_date_hint || null,
        });
      }
    } catch (err) {
      console.warn(`  [WARN] Could not read ${file}: ${err.message}`);
    }
  }
  return map;
}

async function fetchAllRows(buildQuery, pageSize = 1000) {
  const rows = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

function extractArticleProfile(page, localHintEntry) {
  const hints = localHintEntry?.hints || [];
  const hintText = hints.join(' | ');
  const titleDate = extractDateString(page.title_zh);
  const hintDate = extractDateString(hintText);

  const primaryDate = titleDate || localHintEntry?.recorded_date_hint || hintDate || null;
  const candidateDates = new Set();
  if (primaryDate) candidateDates.add(primaryDate);
  if (hintDate) candidateDates.add(hintDate);

  const explicitLang = detectLanguage(hintText) || detectLanguage(page.title_zh);
  // Regular Saturday "禪修課-開示" hints without 粵語 are Mandarin talks
  const inferredLang =
    explicitLang ||
    (hintText && /禪修課/.test(hintText) && !/粵語|廣東話/.test(hintText)
      ? 'mandarin'
      : null);

  const sessionKind = detectSessionKind(hintText) || detectSessionKind(page.title_zh);

  return {
    id: page.id,
    short_id: page.short_id,
    title_zh: page.title_zh,
    external_source_key: page.external_source_key,
    primaryDate,
    titleDate,
    hintDate,
    candidateDates: Array.from(candidateDates),
    hints,
    explicitLang,
    inferredLang,
    sessionKind,
  };
}

function extractResourceProfile(res, assetMimeById) {
  const mime = res.target_asset_id ? assetMimeById.get(res.target_asset_id) || '' : '';
  const isYoutube = res.source_type === 'youtube';
  const isAudioAsset =
    res.source_type === 'asset' &&
    (mime.startsWith('audio/') ||
      ['mp3', 'm4a', 'wav', 'flac', 'aac', 'ogg'].includes(
        String(res.media_meta?.format || '').toLowerCase()
      ));

  if (!isYoutube && !isAudioAsset) return null;

  const recordedAt = extractDateString(res.recorded_at) || extractDateString(res.title_zh);
  const language =
    res.media_meta?.language ||
    detectLanguage(res.title_zh) ||
    detectLanguage(res.media_meta?.original_filename) ||
    null;
  const sessionKind =
    detectSessionKind(res.title_zh) ||
    detectSessionKind(res.media_meta?.original_filename) ||
    null;

  return {
    id: res.id,
    short_id: res.short_id,
    source_type: res.source_type,
    relation_type: isYoutube ? 'source_video' : 'source_audio',
    title_zh: res.title_zh,
    external_source_key: res.external_source_key,
    recordedAt,
    duration_seconds: res.duration_seconds,
    language,
    sessionKind,
  };
}

function evaluatePair(article, resource, sameDateResourceCount) {
  const reasons = [];
  let confidence = 'high';
  let include = true;

  const matchedViaTitleDate = article.primaryDate === resource.recordedAt;
  const matchedViaHintDateOnly = !matchedViaTitleDate && article.hintDate === resource.recordedAt;

  if (matchedViaTitleDate) {
    reasons.push(`exact_date:${resource.recordedAt}`);
  } else if (matchedViaHintDateOnly) {
    reasons.push(
      `hint_date_only:${resource.recordedAt} (article_title_date=${article.titleDate || 'none'})`
    );
    confidence = 'medium';
  }

  // Language compatibility check
  if (article.inferredLang && resource.language) {
    if (article.inferredLang !== resource.language) {
      reasons.push(`language_conflict:article=${article.inferredLang},resource=${resource.language}`);
      confidence = 'conflict';
      include = false;
    } else {
      reasons.push(`language_match:${resource.language}`);
    }
  } else if (!article.inferredLang && article.hints.length === 0) {
    reasons.push('no_article_audio_hint (verify language/session)');
    if (confidence === 'high') confidence = 'medium';
  }

  // Session context check (prevent 法工 talks from cross-matching regular 禪修課 and vice versa)
  if (article.sessionKind && resource.sessionKind) {
    if (article.sessionKind === resource.sessionKind) {
      reasons.push(`session_match:${article.sessionKind}`);
    } else if (
      (article.sessionKind === 'volunteer' && resource.sessionKind !== 'volunteer') ||
      (resource.sessionKind === 'volunteer' && article.sessionKind !== 'volunteer')
    ) {
      reasons.push(
        `session_conflict:article=${article.sessionKind},resource=${resource.sessionKind}`
      );
      confidence = 'conflict';
      include = false;
    } else {
      reasons.push(
        `session_diff:article=${article.sessionKind},resource=${resource.sessionKind}`
      );
      if (confidence === 'high') confidence = 'medium';
    }
  }

  // Multiple resources of the same relation_type on the same date require human verification
  if (sameDateResourceCount > 1) {
    reasons.push(`multiple_${resource.relation_type}_on_date:${sameDateResourceCount}`);
    if (confidence === 'high') confidence = 'medium';
  }

  return { confidence, include, reasons };
}

async function runPrepare(args) {
  const supabase = getAdminSupabase();

  console.log('Loading teachings, audio/video resources, and existing links from Supabase...');

  const [pages, rawResources, existingLinks] = await Promise.all([
    fetchAllRows(() =>
      supabase
        .from('content_pages')
        .select('id, short_id, title_zh, external_source_key, published_at, status')
        .eq('type', 'teaching')
        .order('published_at', { ascending: true })
    ),
    fetchAllRows(() =>
      supabase
        .from('resources')
        .select(
          'id, short_id, source_type, target_asset_id, title_zh, recorded_at, duration_seconds, external_source_key, media_meta, status'
        )
        .in('source_type', ['youtube', 'asset'])
        .order('recorded_at', { ascending: true })
    ),
    fetchAllRows(() =>
      supabase
        .from('article_resources')
        .select('article_id, resource_id, relation_type, sort_order')
    ),
  ]);

  // Resolve mime_type for asset-backed resources so PDF ebooks are excluded
  const assetIds = Array.from(
    new Set(rawResources.map((r) => r.target_asset_id).filter(Boolean))
  );
  const assetMimeById = new Map();
  for (let i = 0; i < assetIds.length; i += 200) {
    const chunk = assetIds.slice(i, i + 200);
    const { data, error } = await supabase
      .from('assets')
      .select('id, mime_type')
      .in('id', chunk);
    if (error) throw new Error(error.message);
    for (const row of data || []) {
      assetMimeById.set(row.id, row.mime_type || '');
    }
  }

  const localHints = loadLocalWeChatHints(args.manifestsDir);
  const articles = pages.map((p) =>
    extractArticleProfile(p, p.external_source_key ? localHints.get(p.external_source_key) : null)
  );
  const resources = rawResources
    .map((r) => extractResourceProfile(r, assetMimeById))
    .filter(Boolean);

  console.log(
    `  Teachings: ${articles.length} (${localHints.size} local WeChat hint records loaded)`
  );
  console.log(
    `  Media resources: ${resources.length} (${resources.filter((r) => r.relation_type === 'source_audio').length} audio, ${resources.filter((r) => r.relation_type === 'source_video').length} video)`
  );
  console.log(`  Existing article_resources links: ${existingLinks.length}\n`);

  const existingPairSet = new Set(
    existingLinks.map((l) => `${l.article_id}::${l.resource_id}`)
  );

  // Preserve previous manual edits in the manifest if it already exists
  const prevByPair = new Map();
  if (fs.existsSync(args.manifest)) {
    const prev = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
    for (const item of prev.matches || []) {
      prevByPair.set(`${item.article_id}::${item.resource_id}`, item);
    }
  }

  // Index resources by recorded_at date
  const resourcesByDate = new Map();
  for (const res of resources) {
    if (!res.recordedAt) continue;
    if (!resourcesByDate.has(res.recordedAt)) resourcesByDate.set(res.recordedAt, []);
    resourcesByDate.get(res.recordedAt).push(res);
  }

  const matches = [];
  const matchedResourceIds = new Set(existingLinks.map((l) => l.resource_id));
  const matchedArticleIds = new Set(existingLinks.map((l) => l.article_id));

  for (const article of articles) {
    const seenResourceForArticle = new Set();
    const articleMatches = [];

    for (const d of article.candidateDates) {
      const dateResources = resourcesByDate.get(d) || [];
      if (dateResources.length === 0) continue;

      const countByType = {
        source_audio: dateResources.filter((r) => r.relation_type === 'source_audio').length,
        source_video: dateResources.filter((r) => r.relation_type === 'source_video').length,
      };

      for (const res of dateResources) {
        if (seenResourceForArticle.has(res.id)) continue;
        seenResourceForArticle.add(res.id);

        const pairKey = `${article.id}::${res.id}`;
        const alreadyLinked = existingPairSet.has(pairKey);
        if (alreadyLinked && !args.includeExisting) continue;

        const evalRes = evaluatePair(article, res, countByType[res.relation_type]);
        const prev = prevByPair.get(pairKey);

        articleMatches.push({
          include: prev?.include ?? evalRes.include,
          confidence: evalRes.confidence,
          already_linked: alreadyLinked,
          relation_type: prev?.relation_type || res.relation_type,
          sort_order: prev?.sort_order ?? (res.relation_type === 'source_audio' ? 0 : 1),
          recorded_date: res.recordedAt,
          article_id: article.id,
          article_short_id: article.short_id,
          article_title_zh: article.title_zh,
          article_audio_hints: article.hints,
          resource_id: res.id,
          resource_short_id: res.short_id,
          resource_source_type: res.source_type,
          resource_title_zh: res.title_zh,
          resource_language: res.language,
          reasons: evalRes.reasons,
        });

        if (evalRes.include) {
          matchedResourceIds.add(res.id);
          matchedArticleIds.add(article.id);
        }
      }
    }

    // Ensure clean sequential sort_order per article (source_audio first, then source_video)
    articleMatches.sort((a, b) => a.sort_order - b.sort_order);
    articleMatches.forEach((m, idx) => {
      if (!prevByPair.has(`${m.article_id}::${m.resource_id}`)) {
        m.sort_order = idx;
      }
    });

    matches.push(...articleMatches);
  }

  // Sort manifest chronologically by recorded_date, then article title, then sort_order
  matches.sort((a, b) => {
    const dCmp = (a.recorded_date || '').localeCompare(b.recorded_date || '');
    if (dCmp !== 0) return dCmp;
    const tCmp = (a.article_title_zh || '').localeCompare(b.article_title_zh || '', 'zh-Hant-HK');
    if (tCmp !== 0) return tCmp;
    return a.sort_order - b.sort_order;
  });

  const unmatchedResources = resources
    .filter((r) => !matchedResourceIds.has(r.id))
    .map((r) => ({
      resource_id: r.id,
      resource_short_id: r.short_id,
      source_type: r.source_type,
      recorded_at: r.recordedAt,
      language: r.language,
      title_zh: r.title_zh,
    }));

  const summary = {
    total_proposed: matches.length,
    high_confidence: matches.filter((m) => m.confidence === 'high').length,
    medium_confidence: matches.filter((m) => m.confidence === 'medium').length,
    conflicts_excluded: matches.filter((m) => m.confidence === 'conflict').length,
    included_for_commit: matches.filter((m) => m.include).length,
    unmatched_media_resources: unmatchedResources.length,
  };

  fs.mkdirSync(path.dirname(args.manifest), { recursive: true });
  fs.writeFileSync(
    args.manifest,
    JSON.stringify(
      {
        generated_at: new Date().toISOString(),
        note: 'Review every proposed link (especially medium/conflict items). Set include: true/false and verify relation_type (source_audio | source_video | related) before running --commit.',
        summary,
        matches,
        unmatched_resources: unmatchedResources,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log('Match Summary:');
  console.log(`  Total proposed links:    ${summary.total_proposed}`);
  console.log(`    - high confidence:     ${summary.high_confidence}`);
  console.log(`    - medium (check):      ${summary.medium_confidence}`);
  console.log(`    - conflicts (false):   ${summary.conflicts_excluded}`);
  console.log(`  Marked include=true:     ${summary.included_for_commit}`);
  console.log(`  Unmatched media tracks:  ${summary.unmatched_media_resources}\n`);

  if (summary.medium_confidence > 0 || summary.conflicts_excluded > 0) {
    console.log('Flagged items to review carefully:');
    for (const m of matches.filter((x) => x.confidence !== 'high')) {
      console.log(
        `  [${m.confidence.toUpperCase()} | include=${m.include}] ${m.recorded_date} | "${m.article_title_zh}" <-> [${m.relation_type}] "${m.resource_title_zh}" (${m.reasons.join(', ')})`
      );
    }
    console.log('');
  }

  console.log(`Manifest written: ${args.manifest}`);
  console.log('\nReview the manifest, then commit with:');
  console.log(
    `  node --env-file=.env.local scripts/ingest/match-article-resources.mjs --commit --manifest "${args.manifest}"`
  );
}

async function runCommit(args) {
  if (!args.manifest || !fs.existsSync(args.manifest)) {
    throw new Error(
      `Manifest not found at ${args.manifest}. Run --prepare first or pass --manifest "<path>".`
    );
  }

  const parsed = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
  const toCommit = (parsed.matches || []).filter((m) => {
    if (m.include !== true) return false;
    if (args.onlyHigh && m.confidence !== 'high') return false;
    return true;
  });

  if (toCommit.length === 0) {
    console.log('No matches marked include: true. Nothing to commit.');
    return;
  }

  for (const m of toCommit) {
    if (!m.article_id || !m.resource_id) {
      throw new Error(`Invalid match entry missing article_id/resource_id: ${JSON.stringify(m)}`);
    }
    if (!VALID_RELATIONS.has(m.relation_type)) {
      throw new Error(
        `Invalid relation_type "${m.relation_type}" on ${m.article_short_id} -> ${m.resource_short_id}`
      );
    }
  }

  const supabase = getAdminSupabase();
  const rows = toCommit.map((m) => ({
    article_id: m.article_id,
    resource_id: m.resource_id,
    relation_type: m.relation_type,
    sort_order: Number.isFinite(Number(m.sort_order)) ? Number(m.sort_order) : 0,
  }));

  const { error } = await supabase
    .from('article_resources')
    .upsert(rows, { onConflict: 'article_id,resource_id' });

  if (error) {
    throw new Error(`Failed upserting article_resources: ${error.message}`);
  }

  for (let i = 0; i < toCommit.length; i++) {
    const m = toCommit[i];
    console.log(
      `  [${i + 1}/${toCommit.length}] [${m.relation_type}] ${m.article_short_id} "${m.article_title_zh}" <-> ${m.resource_short_id} "${m.resource_title_zh}"`
    );
  }

  console.log(`\nCommitted ${rows.length} article_resources cross-reference links successfully.`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.mode === 'prepare') {
    await runPrepare(args);
  } else if (args.mode === 'commit') {
    await runCommit(args);
  } else {
    console.log('Usage:');
    console.log(
      '  node --env-file=.env.local scripts/ingest/match-article-resources.mjs --prepare [--manifest "<path>"] [--include-existing]'
    );
    console.log(
      '  node --env-file=.env.local scripts/ingest/match-article-resources.mjs --commit [--manifest "<path>"] [--only-high]'
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nError:', err.message);
  process.exit(1);
});