import { neon } from '@neondatabase/serverless'
const sql = neon(process.env.DATABASE_URL!)

const queries: [string, string][] = [
  ['books: pagination terbaru',
   `explain (analyze, buffers, format text) select id,title,author,cover,category,view_count,like_count,created_at from books order by created_at limit 12 offset 0`],
  ['chapters: daftar per buku',
   `explain (analyze, buffers, format text) select id,book_id,number,title,created_at from chapters where book_id = 'book-13' order by number`],
  ['notifications: milik user',
   `explain (analyze, buffers, format text) select * from notifications where user_id = (select user_id from library limit 1) order by created_at desc limit 5`],
  ['likes: by book',
   `explain (analyze, buffers, format text) select count(*) from likes where book_id = 'book-13'`],
]

// NOSEQ=1 memaksa planner memakai index (tabel masih kecil sehingga Seq Scan
// memang lebih murah) — dipakai untuk membuktikan index benar-benar terpakai.
if (process.env.NOSEQ) await sql`set enable_seqscan = off`

for (const [label, q] of queries) {
  const rows = (await sql.query(q)) as any[]
  const plan = rows.map((r) => r['QUERY PLAN']).join('\n')
  const scan = /Seq Scan/.test(plan) ? 'SEQ SCAN' : 'index/bitmap'
  const time = (plan.match(/Execution Time: ([\d.]+) ms/) || [])[1] ?? '?'
  console.log(`\n── ${label}  [${scan}, ${time} ms]`)
  console.log(plan.split('\n').filter((l) => /Scan|Sort|Limit|Index/.test(l)).slice(0, 4).join('\n'))
}