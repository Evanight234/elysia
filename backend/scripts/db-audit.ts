import { neon } from '@neondatabase/serverless'
const sql = neon(process.env.DATABASE_URL!)

const idx = await sql`select tablename, indexname from pg_indexes where schemaname='public' order by tablename, indexname`
console.log('INDEXES:', idx.length)
for (const r of idx as any[]) console.log(` ${String(r.tablename).padEnd(24)} ${r.indexname}`)

const ext = await sql`select extname from pg_extension`
console.log('EXTENSIONS:', (ext as any[]).map(e => e.extname).join(', '))

const cnt = await sql`
  select
    (select count(*)::int from books) books,
    (select count(*)::int from chapters) chapters,
    (select count(*)::int from users) users,
    (select count(*)::int from library) library,
    (select count(*)::int from notifications) notifs`
console.log('ROWS:', JSON.stringify(cnt[0]))

// Tabel yang sudah di-drop (pakai to_regclass supaya aman kalau tidak ada)
const gone = await sql`
  select v.n as name from (values ('paragraph_comments'), ('reading_progress')) v(n)
  where to_regclass('public.' || v.n) is not null`
console.log('SHOULD-BE-DROPPED still present:', (gone as any[]).map((r) => r.name).join(', ') || 'none')