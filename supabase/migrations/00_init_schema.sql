-- ==============================================================================
-- DAOJI PLATFORM - COMPLETE CONSOLIDATED DATABASE SCHEMA
-- ==============================================================================

-- ==============================================================================
-- 1. EXTENSIONS & UTILITY FUNCTIONS
-- ==============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1.1 Base62 Short ID Generator (nanoid)
CREATE OR REPLACE FUNCTION nanoid(
  size INT DEFAULT 8,
  alphabet TEXT DEFAULT '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
)
RETURNS TEXT AS $$
DECLARE
  id TEXT := '';
  i INT := 0;
  bytes BYTEA;
  alphabet_len INT := length(alphabet);
  mask INT := (2 << cast(floor(ln((alphabet_len - 1)::numeric) / ln(2.0)) as int)) - 1;
  step INT := cast(ceil(1.6 * mask * size / alphabet_len) as int);
BEGIN
  WHILE i < size LOOP
    bytes := gen_random_bytes(step);
    FOR j IN 0..step - 1 LOOP
      DECLARE
        byte_val INT := get_byte(bytes, j) & mask;
      BEGIN
        IF byte_val < alphabet_len THEN
          id := id || substr(alphabet, byte_val + 1, 1);
          i := i + 1;
          IF i = size THEN
            RETURN id;
          END IF;
        END IF;
      END;
    END LOOP;
  END LOOP;
  RETURN id;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- ==============================================================================
-- 2. FOUNDATION & STORAGE TABLES (Assets, Taxonomy)
-- ==============================================================================

-- 2.1 Media Pool (Assets)
CREATE TABLE IF NOT EXISTS assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_url TEXT NOT NULL,
    s3_key TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    width INT,
    height INT,
    alt_text_zh TEXT,
    alt_text_en TEXT,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.2 Taxonomy (Tags)
CREATE TABLE IF NOT EXISTS tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    short_id TEXT NOT NULL UNIQUE DEFAULT nanoid(8),
    slug TEXT,
    name_zh TEXT NOT NULL,
    name_en TEXT,
    is_pillar BOOLEAN NOT NULL DEFAULT FALSE,
    color TEXT NOT NULL DEFAULT '#4F46E5',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.3 Polymorphic Tag Relations (Taggables)
CREATE TABLE IF NOT EXISTS taggables (
    tag_id UUID NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    taggable_id UUID NOT NULL,
    taggable_type TEXT NOT NULL CHECK (taggable_type IN ('event', 'content_page', 'resource', 'asset', 'collection')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tag_id, taggable_id, taggable_type)
);

-- Idempotent check constraint expansion for existing deployments
ALTER TABLE taggables
  DROP CONSTRAINT IF EXISTS taggables_taggable_type_check;

ALTER TABLE taggables
  ADD CONSTRAINT taggables_taggable_type_check
  CHECK (taggable_type IN ('event', 'content_page', 'resource', 'asset', 'collection'));

-- ==============================================================================
-- 3. OPERATIONAL REGISTRIES (Venues, Organizers, Events)
-- ==============================================================================

-- 3.1 Venues Registry
CREATE TABLE IF NOT EXISTS venues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_zh TEXT NOT NULL,
    name_en TEXT,
    address_zh TEXT,
    address_en TEXT,
    google_maps_url TEXT,
    amap_url TEXT,
    transport_guide_zh TEXT,
    transport_guide_en TEXT,
    timezone TEXT NOT NULL DEFAULT 'Asia/Hong_Kong',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.2 Organizers Registry
CREATE TABLE IF NOT EXISTS organizers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_en TEXT NOT NULL,
    name_zh TEXT,
    url TEXT,
    description_zh TEXT,
    description_en TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.3 Operational Events
CREATE TABLE IF NOT EXISTS events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    short_id TEXT NOT NULL UNIQUE DEFAULT nanoid(8),
    code TEXT CHECK (code ~ '^[A-Z0-9]{1,8}$'),
    slug TEXT,
    organizer_id UUID REFERENCES organizers(id) ON DELETE SET NULL,
    title_zh TEXT NOT NULL,
    title_en TEXT,
    summary_zh TEXT,
    summary_en TEXT,
    body_zh TEXT NOT NULL DEFAULT '',
    body_en TEXT,
    languages TEXT[] DEFAULT '{cantonese}',
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'Asia/Hong_Kong',
    is_all_day BOOLEAN NOT NULL DEFAULT FALSE,
    recurrence_rule JSONB,
    blackout_dates DATE[],
    is_in_person BOOLEAN NOT NULL DEFAULT TRUE,
    venue_id UUID REFERENCES venues(id) ON DELETE SET NULL,
    venue_override_zh TEXT,
    venue_override_en TEXT,
    is_livestream BOOLEAN NOT NULL DEFAULT FALSE,
    is_livestream_live BOOLEAN NOT NULL DEFAULT FALSE,
    livestream_config JSONB,
    registration_mode TEXT NOT NULL DEFAULT 'internal_form' CHECK (registration_mode IN ('internal_form', 'external_url', 'not_required')),
    linked_form_id UUID,
    external_url TEXT,
    registration_status TEXT NOT NULL DEFAULT 'upcoming' CHECK (registration_status IN ('upcoming', 'open', 'closed')),
    cta_label_zh TEXT,
    cta_label_en TEXT,
    banner_asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
    banner_original_asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unlisted', 'archived')),
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_standalone BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 4. FORMS & SUBMISSIONS
-- ==============================================================================

-- 4.1 Dynamic Forms
CREATE TABLE IF NOT EXISTS forms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT UNIQUE,
    event_id UUID,
    title TEXT NOT NULL,
    is_followup BOOLEAN NOT NULL DEFAULT FALSE,
    module_scope TEXT NOT NULL DEFAULT 'general' CHECK (module_scope IN ('general', 'lodge')),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
    schema JSONB NOT NULL DEFAULT '{}'::jsonb,
    status_config JSONB NOT NULL DEFAULT '{"enabled": false, "fields": []}'::jsonb,
    lodge_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT forms_event_id_fkey FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL
);

-- Link events.linked_form_id -> forms(id) now that both tables exist
ALTER TABLE events
  DROP CONSTRAINT IF EXISTS events_linked_form_id_fkey;

ALTER TABLE events
  ADD CONSTRAINT events_linked_form_id_fkey
  FOREIGN KEY (linked_form_id) REFERENCES forms(id) ON DELETE SET NULL;

ALTER TABLE forms
  ADD COLUMN IF NOT EXISTS status_config JSONB NOT NULL DEFAULT '{"enabled": false, "fields": []}'::jsonb;

ALTER TABLE forms
  ADD COLUMN IF NOT EXISTS module_scope TEXT NOT NULL DEFAULT 'general';

ALTER TABLE forms
  DROP CONSTRAINT IF EXISTS forms_module_scope_check;

ALTER TABLE forms
  ADD CONSTRAINT forms_module_scope_check
  CHECK (module_scope IN ('general', 'lodge'));

ALTER TABLE forms
  ADD COLUMN IF NOT EXISTS lodge_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 4.2 Form Submissions
CREATE TABLE IF NOT EXISTS submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    form_id UUID NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
    event_id UUID NOT NULL,
    event_code TEXT NOT NULL,
    locale TEXT,
    applicant_token TEXT NOT NULL,
    applicant_seq_num INTEGER,
    applicant_name TEXT,
    applicant_phone_suffix VARCHAR(8),
    response JSONB NOT NULL DEFAULT '{}'::jsonb,
    status_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_test BOOLEAN DEFAULT FALSE,
    is_processed BOOLEAN DEFAULT FALSE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE submissions
  ADD COLUMN IF NOT EXISTS status_data JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ==============================================================================
-- 5. EDITORIAL CONTENT, DHAMMA LIBRARY & CURATED COLLECTIONS
-- ==============================================================================

-- 5.1 Editorial Content Pages, News & Teachings
CREATE TABLE IF NOT EXISTS content_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    short_id TEXT NOT NULL UNIQUE DEFAULT nanoid(8),
    slug TEXT,
    type TEXT NOT NULL DEFAULT 'news' CHECK (type IN ('page', 'news', 'teaching')),
    title_zh TEXT NOT NULL,
    title_en TEXT,
    summary_zh TEXT,
    summary_en TEXT,
    body_zh TEXT NOT NULL DEFAULT '',
    body_en TEXT,
    cover_asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
    cover_original_asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
    is_pinned_in_feed BOOLEAN NOT NULL DEFAULT FALSE,
    is_standalone BOOLEAN NOT NULL DEFAULT FALSE,
    external_source_key TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unlisted', 'archived')),
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent migration for existing content_pages deployments
ALTER TABLE content_pages
  ADD COLUMN IF NOT EXISTS external_source_key TEXT;

ALTER TABLE content_pages
  DROP CONSTRAINT IF EXISTS content_pages_type_check;

UPDATE content_pages
SET type = 'news'
WHERE type = 'post';

ALTER TABLE content_pages
  ALTER COLUMN type SET DEFAULT 'news';

ALTER TABLE content_pages
  ADD CONSTRAINT content_pages_type_check
  CHECK (type IN ('page', 'news', 'teaching'));

-- 5.2 Multi-Event Articles Junction Table
CREATE TABLE IF NOT EXISTS event_articles (
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    article_id UUID NOT NULL REFERENCES content_pages(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (event_id, article_id)
);

-- 5.3 Dhamma Library Resources (Audio, Video, Ebooks, External Links)
CREATE TABLE IF NOT EXISTS resources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    short_id TEXT NOT NULL UNIQUE DEFAULT nanoid(8),
    slug TEXT,
    source_type TEXT NOT NULL CHECK (source_type IN ('asset', 'youtube', 'article', 'external_link')),
    target_asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
    target_page_id UUID REFERENCES content_pages(id) ON DELETE SET NULL,
    external_url TEXT,
    title_zh TEXT NOT NULL,
    title_en TEXT,
    description_zh TEXT,
    description_en TEXT,
    author_speaker_zh TEXT,
    author_speaker_en TEXT,
    cover_asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
    duration_seconds INTEGER,
    recorded_at TIMESTAMPTZ,
    external_source_key TEXT,
    media_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unlisted', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent migration for existing resources deployments
ALTER TABLE resources
  ADD COLUMN IF NOT EXISTS duration_seconds INTEGER;

ALTER TABLE resources
  ADD COLUMN IF NOT EXISTS recorded_at TIMESTAMPTZ;

ALTER TABLE resources
  ADD COLUMN IF NOT EXISTS external_source_key TEXT;

ALTER TABLE resources
  ADD COLUMN IF NOT EXISTS media_meta JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE resources
  DROP CONSTRAINT IF EXISTS resources_status_check;

ALTER TABLE resources
  ADD CONSTRAINT resources_status_check
  CHECK (status IN ('draft', 'published', 'unlisted', 'archived'));

-- 5.4 N:M Edited Article <-> Source Media Pairing
CREATE TABLE IF NOT EXISTS article_resources (
    article_id UUID NOT NULL REFERENCES content_pages(id) ON DELETE CASCADE,
    resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
    relation_type TEXT NOT NULL DEFAULT 'source_audio' CHECK (relation_type IN ('source_audio', 'source_video', 'related')),
    start_seconds INTEGER CHECK (start_seconds IS NULL OR start_seconds >= 0),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (article_id, resource_id)
);

-- Idempotent migration for existing article_resources deployments
ALTER TABLE article_resources
  ADD COLUMN IF NOT EXISTS start_seconds INTEGER
  CHECK (start_seconds IS NULL OR start_seconds >= 0);

-- 5.5 Curated Collections (Audio Playlists, Video Playlists & Article Series)
CREATE TABLE IF NOT EXISTS collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    short_id TEXT NOT NULL UNIQUE DEFAULT nanoid(8),
    slug TEXT,
    collection_type TEXT NOT NULL CHECK (collection_type IN ('audio_playlist', 'video_playlist', 'article_series')),
    title_zh TEXT NOT NULL,
    title_en TEXT,
    description_zh TEXT,
    description_en TEXT,
    cover_asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
    event_id UUID REFERENCES events(id) ON DELETE SET NULL,
    external_source_key TEXT,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unlisted', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5.6 Ordered Collection Membership Items
CREATE TABLE IF NOT EXISTS collection_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    resource_id UUID REFERENCES resources(id) ON DELETE CASCADE,
    article_id UUID REFERENCES content_pages(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT collection_items_target_check
      CHECK (
        (resource_id IS NOT NULL AND article_id IS NULL) OR
        (resource_id IS NULL AND article_id IS NOT NULL)
      )
);

-- ==============================================================================
-- 6. TEAM MEMBERS & AUDIT LOGGING
-- ==============================================================================

-- 6.1 Team Members (RBAC)
CREATE TABLE IF NOT EXISTS team_members (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    display_name TEXT NOT NULL,
    roles TEXT[] NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'suspended')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6.2 System Audit Logs (CDC Ledger)
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name TEXT NOT NULL,
    record_id TEXT NOT NULL,
    record_label TEXT,
    operation TEXT NOT NULL,
    old_values JSONB,
    new_values JSONB,
    actor_id UUID,
    actor_email TEXT NOT NULL DEFAULT 'system',
    actor_name TEXT NOT NULL DEFAULT 'system',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT audit_logs_operation_check 
      CHECK (UPPER(operation) IN ('CREATE', 'UPDATE', 'DELETE', 'PUBLISH', 'ARCHIVE', 'UNLIST'))
);

-- Normalize historical rows in existing deployments
UPDATE audit_logs 
SET operation = 'CREATE' 
WHERE operation = 'INSERT';

-- ==============================================================================
-- 7. PERFORMANCE INDEXES
-- ==============================================================================

-- Assets
CREATE INDEX IF NOT EXISTS idx_assets_mime_type ON assets(mime_type);
CREATE INDEX IF NOT EXISTS idx_assets_created_at ON assets(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assets_is_system ON assets(is_system);

-- Tags & Taggables
CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_slug_unique ON tags(slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tags_short_id ON tags(short_id);
CREATE INDEX IF NOT EXISTS idx_tags_is_pillar ON tags(is_pillar);
CREATE INDEX IF NOT EXISTS idx_taggables_lookup ON taggables(taggable_id, taggable_type);

-- Venues & Organizers
CREATE INDEX IF NOT EXISTS idx_venues_name_zh ON venues(name_zh);
CREATE INDEX IF NOT EXISTS idx_organizers_name_en ON organizers(name_en);

-- Events
CREATE INDEX IF NOT EXISTS idx_events_code ON events(code);
CREATE UNIQUE INDEX IF NOT EXISTS idx_events_slug_unique ON events(slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_events_short_id ON events(short_id);
CREATE INDEX IF NOT EXISTS idx_events_status_dates ON events(status, start_date ASC);
CREATE INDEX IF NOT EXISTS idx_events_organizer ON events(organizer_id);
CREATE INDEX IF NOT EXISTS idx_events_venue ON events(venue_id);
CREATE INDEX IF NOT EXISTS idx_events_linked_form ON events(linked_form_id);
CREATE INDEX IF NOT EXISTS idx_events_banner_original ON events(banner_original_asset_id);
CREATE INDEX IF NOT EXISTS idx_events_is_standalone ON events(is_standalone);
CREATE INDEX IF NOT EXISTS idx_events_is_featured ON events(is_featured);

-- Forms & Submissions
CREATE INDEX IF NOT EXISTS idx_forms_slug ON forms(slug);
CREATE INDEX IF NOT EXISTS idx_forms_event_id ON forms(event_id);
CREATE INDEX IF NOT EXISTS idx_submissions_event_code_token ON submissions(event_code, applicant_token);
CREATE INDEX IF NOT EXISTS idx_submissions_event_code_seq ON submissions(event_code, applicant_seq_num DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_form_date ON submissions(form_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_challenge_lookup ON submissions(event_code, applicant_phone_suffix, applicant_name, is_archived, is_test);

CREATE UNIQUE INDEX IF NOT EXISTS idx_forms_single_lodge
  ON forms (module_scope)
  WHERE module_scope = 'lodge';
CREATE INDEX IF NOT EXISTS idx_submissions_form_token_created
  ON submissions (form_id, applicant_token, created_at DESC)
  WHERE is_archived = FALSE;
CREATE INDEX IF NOT EXISTS idx_submissions_form_anchors
  ON submissions (form_id, applicant_token)
  WHERE applicant_name IS NOT NULL AND is_archived = FALSE;

-- Content Pages, Resources & Collections
CREATE UNIQUE INDEX IF NOT EXISTS idx_content_pages_slug_unique ON content_pages(slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_content_pages_short_id ON content_pages(short_id);
CREATE INDEX IF NOT EXISTS idx_content_pages_feed ON content_pages(status, is_pinned_in_feed, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_pages_type_feed ON content_pages(type, status, is_pinned_in_feed, published_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_content_pages_external_source_key ON content_pages(external_source_key) WHERE external_source_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_content_pages_cover_original ON content_pages(cover_original_asset_id);
CREATE INDEX IF NOT EXISTS idx_content_pages_is_standalone ON content_pages(is_standalone);

CREATE UNIQUE INDEX IF NOT EXISTS idx_resources_slug_unique ON resources(slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_resources_short_id ON resources(short_id);
CREATE INDEX IF NOT EXISTS idx_resources_status_featured ON resources(status, is_featured, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_resources_recorded_at ON resources(recorded_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_resources_external_source_key ON resources(external_source_key) WHERE external_source_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_article_resources_resource ON article_resources(resource_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_collections_slug_unique ON collections(slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_collections_short_id ON collections(short_id);
CREATE INDEX IF NOT EXISTS idx_collections_type_status ON collections(collection_type, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_collections_external_source_key ON collections(external_source_key) WHERE external_source_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_collection_items_order ON collection_items(collection_id, sort_order ASC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_collection_items_unique_resource ON collection_items(collection_id, resource_id) WHERE resource_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_collection_items_unique_article ON collection_items(collection_id, article_id) WHERE article_id IS NOT NULL;

-- Team & Audit Logs
CREATE INDEX IF NOT EXISTS idx_team_members_roles ON team_members USING GIN (roles);
CREATE INDEX IF NOT EXISTS idx_team_members_email ON team_members(email);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_table_name ON audit_logs(table_name);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_email ON audit_logs(actor_email);
CREATE INDEX IF NOT EXISTS idx_audit_logs_record_label ON audit_logs(record_label);
CREATE INDEX IF NOT EXISTS idx_audit_logs_table_record_created
  ON audit_logs(table_name, record_id, created_at DESC);

-- ==============================================================================
-- 8. ROW LEVEL SECURITY (RLS) POLICIES & TABLE GRANTS
-- ==============================================================================

ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE taggables ENABLE ROW LEVEL SECURITY;
ALTER TABLE venues ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizers ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE article_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE collection_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- 8.1 Explicit Schema & Table Grants (Ensures PostgREST joins work for anon & authenticated)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON
  public.assets,
  public.tags,
  public.taggables,
  public.venues,
  public.organizers,
  public.events,
  public.forms,
  public.content_pages,
  public.event_articles,
  public.resources,
  public.article_resources,
  public.collections,
  public.collection_items
TO anon, authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;

-- 8.2 Public Read Policies (Idempotent)
DROP POLICY IF EXISTS "Public read for assets" ON assets;
CREATE POLICY "Public read for assets" ON assets FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read for tags" ON tags;
CREATE POLICY "Public read for tags" ON tags FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read for taggables" ON taggables;
CREATE POLICY "Public read for taggables" ON taggables FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read for venues" ON venues;
CREATE POLICY "Public read for venues" ON venues FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read for organizers" ON organizers;
CREATE POLICY "Public read for organizers" ON organizers FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read for published/unlisted events" ON events;
CREATE POLICY "Public read for published/unlisted events" ON events FOR SELECT TO public USING (status IN ('published', 'unlisted'));

DROP POLICY IF EXISTS "Public read for published content_pages" ON content_pages;
DROP POLICY IF EXISTS "Public read for published/unlisted content_pages" ON content_pages;
CREATE POLICY "Public read for published/unlisted content_pages" ON content_pages FOR SELECT TO public USING (status IN ('published', 'unlisted'));

DROP POLICY IF EXISTS "Public read for event_articles" ON event_articles;
CREATE POLICY "Public read for event_articles" ON event_articles FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read for published resources" ON resources;
DROP POLICY IF EXISTS "Public read for published/unlisted resources" ON resources;
CREATE POLICY "Public read for published/unlisted resources" ON resources FOR SELECT TO public USING (status IN ('published', 'unlisted'));

DROP POLICY IF EXISTS "Public read for article_resources" ON article_resources;
CREATE POLICY "Public read for article_resources" ON article_resources FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read for published/unlisted collections" ON collections;
CREATE POLICY "Public read for published/unlisted collections" ON collections FOR SELECT TO public USING (status IN ('published', 'unlisted'));

DROP POLICY IF EXISTS "Public read for collection_items" ON collection_items;
CREATE POLICY "Public read for collection_items" ON collection_items FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "Public read for forms" ON forms;
CREATE POLICY "Public read for forms" ON forms FOR SELECT TO public USING (true);

-- 8.3 Authenticated Staff Full Access Policies (Idempotent)
DROP POLICY IF EXISTS "Authenticated staff full access assets" ON assets;
CREATE POLICY "Authenticated staff full access assets" ON assets FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access tags" ON tags;
CREATE POLICY "Authenticated staff full access tags" ON tags FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access taggables" ON taggables;
CREATE POLICY "Authenticated staff full access taggables" ON taggables FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access venues" ON venues;
CREATE POLICY "Authenticated staff full access venues" ON venues FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access organizers" ON organizers;
CREATE POLICY "Authenticated staff full access organizers" ON organizers FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access events" ON events;
CREATE POLICY "Authenticated staff full access events" ON events FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access forms" ON forms;
CREATE POLICY "Authenticated staff full access forms" ON forms FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access submissions" ON submissions;
CREATE POLICY "Authenticated staff full access submissions" ON submissions FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access content_pages" ON content_pages;
CREATE POLICY "Authenticated staff full access content_pages" ON content_pages FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access event_articles" ON event_articles;
CREATE POLICY "Authenticated staff full access event_articles" ON event_articles FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access resources" ON resources;
CREATE POLICY "Authenticated staff full access resources" ON resources FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access article_resources" ON article_resources;
CREATE POLICY "Authenticated staff full access article_resources" ON article_resources FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access collections" ON collections;
CREATE POLICY "Authenticated staff full access collections" ON collections FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access collection_items" ON collection_items;
CREATE POLICY "Authenticated staff full access collection_items" ON collection_items FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access team_members" ON team_members;
CREATE POLICY "Authenticated staff full access team_members" ON team_members FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated staff full access audit_logs" ON audit_logs;
CREATE POLICY "Authenticated staff full access audit_logs" ON audit_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ==============================================================================
-- 9. APPLICANT SEQUENCE GENERATOR TRIGGER (Event-Code Partitioned)
-- ==============================================================================

CREATE OR REPLACE FUNCTION set_applicant_seq_num()
RETURNS TRIGGER AS $$
DECLARE
    existing_seq INTEGER;
    next_seq INTEGER;
BEGIN
    -- 1. Retain sequence number if returning applicant within same event_code cohort
    SELECT applicant_seq_num INTO existing_seq
    FROM public.submissions
    WHERE event_code = NEW.event_code 
      AND applicant_token = NEW.applicant_token 
      AND applicant_seq_num IS NOT NULL
    LIMIT 1;

    IF existing_seq IS NOT NULL THEN
        NEW.applicant_seq_num := existing_seq;
    ELSE
        -- 2. Increment sequential counter scoped to this specific event_code
        SELECT COALESCE(MAX(applicant_seq_num), 0) + 1 INTO next_seq
        FROM public.submissions
        WHERE event_code = NEW.event_code;

        NEW.applicant_seq_num := next_seq;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_set_applicant_seq ON submissions;
CREATE TRIGGER trigger_set_applicant_seq
BEFORE INSERT ON submissions
FOR EACH ROW
EXECUTE FUNCTION set_applicant_seq_num();

-- ==============================================================================
-- 10. UNIFIED CDC AUDIT LOGGING ENGINE
-- ==============================================================================

CREATE OR REPLACE FUNCTION log_cdc_mutation()
RETURNS TRIGGER AS $$
DECLARE
    v_actor_id UUID := auth.uid();
    v_actor_name TEXT;
    v_actor_email TEXT;
    v_record_id TEXT;
    v_record_label TEXT;
    v_old_values JSONB := NULL;
    v_new_values JSONB := NULL;
BEGIN
    -- 1. Resolve actor profile
    IF v_actor_id IS NOT NULL THEN
        SELECT display_name, email INTO v_actor_name, v_actor_email
        FROM team_members
        WHERE id = v_actor_id
        LIMIT 1;

        IF v_actor_email IS NULL THEN
            SELECT email INTO v_actor_email FROM auth.users WHERE id = v_actor_id LIMIT 1;
        END IF;
    END IF;

    -- 2. Extract values and human-readable descriptor
    IF TG_OP = 'DELETE' THEN
        v_record_id := OLD.id::TEXT;
        v_old_values := to_jsonb(OLD);
        v_record_label := COALESCE(
            NULLIF(v_old_values->>'title_zh', ''),
            NULLIF(v_old_values->>'title_en', ''),
            NULLIF(v_old_values->>'title', ''),
            NULLIF(v_old_values->>'name_zh', ''),
            NULLIF(v_old_values->>'name_en', ''),
            NULLIF(v_old_values->>'file_name', ''),
            NULLIF(v_old_values->>'name', ''),
            NULLIF(v_old_values->>'display_name', ''),
            NULLIF(v_old_values->>'slug', ''),
            NULLIF(v_old_values->>'email', ''),
            v_record_id
        );
    ELSE
        v_record_id := NEW.id::TEXT;
        v_new_values := to_jsonb(NEW);
        IF TG_OP = 'UPDATE' THEN
            v_old_values := to_jsonb(OLD);
        END IF;
        v_record_label := COALESCE(
            NULLIF(v_new_values->>'title_zh', ''),
            NULLIF(v_new_values->>'title_en', ''),
            NULLIF(v_new_values->>'title', ''),
            NULLIF(v_new_values->>'name_zh', ''),
            NULLIF(v_new_values->>'name_en', ''),
            NULLIF(v_new_values->>'file_name', ''),
            NULLIF(v_new_values->>'name', ''),
            NULLIF(v_new_values->>'display_name', ''),
            NULLIF(v_new_values->>'slug', ''),
            NULLIF(v_new_values->>'email', ''),
            v_record_id
        );
    END IF;

    -- 3. Write immutable audit log (strictly records 'CREATE' for all insert operations)
    IF EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'audit_logs') THEN
        INSERT INTO audit_logs (
            actor_id,
            actor_name,
            actor_email,
            table_name,
            operation,
            record_id,
            record_label,
            old_values,
            new_values,
            created_at
        ) VALUES (
            v_actor_id,
            COALESCE(v_actor_name, 'System / Anonymous'),
            COALESCE(v_actor_email, 'system@internal'),
            TG_TABLE_NAME,
            CASE 
                WHEN TG_OP = 'INSERT' THEN 'CREATE'
                ELSE TG_OP
            END,
            v_record_id,
            v_record_label,
            v_old_values,
            v_new_values,
            NOW()
        );
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Attach CDC triggers
DROP TRIGGER IF EXISTS audit_forms_trigger ON forms;
CREATE TRIGGER audit_forms_trigger
AFTER INSERT OR UPDATE OR DELETE ON forms
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();

DROP TRIGGER IF EXISTS audit_team_members_trigger ON team_members;
CREATE TRIGGER audit_team_members_trigger
AFTER INSERT OR UPDATE OR DELETE ON team_members
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();

DROP TRIGGER IF EXISTS audit_assets_trigger ON assets;
CREATE TRIGGER audit_assets_trigger
AFTER INSERT OR UPDATE OR DELETE ON assets
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();

DROP TRIGGER IF EXISTS audit_tags_trigger ON tags;
CREATE TRIGGER audit_tags_trigger
AFTER INSERT OR UPDATE OR DELETE ON tags
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();

DROP TRIGGER IF EXISTS audit_events_trigger ON events;
CREATE TRIGGER audit_events_trigger
AFTER INSERT OR UPDATE OR DELETE ON events
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();

DROP TRIGGER IF EXISTS audit_venues_trigger ON venues;
CREATE TRIGGER audit_venues_trigger
AFTER INSERT OR UPDATE OR DELETE ON venues
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();

DROP TRIGGER IF EXISTS audit_organizers_trigger ON organizers;
CREATE TRIGGER audit_organizers_trigger
AFTER INSERT OR UPDATE OR DELETE ON organizers
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();

DROP TRIGGER IF EXISTS audit_content_pages_trigger ON content_pages;
CREATE TRIGGER audit_content_pages_trigger
AFTER INSERT OR UPDATE OR DELETE ON content_pages
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();

DROP TRIGGER IF EXISTS audit_resources_trigger ON resources;
CREATE TRIGGER audit_resources_trigger
AFTER INSERT OR UPDATE OR DELETE ON resources
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();

DROP TRIGGER IF EXISTS audit_collections_trigger ON collections;
CREATE TRIGGER audit_collections_trigger
AFTER INSERT OR UPDATE OR DELETE ON collections
FOR EACH ROW EXECUTE FUNCTION log_cdc_mutation();