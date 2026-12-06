import { neon } from '@neondatabase/serverless'
const sql = neon(process.env.DATABASE_URL!)

const idx = await sql`select tablename, indexname from pg_indexes where schemaname='public' order by tablename, indexname`
console.log('INDEXES:', idx.length)
for (const r of idx as any[]) console.log(` ${String(r.tablename).padEnd(24)} ${r.indexname}`)

const ext = await sql`select extname from pg_extension`
console.log('EXTENSIONS:', (ext as any[]).map(e => e.extname).join(', '))

const cnt = await sql`select (select count(*) from books) books, (select count(*) from chapters) chapters, (select count(*) from users) users, (select count(*) from library) library, (select count(*) from notifications) notifs, (select count(*) from paragraph_comments) pcomments, (select count(*) from reading_progress) rprogress`
console.log('ROWS:', JSON.stringify(cnt[0]))