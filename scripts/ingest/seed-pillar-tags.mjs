// scripts/ingest/seed-pillar-tags.mjs
import { getAdminSupabase, upsertByColumn } from './_shared.mjs';

const PILLAR_TAGS = [
  {
    slug: 'guided-meditation',
    name_zh: '禪修引導',
    name_en: 'Guided Meditation',
    is_pillar: true,
    color: '#8E442A',
  },
  {
    slug: 'dhamma-discourse',
    name_zh: '佛法開示',
    name_en: 'Dhamma Discourse',
    is_pillar: true,
    color: '#743620',
  },
  {
    slug: 'dhamma-qa',
    name_zh: '佛法答疑',
    name_en: 'Dhamma Q&A',
    is_pillar: true,
    color: '#0D6E6E',
  },
  {
    slug: 'active-practice',
    name_zh: '動中修行',
    name_en: 'Active Practice',
    is_pillar: true,
    color: '#2D6A4F',
  },
  {
    slug: 'dialogue-interview',
    name_zh: '對談與訪談',
    name_en: 'Dialogue & Interview',
    is_pillar: true,
    color: '#B88644',
  },
  {
    slug: 'ebooks',
    name_zh: '出版書籍',
    name_en: 'Ebooks',
    is_pillar: true,
    color: '#5C2A18',
  },
];

async function main() {
  const supabase = getAdminSupabase();
  console.log('Seeding 6 core pillar tags...\n');

  for (const tag of PILLAR_TAGS) {
    const { record, action } = await upsertByColumn(supabase, 'tags', 'slug', tag.slug, tag);
    console.log(`  [${action.toUpperCase()}] ${record.slug} (${record.name_zh} / ${record.name_en})`);
  }

  console.log('\nDone.');
}

main().catch((err) => {
  console.error('\nFailed:', err.message);
  process.exit(1);
});