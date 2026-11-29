// scripts/ingest/_shared.mjs
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

function requireEnv(names) {
  for (const name of names) {
    if (process.env[name]?.trim()) return process.env[name].trim();
  }
  throw new Error(`Missing required environment variable. Tried: ${names.join(' or ')}`);
}

export function getAdminSupabase() {
  const url = requireEnv(['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL']);
  const serviceKey = requireEnv(['SUPABASE_SERVICE_ROLE_KEY']);
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function getPublicR2() {
  const endpoint = requireEnv(['S3_ENDPOINT']);
  const region = process.env.S3_REGION?.trim() || 'auto';
  const accessKeyId = requireEnv(['S3_ACCESS_KEY']);
  const secretAccessKey = requireEnv(['S3_SECRET_KEY']);
  const bucket = requireEnv(['S3_PUBLIC_BUCKET_NAME']);

  const rawPublicUrl = requireEnv(['NEXT_PUBLIC_CDN_URL', 'S3_PUBLIC_DOMAIN']);
  const publicBaseUrl = (/^https?:\/\//i.test(rawPublicUrl)
    ? rawPublicUrl
    : `https://${rawPublicUrl}`
  ).replace(/\/+$/, '');

  const client = new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
  });

  return { client, bucket, publicBaseUrl };
}

/**
 * Uploads a local file to Public R2. Skips upload if s3Key already exists unless `force` is true.
 */
export async function uploadFileToPublicR2(
  r2,
  { localPath, s3Key, contentType, cacheControl = 'public, max-age=31536000, immutable', force = false }
) {
  const fileUrl = `${r2.publicBaseUrl}/${s3Key}`;

  if (!force) {
    try {
      await r2.client.send(
        new HeadObjectCommand({ Bucket: r2.bucket, Key: s3Key })
      );
      return { fileUrl, skippedUpload: true };
    } catch {
      // Object does not exist yet — proceed to upload
    }
  }

  const body = fs.readFileSync(localPath);
  await r2.client.send(
    new PutObjectCommand({
      Bucket: r2.bucket,
      Key: s3Key,
      Body: body,
      ContentType: contentType,
      CacheControl: cacheControl,
    })
  );

  return { fileUrl, skippedUpload: false };
}

/**
 * Partial-index-safe idempotent upsert (SELECT by unique key -> UPDATE or INSERT).
 */
export async function upsertByColumn(supabase, table, column, keyValue, payload) {
  const { data: existing, error: selectErr } = await supabase
    .from(table)
    .select('id')
    .eq(column, keyValue)
    .maybeSingle();

  if (selectErr) {
    throw new Error(`[${table}] Lookup by ${column}="${keyValue}" failed: ${selectErr.message}`);
  }

  if (existing?.id) {
    const { data, error } = await supabase
      .from(table)
      .update(payload)
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw new Error(`[${table}] Update "${keyValue}" failed: ${error.message}`);
    return { record: data, action: 'updated' };
  }

  const { data, error } = await supabase
    .from(table)
    .insert({ ...payload, [column]: keyValue })
    .select()
    .single();
  if (error) throw new Error(`[${table}] Insert "${keyValue}" failed: ${error.message}`);
  return { record: data, action: 'created' };
}

/**
 * Attaches one or more tag slugs to a taggable record idempotently.
 */
export async function attachTagsBySlug(supabase, { taggableId, taggableType, tagSlugs }) {
  const uniqueSlugs = Array.from(new Set((tagSlugs || []).filter(Boolean)));
  if (uniqueSlugs.length === 0) return;

  const { data: tagRows, error: tagErr } = await supabase
    .from('tags')
    .select('id, slug')
    .in('slug', uniqueSlugs);

  if (tagErr) throw new Error(`[tags] Lookup failed: ${tagErr.message}`);

  const foundSlugs = new Set((tagRows || []).map((t) => t.slug));
  const missing = uniqueSlugs.filter((s) => !foundSlugs.has(s));
  if (missing.length > 0) {
    throw new Error(
      `Missing tag slug(s) in DB: ${missing.join(', ')}. Run scripts/ingest/seed-pillar-tags.mjs first.`
    );
  }

  const rows = tagRows.map((t) => ({
    tag_id: t.id,
    taggable_id: taggableId,
    taggable_type: taggableType,
  }));

  const { error: linkErr } = await supabase
    .from('taggables')
    .upsert(rows, { onConflict: 'tag_id,taggable_id,taggable_type', ignoreDuplicates: true });

  if (linkErr) throw new Error(`[taggables] Upsert failed: ${linkErr.message}`);
}

export function sanitizeAsciiSlug(raw, fallback) {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\-_.~+%]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  // If the source filename is purely Chinese (or only digits), fall back to a clean placeholder
  if (!cleaned || /^\d+$/.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

/**
 * Uploads an in-memory Buffer to Public R2. Skips upload if s3Key already exists unless `force` is true.
 */
export async function uploadBufferToPublicR2(
  r2,
  { buffer, s3Key, contentType, cacheControl = 'public, max-age=31536000, immutable', force = false }
) {
  const fileUrl = `${r2.publicBaseUrl}/${s3Key}`;

  if (!force) {
    try {
      await r2.client.send(
        new HeadObjectCommand({ Bucket: r2.bucket, Key: s3Key })
      );
      return { fileUrl, skippedUpload: true };
    } catch {
      // Proceed to upload
    }
  }

  await r2.client.send(
    new PutObjectCommand({
      Bucket: r2.bucket,
      Key: s3Key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: cacheControl,
    })
  );

  return { fileUrl, skippedUpload: false };
}

/**
 * Partial-index-safe idempotent upsert for collection_items (article_id or resource_id).
 */
export async function upsertCollectionItem(
  supabase,
  { collectionId, articleId = null, resourceId = null, sortOrder = 0 }
) {
  const targetCol = articleId ? 'article_id' : 'resource_id';
  const targetVal = articleId || resourceId;

  const { data: existing, error: selErr } = await supabase
    .from('collection_items')
    .select('id')
    .eq('collection_id', collectionId)
    .eq(targetCol, targetVal)
    .maybeSingle();

  if (selErr) throw new Error(`[collection_items] Lookup failed: ${selErr.message}`);

  if (existing?.id) {
    const { error } = await supabase
      .from('collection_items')
      .update({ sort_order: sortOrder })
      .eq('id', existing.id);
    if (error) throw new Error(`[collection_items] Update failed: ${error.message}`);
    return 'updated';
  }

  const { error } = await supabase.from('collection_items').insert({
    collection_id: collectionId,
    article_id: articleId,
    resource_id: resourceId,
    sort_order: sortOrder,
  });
  if (error) throw new Error(`[collection_items] Insert failed: ${error.message}`);
  return 'created';
}