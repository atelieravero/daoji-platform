// scripts/ingest/import-audio.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  getAdminSupabase,
  getPublicR2,
  uploadFileToPublicR2,
  upsertByColumn,
  upsertCollectionItem,
  attachTagsBySlug,
} from './_shared.mjs';
import { createS2HKConverter } from './_s2hk.mjs';

const AUDIO_EXTENSIONS = new Set(['.mp3', '.m4a', '.wav', '.flac', '.aac', '.ogg']);

const SPEAKER_EN_MAP = {
  阿贊耀: 'Ajahn Yiu',
  阿贊甘哈: 'Ajahn Ganha',
};

function parseArgs(argv) {
  const args = {
    mode: null,
    dir: null,
    manifest: null,
    slug: null,
    title: null,
    tag: 'dhamma-discourse',
    speakerZh: '阿贊耀',
    speakerEn: 'Ajahn Yiu',
    lang: null,
    bitrate: 96,
    noTranscode: false,
    forceUpload: false,
    limit: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--prepare') args.mode = 'prepare';
    else if (token === '--reparse') args.mode = 'reparse';
    else if (token === '--commit') args.mode = 'commit';
    else if (token === '--no-transcode') args.noTranscode = true;
    else if (token === '--force-upload') args.forceUpload = true;
    else if (token === '--dir' && argv[i + 1]) args.dir = path.resolve(argv[++i]);
    else if (token === '--manifest' && argv[i + 1]) args.manifest = path.resolve(argv[++i]);
    else if (token === '--slug' && argv[i + 1]) args.slug = argv[++i].trim();
    else if (token === '--title' && argv[i + 1]) args.title = argv[++i].trim();
    else if (token === '--tag' && argv[i + 1]) args.tag = argv[++i].trim();
    else if (token === '--speaker-zh' && argv[i + 1]) args.speakerZh = argv[++i].trim();
    else if (token === '--speaker-en' && argv[i + 1]) args.speakerEn = argv[++i].trim();
    else if (token === '--lang' && argv[i + 1]) args.lang = argv[++i].trim();
    else if (token === '--bitrate' && argv[i + 1]) args.bitrate = Number(argv[++i]) || 96;
    else if (token === '--limit' && argv[i + 1]) args.limit = Number(argv[++i]) || null;
  }
  return args;
}

function shortHash(str, len = 8) {
  return crypto.createHash('sha1').update(String(str)).digest('hex').slice(0, len);
}

function toAsciiSlug(raw, fallbackPrefix = 'audio') {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (cleaned.length >= 3) return cleaned;
  return `${fallbackPrefix}-${shortHash(raw || Date.now(), 8)}`;
}

function detectLanguageHint(text) {
  const s = String(text || '');
  if (/普通話|國語|Mandarin/i.test(s)) return 'mandarin';
  if (/粵語|廣東話|Cantonese/i.test(s)) return 'cantonese';
  if (/英語|英文|English/i.test(s)) return 'english';
  return null;
}

function extractDateString(text) {
  const s = String(text || '');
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

function parseAudioFilename(fileName, toTrad, defaults) {
  const stem = path.basename(fileName, path.extname(fileName)).trim();
  const parts = stem
    .split(/\s*\+\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  let recordedAt = extractDateString(stem);
  let speakerZh = defaults.speakerZh;
  let topicRaw = stem;

  // Regular pattern: YYYY年MM月DD日+阿赞耀+禅修课-开示
  if (parts.length >= 3 && extractDateString(parts[0])) {
    recordedAt = extractDateString(parts[0]);
    speakerZh = toTrad(parts[1]);
    topicRaw = parts.slice(2).join(' - ');
  } else if (parts.length === 2 && extractDateString(parts[0])) {
    recordedAt = extractDateString(parts[0]);
    topicRaw = parts[1];
  } else if (recordedAt) {
    topicRaw = stem
      .replace(/(20\d{2})[年.\-/](\d{1,2})[月.\-/](\d{1,2})日?/, '')
      .replace(/^[\s+\-_｜|]+/, '')
      .trim();
  }

  const topicZh = toTrad(topicRaw)
    .replace(/\s*[-–—－]\s*/g, ' - ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const titleZh = recordedAt && topicZh
    ? `${recordedAt} ${topicZh}`
    : topicZh || toTrad(stem);

  const speakerEn =
    SPEAKER_EN_MAP[speakerZh] ||
    (speakerZh === defaults.speakerZh ? defaults.speakerEn : null);

  return {
    titleZh,
    topicZh,
    recordedAt,
    speakerZh,
    speakerEn,
  };
}

function probeAudio(filePath) {
  try {
    const out = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-show_entries',
        'format=duration,bit_rate,size:stream=codec_name,channels,sample_rate',
        '-of',
        'json',
        filePath,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const parsed = JSON.parse(out);
    const stream = parsed.streams?.[0] || {};
    const fmt = parsed.format || {};
    return {
      duration_seconds: fmt.duration ? Math.round(Number(fmt.duration)) : null,
      bitrate_kbps: fmt.bit_rate ? Math.round(Number(fmt.bit_rate) / 1000) : null,
      channels: stream.channels ? Number(stream.channels) : null,
      sample_rate: stream.sample_rate ? Number(stream.sample_rate) : null,
      codec: stream.codec_name || null,
      size_bytes: fmt.size ? Number(fmt.size) : fs.statSync(filePath).size,
    };
  } catch (err) {
    if (err.code === 'ENOENT') {
      throw new Error('ffprobe/ffmpeg is not installed. Run `brew install ffmpeg` and retry.');
    }
    throw new Error(`ffprobe failed on ${path.basename(filePath)}: ${err.stderr?.toString()?.trim() || err.message}`);
  }
}

function transcodeToMonoMp3(inputPath, outputPath, bitrateKbps = 96) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const tmpPath = `${outputPath}.tmp.mp3`;
  try {
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        inputPath,
        '-vn',
        '-ac',
        '1',
        '-ar',
        '44100',
        '-c:a',
        'libmp3lame',
        '-b:a',
        `${bitrateKbps}k`,
        '-map_metadata',
        '-1',
        tmpPath,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    fs.renameSync(tmpPath, outputPath);
  } catch (err) {
    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    if (err.code === 'ENOENT') {
      throw new Error('ffmpeg is not installed. Run `brew install ffmpeg` and retry.');
    }
    throw new Error(`ffmpeg failed on ${path.basename(inputPath)}: ${err.stderr?.toString()?.trim() || err.message}`);
  }
}

function formatDuration(sec) {
  if (!Number.isFinite(sec)) return 'n/a';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}m${String(s).padStart(2, '0')}s` : `${m}m${String(s).padStart(2, '0')}s`;
}

function runPrepareOrReparse(args) {
  const isReparse = args.mode === 'reparse';

  if (!args.dir || !fs.existsSync(args.dir) || !fs.statSync(args.dir).isDirectory()) {
    throw new Error('Please pass a valid local folder via --dir "/path/to/mp3-folder"');
  }

  const toTrad = createS2HKConverter();
  const folderName = path.basename(args.dir);
  const collectionSlug = args.slug ? toAsciiSlug(args.slug) : toAsciiSlug(folderName, 'audio');
  const collectionTitleZh = args.title ? toTrad(args.title) : toTrad(folderName);

  const manifestPath =
    args.manifest || path.resolve(`scripts/ingest/manifests/audio-${collectionSlug}.manifest.json`);
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });

  const prevByKey = new Map();
  let prevCollection = null;
  if (fs.existsSync(manifestPath)) {
    const prev = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    prevCollection = prev.collection || null;
    for (const item of prev.items || []) {
      prevByKey.set(item.external_source_key, item);
    }
  }

  const files = fs
    .readdirSync(args.dir)
    .filter((f) => !f.startsWith('.') && AUDIO_EXTENSIONS.has(path.extname(f).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN', { numeric: true }));

  if (files.length === 0) {
    throw new Error(`No audio files found in ${args.dir}`);
  }

  const targetFiles = args.limit ? files.slice(0, args.limit) : files;
  const defaultLang = args.lang || detectLanguageHint(collectionTitleZh);

  console.log(`Scanning "${args.dir}" (${targetFiles.length} audio files)...\n`);

  const items = [];
  for (let i = 0; i < targetFiles.length; i++) {
    const fileName = targetFiles[i];
    const localPath = path.join(args.dir, fileName);
    const parsedName = parseAudioFilename(fileName, toTrad, {
      speakerZh: args.speakerZh,
      speakerEn: args.speakerEn,
    });

    const fileHash = shortHash(fileName, 8);
    const datePrefix = parsedName.recordedAt || `track-${String(i + 1).padStart(3, '0')}`;
    const externalSourceKey = `audio:${collectionSlug}:${datePrefix}-${fileHash}`;
    const defaultS3Key = `audio/${collectionSlug}/${datePrefix}-${fileHash}.mp3`;
    const prev = prevByKey.get(externalSourceKey);

    const probe =
      isReparse && prev?.source_probe ? prev.source_probe : probeAudio(localPath);

    const titleZh = isReparse ? parsedName.titleZh : prev?.title_zh || parsedName.titleZh;
    const speakerZh = isReparse
      ? parsedName.speakerZh
      : prev?.author_speaker_zh ?? parsedName.speakerZh;
    const speakerEn = isReparse
      ? parsedName.speakerEn
      : prev?.author_speaker_en ?? parsedName.speakerEn;
    const recordedAt = isReparse
      ? parsedName.recordedAt
      : prev?.recorded_at ?? parsedName.recordedAt;
    const language = args.lang || detectLanguageHint(fileName) || prev?.language || defaultLang;

    console.log(
      `  [${i + 1}/${targetFiles.length}] ${titleZh} (${formatDuration(probe.duration_seconds)} | ${probe.bitrate_kbps || '?'}kbps ${probe.channels || '?'}ch)`
    );

    items.push({
      include: prev?.include ?? true,
      sort_order: i,
      external_source_key: externalSourceKey,
      local_path: localPath,
      original_filename: fileName,
      s3_key: prev?.s3_key || defaultS3Key,
      title_zh: titleZh,
      title_en: prev?.title_en ?? null,
      description_zh: isReparse ? null : prev?.description_zh ?? null,
      description_en: prev?.description_en ?? null,
      author_speaker_zh: speakerZh,
      author_speaker_en: speakerEn,
      duration_seconds: probe.duration_seconds,
      recorded_at: recordedAt,
      language,
      source_probe: probe,
      slug: prev?.slug ?? null,
      status: prev?.status || 'published',
      tag_slugs: prev?.tag_slugs || [args.tag],
    });
  }

  const manifestObj = {
    generated_at: new Date().toISOString(),
    source_dir: args.dir,
    transcode_profile: {
      enabled: !args.noTranscode,
      codec: 'mp3',
      bitrate_kbps: args.bitrate,
      channels: 1,
      sample_rate: 44100,
    },
    note: 'Review collection title/slug, track titles, recorded_at, and s3_key before running --commit.',
    collection: {
      include: prevCollection?.include ?? true,
      external_source_key: `audio_playlist:${collectionSlug}`,
      collection_type: 'audio_playlist',
      title_zh: prevCollection?.title_zh || collectionTitleZh,
      title_en: prevCollection?.title_en ?? null,
      description_zh: isReparse ? null : prevCollection?.description_zh ?? null,
      description_en: prevCollection?.description_en ?? null,
      slug: prevCollection?.slug || collectionSlug,
      status: prevCollection?.status || 'published',
      tag_slugs: prevCollection?.tag_slugs || [args.tag],
    },
    items,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifestObj, null, 2), 'utf8');

  console.log(`\nPrepared ${items.length} audio tracks.`);
  console.log(`  Manifest: ${manifestPath}`);
  console.log('\nReview the manifest, then commit with:');
  console.log(
    `  node --env-file=.env.local scripts/ingest/import-audio.mjs --commit --manifest "${manifestPath}"`
  );
}

async function runCommit(args) {
  if (!args.manifest || !fs.existsSync(args.manifest)) {
    throw new Error('Please pass a valid manifest file via --manifest "/path/to/audio-*.manifest.json"');
  }

  const parsed = JSON.parse(fs.readFileSync(args.manifest, 'utf8'));
  const items = (parsed.items || []).filter((item) => item.include !== false);

  if (items.length === 0) {
    console.log('No items marked include: true. Nothing to commit.');
    return;
  }

  for (const item of items) {
    if (!item.local_path || !fs.existsSync(item.local_path)) {
      throw new Error(`Missing local audio file: ${item.local_path}`);
    }
    if (!item.title_zh?.trim()) {
      throw new Error(`Missing title_zh on ${item.external_source_key}`);
    }
    if (!item.s3_key?.trim()) {
      throw new Error(`Missing s3_key on ${item.external_source_key}`);
    }
  }

  const shouldTranscode =
    !args.noTranscode && parsed.transcode_profile?.enabled !== false;
  const targetBitrate = args.bitrate || parsed.transcode_profile?.bitrate_kbps || 96;
  const collectionKeySuffix = (
    parsed.collection?.slug ||
    parsed.collection?.external_source_key?.replace(/^audio_playlist:/, '') ||
    'default'
  ).replace(/[^a-zA-Z0-9_-]/g, '_');
  const transcodeCacheDir = path.resolve(
    `scripts/ingest/staging/audio/${collectionKeySuffix}/transcoded`
  );

  const supabase = getAdminSupabase();
  const r2 = getPublicR2();

  // 1. Upsert audio_playlist collection
  let collectionId = null;
  if (parsed.collection && parsed.collection.include !== false) {
    const col = parsed.collection;
    const { record: savedCol, action: colAction } = await upsertByColumn(
      supabase,
      'collections',
      'external_source_key',
      col.external_source_key,
      {
        collection_type: col.collection_type || 'audio_playlist',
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

  // 2. Transcode (cached), upload to R2, and upsert assets + resources
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let uploadPath = item.local_path;
    let transcodeNote = 'original';

    if (shouldTranscode) {
      const cachedFile = path.join(transcodeCacheDir, path.basename(item.s3_key));
      const srcMtime = fs.statSync(item.local_path).mtimeMs;
      const hasFreshCache =
        fs.existsSync(cachedFile) && fs.statSync(cachedFile).mtimeMs >= srcMtime;

      if (!hasFreshCache || args.forceUpload) {
        process.stdout.write(
          `  [${i + 1}/${items.length}] Transcoding "${item.title_zh}" -> ${targetBitrate}kbps mono...`
        );
        transcodeToMonoMp3(item.local_path, cachedFile, targetBitrate);
        console.log(' done');
        transcodeNote = `${targetBitrate}k mono`;
      } else {
        transcodeNote = `${targetBitrate}k cached`;
      }
      uploadPath = cachedFile;
    }

    const finalProbe = probeAudio(uploadPath);
    const fileSizeBytes = fs.statSync(uploadPath).size;

    const upload = await uploadFileToPublicR2(r2, {
      localPath: uploadPath,
      s3Key: item.s3_key,
      contentType: 'audio/mpeg',
      force: args.forceUpload,
    });

    const { record: asset } = await upsertByColumn(
      supabase,
      'assets',
      's3_key',
      item.s3_key,
      {
        file_url: upload.fileUrl,
        file_name: path.basename(item.s3_key),
        mime_type: 'audio/mpeg',
        file_size_bytes: fileSizeBytes,
        alt_text_zh: item.title_zh.trim(),
        is_system: false,
      }
    );

    const mediaMeta = {
      format: 'mp3',
      bitrate_kbps: finalProbe.bitrate_kbps || targetBitrate,
      channels: finalProbe.channels || 1,
      sample_rate: finalProbe.sample_rate || 44100,
      file_size_bytes: fileSizeBytes,
      language: item.language || null,
      original_filename: item.original_filename || path.basename(item.local_path),
    };

    const { record: resRow, action } = await upsertByColumn(
      supabase,
      'resources',
      'external_source_key',
      item.external_source_key,
      {
        source_type: 'asset',
        target_asset_id: asset.id,
        target_page_id: null,
        external_url: null,
        title_zh: item.title_zh.trim(),
        title_en: item.title_en?.trim() || null,
        description_zh: item.description_zh?.trim() || null,
        description_en: item.description_en?.trim() || null,
        author_speaker_zh: item.author_speaker_zh?.trim() || null,
        author_speaker_en: item.author_speaker_en?.trim() || null,
        cover_asset_id: null,
        duration_seconds: finalProbe.duration_seconds ?? item.duration_seconds ?? null,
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

    const r2Note = upload.skippedUpload ? 'R2 cached' : 'R2 uploaded';
    const sizeMb = (fileSizeBytes / (1024 * 1024)).toFixed(1);
    console.log(
      `  [${i + 1}/${items.length}] [${action.toUpperCase()}] ${resRow.title_zh} (${sizeMb} MB | ${transcodeNote} | ${r2Note}) -> ${upload.fileUrl}`
    );
  }

  console.log('\nAudio playlist committed successfully.');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.mode === 'prepare' || args.mode === 'reparse') {
    runPrepareOrReparse(args);
  } else if (args.mode === 'commit') {
    await runCommit(args);
  } else {
    console.log('Usage:');
    console.log(
      '  node --env-file=.env.local scripts/ingest/import-audio.mjs --prepare --dir "/path/to/folder" --slug "2026-meditation-class" --title "2026 阿贊耀禪修課開示" [--tag dhamma-discourse] [--lang mandarin] [--limit 3]'
    );
    console.log(
      '  node --env-file=.env.local scripts/ingest/import-audio.mjs --reparse --dir "/path/to/folder" --slug "2026-meditation-class"'
    );
    console.log(
      '  node --env-file=.env.local scripts/ingest/import-audio.mjs --commit --manifest "<manifest.json>" [--no-transcode] [--bitrate 96] [--force-upload]'
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nError:', err.message);
  process.exit(1);
});