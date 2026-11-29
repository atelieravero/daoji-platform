// scripts/ingest/import-ebooks.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  getAdminSupabase,
  getPublicR2,
  uploadFileToPublicR2,
  upsertByColumn,
  attachTagsBySlug,
  sanitizeAsciiSlug,
} from './_shared.mjs';

const DEFAULT_MANIFEST = path.resolve('scripts/ingest/manifests/ebooks.manifest.json');
const COVER_STAGING_DIR = path.resolve('scripts/ingest/staging/ebook-covers');

function parseArgs(argv) {
  const args = { mode: null, dir: null, manifest: DEFAULT_MANIFEST, forceUpload: false };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--prepare') args.mode = 'prepare';
    else if (token === '--commit') args.mode = 'commit';
    else if (token === '--force-upload') args.forceUpload = true;
    else if (token === '--dir' && argv[i + 1]) args.dir = path.resolve(argv[++i]);
    else if (token === '--manifest' && argv[i + 1]) args.manifest = path.resolve(argv[++i]);
  }
  return args;
}

function getImageDimensions(imagePath) {
  try {
    const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', imagePath], {
      encoding: 'utf8',
    });
    const w = Number(out.match(/pixelWidth:\s*(\d+)/)?.[1]) || null;
    const h = Number(out.match(/pixelHeight:\s*(\d+)/)?.[1]) || null;
    return { width: w, height: h };
  } catch {
    return { width: null, height: null };
  }
}

function findSidecarCover(pdfPath) {
  const dir = path.dirname(pdfPath);
  const base = path.basename(pdfPath, path.extname(pdfPath));
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp']) {
    const candidate = path.join(dir, `${base}${ext}`);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Extracts Page 1 of a PDF into a clean JPEG cover using built-in macOS tools (qlmanage + sips).
 */
function extractPdfCoverMacOS(pdfPath, slug) {
  fs.mkdirSync(COVER_STAGING_DIR, { recursive: true });
  const targetJpg = path.join(COVER_STAGING_DIR, `${slug}.jpg`);

  try {
    execFileSync('qlmanage', ['-t', '-s', '1200', '-o', COVER_STAGING_DIR, pdfPath], {
      stdio: 'ignore',
    });
    const generatedPng = path.join(COVER_STAGING_DIR, `${path.basename(pdfPath)}.png`);
    if (!fs.existsSync(generatedPng)) return null;

    execFileSync(
      'sips',
      ['-s', 'format', 'jpeg', '-s', 'formatOptions', '85', generatedPng, '--out', targetJpg],
      { stdio: 'ignore' }
    );
    fs.unlinkSync(generatedPng);
    return fs.existsSync(targetJpg) ? targetJpg : null;
  } catch {
    return null;
  }
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

async function runPrepare({ dir, manifest }) {
  if (!dir || !fs.existsSync(dir)) {
    throw new Error('Please pass a valid local PDF folder via --dir "/path/to/pdfs"');
  }

  const pdfFiles = fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.pdf') && !f.startsWith('.'))
    .sort((a, b) => a.localeCompare(b, 'zh-Hant', { numeric: true }));

  if (pdfFiles.length === 0) {
    throw new Error(`No .pdf files found in ${dir}`);
  }

  // Preserve any edits from an existing manifest matched by pdf_file
  const existingByFile = new Map();
  if (fs.existsSync(manifest)) {
    const prev = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    for (const item of prev.items || []) {
      existingByFile.set(item.pdf_file, item);
    }
  }

  const items = [];
  for (let idx = 0; idx < pdfFiles.length; idx++) {
    const fileName = pdfFiles[idx];
    const pdfPath = path.join(dir, fileName);
    const stat = fs.statSync(pdfPath);
    const baseTitle = path.basename(fileName, path.extname(fileName)).trim();
    const fallbackSlug = `ebook-${String(idx + 1).padStart(2, '0')}`;
    const prev = existingByFile.get(pdfPath);

    const slug = prev?.slug || sanitizeAsciiSlug(baseTitle, fallbackSlug);
    const externalSourceKey = prev?.external_source_key || `book:${slug}`;

    let coverPath = prev?.cover_file && fs.existsSync(prev.cover_file) ? prev.cover_file : null;
    if (!coverPath) {
      coverPath = findSidecarCover(pdfPath) || extractPdfCoverMacOS(pdfPath, slug);
    }

    items.push({
      include: prev?.include ?? true,
      external_source_key: externalSourceKey,
      slug,
      pdf_file: pdfPath,
      pdf_size_mb: Number((stat.size / (1024 * 1024)).toFixed(2)),
      cover_file: coverPath,
      title_zh: prev?.title_zh || baseTitle,
      title_en: prev?.title_en ?? null,
      author_speaker_zh: prev?.author_speaker_zh || '阿贊耀',
      author_speaker_en: prev?.author_speaker_en || 'Ajahn Yiu',
      description_zh: prev?.description_zh ?? null,
      description_en: prev?.description_en ?? null,
      recorded_at: prev?.recorded_at ?? null,
      readmoo_url: prev?.readmoo_url ?? null,
      is_featured: prev?.is_featured ?? false,
      status: prev?.status || 'published',
      tag_slugs: prev?.tag_slugs || ['ebooks'],
    });

    console.log(
      `  [${idx + 1}/${pdfFiles.length}] ${fileName} (${(stat.size / 1024 / 1024).toFixed(1)} MB) -> slug="${slug}" | cover=${coverPath ? path.basename(coverPath) : 'NONE'}`
    );
  }

  fs.mkdirSync(path.dirname(manifest), { recursive: true });
  fs.writeFileSync(
    manifest,
    JSON.stringify(
      {
        generated_at: new Date().toISOString(),
        source_dir: dir,
        note: 'Review slugs, titles, descriptions, readmoo_url, and cover_file before running --commit.',
        items,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log(`\nManifest written to:\n  ${manifest}`);
  console.log('Review & edit the JSON file, then run with --commit.');
}

async function runCommit({ manifest, forceUpload }) {
  if (!fs.existsSync(manifest)) {
    throw new Error(`Manifest not found: ${manifest}. Run --prepare first.`);
  }

  const parsed = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const items = (parsed.items || []).filter((item) => item.include !== false);

  if (items.length === 0) {
    console.log('No items marked with include: true. Nothing to commit.');
    return;
  }

  // Pre-flight validation before touching R2 or DB
  const seenSlugs = new Set();
  const seenKeys = new Set();
  for (const item of items) {
    if (!item.slug || !/^[a-z0-9\-_.~+%]+$/.test(item.slug)) {
      throw new Error(`Invalid slug "${item.slug}" on "${item.title_zh}". Use lowercase ASCII slug.`);
    }
    if (seenSlugs.has(item.slug)) throw new Error(`Duplicate slug in manifest: "${item.slug}"`);
    seenSlugs.add(item.slug);

    if (!item.external_source_key) {
      throw new Error(`Missing external_source_key on "${item.title_zh}"`);
    }
    if (seenKeys.has(item.external_source_key)) {
      throw new Error(`Duplicate external_source_key in manifest: "${item.external_source_key}"`);
    }
    seenKeys.add(item.external_source_key);

    if (!fs.existsSync(item.pdf_file)) {
      throw new Error(`PDF file not found: ${item.pdf_file}`);
    }
    if (item.cover_file && !fs.existsSync(item.cover_file)) {
      throw new Error(`Cover file not found: ${item.cover_file}`);
    }
  }

  const supabase = getAdminSupabase();
  const r2 = getPublicR2();

  console.log(`Committing ${items.length} PDF ebooks to R2 (${r2.bucket}) & Supabase...\n`);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const pdfStat = fs.statSync(item.pdf_file);
    const pdfS3Key = `books/${item.slug}.pdf`;

    // 1. Upload & upsert PDF asset
    const pdfUpload = await uploadFileToPublicR2(r2, {
      localPath: item.pdf_file,
      s3Key: pdfS3Key,
      contentType: 'application/pdf',
      force: forceUpload,
    });

    const { record: pdfAsset } = await upsertByColumn(supabase, 'assets', 's3_key', pdfS3Key, {
      file_url: pdfUpload.fileUrl,
      file_name: path.basename(item.pdf_file),
      mime_type: 'application/pdf',
      file_size_bytes: pdfStat.size,
      alt_text_zh: item.title_zh,
      alt_text_en: item.title_en || null,
      is_system: false,
    });

    // 2. Upload & upsert optional cover image asset
    let coverAssetId = null;
    if (item.cover_file) {
      const coverStat = fs.statSync(item.cover_file);
      const coverExt = path.extname(item.cover_file).toLowerCase() || '.jpg';
      const coverS3Key = `books/covers/${item.slug}${coverExt}`;
      const coverMime = getMimeType(item.cover_file);
      const dims = getImageDimensions(item.cover_file);

      const coverUpload = await uploadFileToPublicR2(r2, {
        localPath: item.cover_file,
        s3Key: coverS3Key,
        contentType: coverMime,
        force: forceUpload,
      });

      const { record: coverAsset } = await upsertByColumn(
        supabase,
        'assets',
        's3_key',
        coverS3Key,
        {
          file_url: coverUpload.fileUrl,
          file_name: `${item.slug}-cover${coverExt}`,
          mime_type: coverMime,
          file_size_bytes: coverStat.size,
          width: dims.width,
          height: dims.height,
          alt_text_zh: `${item.title_zh} 封面`,
          alt_text_en: item.title_en ? `${item.title_en} Cover` : null,
          is_system: false,
        }
      );
      coverAssetId = coverAsset.id;
    }

    // 3. Upsert resource record
    const mediaMeta = {};
    if (item.readmoo_url) mediaMeta.readmoo_url = item.readmoo_url;

    const { record: resource, action } = await upsertByColumn(
      supabase,
      'resources',
      'external_source_key',
      item.external_source_key,
      {
        slug: item.slug,
        source_type: 'asset',
        target_asset_id: pdfAsset.id,
        cover_asset_id: coverAssetId,
        title_zh: item.title_zh.trim(),
        title_en: item.title_en?.trim() || null,
        description_zh: item.description_zh?.trim() || null,
        description_en: item.description_en?.trim() || null,
        author_speaker_zh: item.author_speaker_zh?.trim() || null,
        author_speaker_en: item.author_speaker_en?.trim() || null,
        recorded_at: item.recorded_at || null,
        media_meta: mediaMeta,
        is_featured: Boolean(item.is_featured),
        status: item.status || 'published',
        updated_at: new Date().toISOString(),
      }
    );

    // 4. Attach pillar tag(s)
    await attachTagsBySlug(supabase, {
      taggableId: resource.id,
      taggableType: 'resource',
      tagSlugs: item.tag_slugs || ['ebooks'],
    });

    console.log(
      `  [${i + 1}/${items.length}] [${action.toUpperCase()}] ${item.title_zh} -> ${pdfUpload.fileUrl} ${
        pdfUpload.skippedUpload ? '(R2 cached)' : '(R2 uploaded)'
      }`
    );
  }

  console.log('\nAll ebooks committed successfully.');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.mode === 'prepare') {
    await runPrepare(args);
  } else if (args.mode === 'commit') {
    await runCommit(args);
  } else {
    console.log('Usage:');
    console.log('  node --env-file=.env.local scripts/ingest/import-ebooks.mjs --prepare --dir "/path/to/pdfs"');
    console.log('  node --env-file=.env.local scripts/ingest/import-ebooks.mjs --commit [--force-upload]');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nError:', err.message);
  process.exit(1);
});