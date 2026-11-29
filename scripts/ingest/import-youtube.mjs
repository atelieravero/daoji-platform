// scripts/ingest/import-youtube.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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

function parseArgs(argv) {
  const args = {
    mode: null,
    playlistUrl: null,
    manifest: null,
    tag: 'dhamma-discourse',
    speakerZh: '阿贊耀',
    speakerEn: 'Ajahn Yiu',
    lang: null,
    limit: null,
    refetch: false,
    flat: false,
    skipCovers: false,
    forceUpload: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--prepare') args.mode = 'prepare';
    else if (token === '--reparse') args.mode = 'reparse';
    else if (token === '--commit') args.mode = 'commit';
    else if (token === '--refetch') args.refetch = true;
    else if (token === '--flat') args.flat = true;
    else if (token === '--skip-covers') args.skipCovers = true;
    else if (token === '--force-upload') args.forceUpload = true;
    else if (token === '--playlist' && argv[i + 1]) args.playlistUrl = argv[++i];
    else if (token === '--manifest' && argv[i + 1]) args.manifest = path.resolve(argv[++i]);
    else if (token === '--tag' && argv[i + 1]) args.tag = argv[++i];
    else if (token === '--speaker-zh' && argv[i + 1]) args.speakerZh = argv[++i];
    else if (token === '--speaker-en' && argv[i + 1]) args.speakerEn = argv[++i];
    else if (token === '--lang' && argv[i + 1]) args.lang = argv[++i];
    else if (token === '--limit' && argv[i + 1]) args.limit = Number(argv[++i]) || null;
  }
  return args;
}

function parsePlaylistId(rawUrl) {
  const url = new URL(rawUrl);
  const listId = url.searchParams.get('list');
  if (!listId) {
    throw new Error('Playlist URL must contain a ?list= query parameter.');
  }
  return listId;
}

function fetchPlaylistViaYtDlp(playlistUrl, { limit = null, flat = false } = {}) {
  const ytdlpArgs = [
    '--dump-single-json',
    '--skip-download',
    '--ignore-errors',
    '--no-warnings',
  ];
  if (flat) ytdlpArgs.push('--flat-playlist');
  if (limit) ytdlpArgs.push('--playlist-end', String(limit));
  ytdlpArgs.push(playlistUrl);

  try {
    const stdout = execFileSync('yt-dlp', ytdlpArgs, {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return JSON.parse(stdout);
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error('yt-dlp is not installed. Run `brew install yt-dlp` and retry.');
    }
    const stderr = err.stderr?.toString()?.trim();
    throw new Error(`yt-dlp failed: ${stderr || err.message}`);
  }
}

function detectLanguageHint(text) {
  const s = String(text || '');
  if (/普通話|國語|Mandarin/i.test(s)) return 'mandarin';
  if (/粵語|廣東話|Cantonese/i.test(s)) return 'cantonese';
  if (/英語|英文|English/i.test(s)) return 'english';
  return null;
}

function extractRecordedDate(title, uploadDate) {
  const s = String(title || '');
  // Match YYYY-MM-DD / YYYY.MM.DD / YYYY/MM/DD / YYYY年M月D日
  const sepMatch = s.match(/(20\d{2})[年.\-/](\d{1,2})[月.\-/](\d{1,2})/);
  if (sepMatch) {
    return `${sepMatch[1]}-${String(sepMatch[2]).padStart(2, '0')}-${String(sepMatch[3]).padStart(2, '0')}`;
  }
  // Match compact YYYYMMDD (e.g. 20260315)
  const compactMatch = s.match(/\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/);
  if (compactMatch) {
    return `${compactMatch[1]}-${compactMatch[2]}-${compactMatch[3]}`;
  }
  // Fallback to yt-dlp upload_date (YYYYMMDD)
  if (uploadDate && /^\d{8}$/.test(String(uploadDate))) {
    const u = String(uploadDate);
    return `${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}`;
  }
  return null;
}

function pickThumbnailUrl(entry) {
  if (Array.isArray(entry.thumbnails) && entry.thumbnails.length > 0) {
    const valid = entry.thumbnails.filter((t) => t?.url && /^https?:\/\//i.test(t.url));
    // Prefer standard JPEG/PNG over webp when available, highest resolution first
    const sorted = valid.sort((a, b) => {
      const aArea = (a.width || 0) * (a.height || 0);
      const bArea = (b.width || 0) * (b.height || 0);
      return bArea - aArea;
    });
    const bestNonWebp = sorted.find((t) => !/\.webp(\?|$)/i.test(t.url));
    if (bestNonWebp) return bestNonWebp.url;
    if (sorted[0]) return sorted[0].url;
  }
  if (entry.thumbnail) return entry.thumbnail;
  return entry.id ? `https://i.ytimg.com/vi/${entry.id}/hqdefault.jpg` : null;
}

function cleanYouTubeTitle(rawTitle, toTrad) {
  let title = toTrad(String(rawTitle || '').trim());
  const prefixPatterns = [
    // Bracketed subtitle tags: 【字幕】, [字幕], 【中文字幕】, [中字], （繁體字幕）, etc.
    /^[【\[（(「『]\s*(?:[^】\]）)」』]{0,12}?(?:字幕|中字)[^】\]）)」』]{0,6}?)\s*[】\]）)」』]\s*[-–—－_|｜·•：:\s]*/,
    // Unbracketed leading tags: 中字-, 中字 - , 中文字幕｜, 字幕：, 中字 ...
    /^(?:(?:中文|繁體|簡體|雙語|中英|CC|附|帶|有)?(?:字幕版?|中字))(?:(?:\s*[-–—－_|｜·•：:]+\s*)|\s+)/i,
  ];

  let prev;
  do {
    prev = title;
    for (const re of prefixPatterns) {
      title = title.replace(re, '').trim();
    }
  } while (title !== prev);

  return title;
}

async function runPrepareOrReparse(args) {
  const isOfflineReparse = args.mode === 'reparse';

  if (!args.playlistUrl) {
    throw new Error('Please provide a YouTube playlist URL via --playlist "https://www.youtube.com/playlist?list=..."');
  }

  const playlistId = parsePlaylistId(args.playlistUrl);
  const toTrad = createS2HKConverter();

  const manifestPath =
    args.manifest || path.resolve(`scripts/ingest/manifests/youtube-${playlistId}.manifest.json`);
  const stagingDir = path.resolve(`scripts/ingest/staging/youtube/${playlistId}`);
  const cacheFile = path.join(stagingDir, '_playlist.json');

  fs.mkdirSync(stagingDir, { recursive: true });
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });

  let rawPlaylist;
  if (fs.existsSync(cacheFile) && !args.refetch) {
    rawPlaylist = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    console.log(`Loaded cached playlist JSON: ${cacheFile}`);
  } else {
    if (isOfflineReparse) {
      throw new Error(`No cached playlist JSON found at ${cacheFile}. Run --prepare first.`);
    }
    console.log(
      `Fetching YouTube playlist ${playlistId} via yt-dlp${args.limit ? ` (first ${args.limit} videos)` : ''}...`
    );
    rawPlaylist = fetchPlaylistViaYtDlp(args.playlistUrl, {
      limit: args.limit,
      flat: args.flat,
    });
    fs.writeFileSync(cacheFile, JSON.stringify(rawPlaylist, null, 2), 'utf8');
  }

  const playlistTitleZh = toTrad(rawPlaylist.title || `YouTube Playlist ${playlistId}`);
  const defaultLang = args.lang || detectLanguageHint(playlistTitleZh);

  const prevByKey = new Map();
  let prevCollection = null;
  if (fs.existsSync(manifestPath)) {
    const prev = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    prevCollection = prev.collection || null;
    for (const item of prev.items || []) {
      prevByKey.set(item.external_source_key, item);
    }
  }

  const rawEntries = (rawPlaylist.entries || []).filter(Boolean);
  const targetEntries = args.limit ? rawEntries.slice(0, args.limit) : rawEntries;

  console.log(`\n  Playlist: "${playlistTitleZh}" (${targetEntries.length} entries)\n`);

  const items = [];
  let unavailableCount = 0;

  for (let i = 0; i < targetEntries.length; i++) {
    const entry = targetEntries[i];
    const videoId = entry.id;
    const rawTitle = String(entry.title || '').trim();

    if (!videoId || /^\[(Private|Deleted) video\]$/i.test(rawTitle)) {
      unavailableCount++;
      console.log(`  [${i + 1}/${targetEntries.length}] [SKIPPED] Unavailable video (${videoId || 'unknown'})`);
      continue;
    }

    const externalSourceKey = `youtube:${videoId}`;
    const prev = prevByKey.get(externalSourceKey);
    const titleZh = isOfflineReparse
      ? cleanYouTubeTitle(rawTitle, toTrad)
      : prev?.title_zh || cleanYouTubeTitle(rawTitle, toTrad);
    const descriptionZh = isOfflineReparse ? null : prev?.description_zh ?? null;
    const recordedAt = prev?.recorded_at || extractRecordedDate(titleZh, entry.upload_date);
    const durationSeconds = Number.isFinite(Number(entry.duration))
      ? Math.round(Number(entry.duration))
      : prev?.duration_seconds ?? null;
    const language = args.lang || detectLanguageHint(titleZh) || defaultLang;
    const thumbnailUrl = args.skipCovers ? null : prev?.thumbnail_url ?? pickThumbnailUrl(entry);

    const mins = durationSeconds ? `${Math.floor(durationSeconds / 60)}m${durationSeconds % 60}s` : 'n/a';
    console.log(
      `  [${i + 1}/${targetEntries.length}] ${titleZh} (${mins} | ${recordedAt || 'no-date'})`
    );

    items.push({
      include: prev?.include ?? true,
      sort_order: items.length,
      external_source_key: externalSourceKey,
      youtube_id: videoId,
      youtube_url: `https://www.youtube.com/watch?v=${videoId}`,
      title_zh: titleZh,
      title_en: prev?.title_en ?? null,
      description_zh: descriptionZh,
      description_en: prev?.description_en ?? null,
      author_speaker_zh: prev?.author_speaker_zh ?? args.speakerZh,
      author_speaker_en: prev?.author_speaker_en ?? args.speakerEn,
      duration_seconds: durationSeconds,
      recorded_at: recordedAt,
      thumbnail_url: thumbnailUrl,
      language,
      upload_date: entry.upload_date || null,
      channel_name: entry.channel || entry.uploader || rawPlaylist.channel || rawPlaylist.uploader || null,
      slug: prev?.slug ?? null,
      status: prev?.status || 'published',
      tag_slugs: prev?.tag_slugs || [args.tag],
    });
  }

  const manifestObj = {
    generated_at: new Date().toISOString(),
    source_playlist_url: args.playlistUrl,
    note: 'Review titles, recorded_at dates, speaker fields, and tag_slugs before running --commit. Use --reparse after editing s2hk-glossary.json.',
    collection: {
      include: prevCollection?.include ?? true,
      external_source_key: `youtube_playlist:${playlistId}`,
      collection_type: 'video_playlist',
      title_zh: prevCollection?.title_zh || playlistTitleZh,
      title_en: prevCollection?.title_en ?? null,
      description_zh: isOfflineReparse ? null : prevCollection?.description_zh ?? null,
      description_en: prevCollection?.description_en ?? null,
      slug: prevCollection?.slug ?? null,
      status: prevCollection?.status || 'published',
      tag_slugs: prevCollection?.tag_slugs || [args.tag],
    },
    items,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifestObj, null, 2), 'utf8');

  console.log(`\nPrepared ${items.length} videos (${unavailableCount} skipped unavailable).`);
  console.log(`  Cached JSON: ${cacheFile}`);
  console.log(`  Manifest:    ${manifestPath}`);
  console.log('\nReview the manifest, then commit with:');
  console.log(
    `  node --env-file=.env.local scripts/ingest/import-youtube.mjs --commit --manifest "${manifestPath}"`
  );
}

function extFromContentType(contentType, url) {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('png')) return { ext: '.png', mime: 'image/png' };
  if (ct.includes('webp')) return { ext: '.webp', mime: 'image/webp' };
  if (/\.png(\?|$)/i.test(url)) return { ext: '.png', mime: 'image/png' };
  if (/\.webp(\?|$)/i.test(url)) return { ext: '.webp', mime: 'image/webp' };
  return { ext: '.jpg', mime: 'image/jpeg' };
}

async function mirrorThumbnailToR2AndAssets(supabase, r2, { thumbnailUrl, videoId, altTextZh, forceUpload }) {
  const res = await fetch(thumbnailUrl, {
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!res.ok) {
    throw new Error(`Failed downloading thumbnail (${res.status}): ${thumbnailUrl}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  const { ext, mime } = extFromContentType(res.headers.get('content-type'), thumbnailUrl);
  const s3Key = `resources/youtube/thumbs/${videoId}${ext}`;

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

  return { asset, fileUrl: upload.fileUrl, skippedUpload: upload.skippedUpload };
}

async function runCommit(args) {
  if (!args.manifest || !fs.existsSync(args.manifest)) {
    throw new Error('Please pass a valid manifest file via --manifest "/path/to/youtube-*.manifest.json"');
  }

  const parsed = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
  const items = (parsed.items || []).filter((item) => item.include !== false);

  if (items.length === 0) {
    console.log('No items marked include: true. Nothing to commit.');
    return;
  }

  for (const item of items) {
    if (!item.youtube_id || !item.youtube_url) {
      throw new Error(`Missing youtube_id/youtube_url on ${item.external_source_key}`);
    }
    if (!item.title_zh?.trim()) {
      throw new Error(`Missing title_zh on ${item.external_source_key}`);
    }
  }

  const supabase = getAdminSupabase();
  const shouldMirrorCovers = !args.skipCovers && items.some((it) => Boolean(it.thumbnail_url));
  const r2 = shouldMirrorCovers ? getPublicR2() : null;

  const playlistId =
    parsed.collection?.external_source_key?.replace(/^youtube_playlist:/, '') || null;

  // 1. Upsert video_playlist collection
  let collectionId = null;
  if (parsed.collection && parsed.collection.include !== false) {
    const col = parsed.collection;
    const { record: savedCol, action: colAction } = await upsertByColumn(
      supabase,
      'collections',
      'external_source_key',
      col.external_source_key,
      {
        collection_type: col.collection_type || 'video_playlist',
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

  // 2. Upsert each YouTube video as a resource
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let coverAssetId = null;
    let thumbNote = 'no thumb';

    if (item.thumbnail_url && r2) {
      const mirrored = await mirrorThumbnailToR2AndAssets(supabase, r2, {
        thumbnailUrl: item.thumbnail_url,
        videoId: item.youtube_id,
        altTextZh: `${item.title_zh} 縮圖`,
        forceUpload: args.forceUpload,
      });
      coverAssetId = mirrored.asset.id;
      thumbNote = mirrored.skippedUpload ? 'R2 cached' : 'R2 uploaded';
    }

    const mediaMeta = {
      youtube_id: item.youtube_id,
      playlist_id: playlistId,
      channel_name: item.channel_name || null,
      upload_date: item.upload_date || null,
      language: item.language || null,
      thumbnail_url: item.thumbnail_url || null,
    };

    const { record: resRow, action } = await upsertByColumn(
      supabase,
      'resources',
      'external_source_key',
      item.external_source_key,
      {
        source_type: 'youtube',
        target_asset_id: null,
        target_page_id: null,
        external_url: item.youtube_url,
        title_zh: item.title_zh.trim(),
        title_en: item.title_en?.trim() || null,
        description_zh: item.description_zh?.trim() || null,
        description_en: item.description_en?.trim() || null,
        author_speaker_zh: item.author_speaker_zh?.trim() || null,
        author_speaker_en: item.author_speaker_en?.trim() || null,
        cover_asset_id: coverAssetId,
        duration_seconds: item.duration_seconds ?? null,
        recorded_at: item.recorded_at || null,
        media_meta: mediaMeta,
        is_featured: false,
        slug: item.slug?.trim() || null,
        status: item.status || 'published',
        updated_at: new Date().toISOString(),
      }
    );

    if (item.tag_slugs?.length) {
      await attachTagsBySlug(supabase, {
        taggableId: resRow.id,
        taggableType: 'resource',
        tagSlugs: item.tag_slugs,
      });
    }

    if (collectionId) {
      await upsertCollectionItem(supabase, {
        collectionId,
        resourceId: resRow.id,
        sortOrder: item.sort_order ?? i,
      });
    }

    console.log(
      `  [${i + 1}/${items.length}] [${action.toUpperCase()}] ${resRow.title_zh} (${resRow.short_id} | ${thumbNote})`
    );
  }

  console.log('\nYouTube playlist committed successfully.');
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
      '  node --env-file=.env.local scripts/ingest/import-youtube.mjs --prepare --playlist "<url>" [--tag dhamma-discourse] [--limit 5] [--refetch] [--flat] [--skip-covers]'
    );
    console.log(
      '  node --env-file=.env.local scripts/ingest/import-youtube.mjs --reparse --playlist "<url>" [--tag dhamma-discourse]'
    );
    console.log(
      '  node --env-file=.env.local scripts/ingest/import-youtube.mjs --commit --manifest "<manifest.json>" [--skip-covers] [--force-upload]'
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nError:', err.message);
  process.exit(1);
});