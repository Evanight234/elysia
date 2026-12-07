#!/usr/bin/env node
/**
 * Budget ukuran bundle (Quest 33).
 *
 * Gagal (exit 1) kalau entry JS melewati batas gzip, atau total JS/CSS di
 * `dist/assets` melewati anggaran. Dijalankan setelah `bun run build`:
 *
 *   bun run check:bundle
 */
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const assetsDir = join(root, 'dist', 'assets')

/**
 * Anggaran (gzip). Naikkan hanya dengan alasan yang ditulis di commit.
 *
 * Catatan: menjumlahkan SEMUA chunk menyesatkan — 31 file locale dan semua
 * route admin tidak pernah diunduh satu pengunjung. Yang diukur adalah biaya
 * kunjungan pertama: entry + chunk terbesar, plus seluruh CSS.
 */
const BUDGET = {
  entryJsGzipKb: 120,
  largestChunkGzipKb: 45,
  totalCssGzipKb: 45,
}

let files
try {
  files = readdirSync(assetsDir)
} catch {
  console.error('❌ dist/assets tidak ditemukan — jalankan `bun run build` dulu.')
  process.exit(1)
}

const gzipKb = (file) => gzipSync(readFileSync(join(assetsDir, file))).length / 1024

const entries = files.filter((f) => /^index-.*\.js$/.test(f))
const jsFiles = files.filter((f) => f.endsWith('.js'))
const cssFiles = files.filter((f) => f.endsWith('.css'))

const entryKb = entries.reduce((sum, f) => sum + gzipKb(f), 0)
const totalCssKb = cssFiles.reduce((sum, f) => sum + gzipKb(f), 0)
const largest = jsFiles
  .filter((f) => !entries.includes(f))
  .map((f) => [f, gzipKb(f)])
  .sort((a, b) => b[1] - a[1])[0] ?? ['-', 0]

const rows = [
  ['entry JS', entryKb, BUDGET.entryJsGzipKb],
  ['chunk max', largest[1], BUDGET.largestChunkGzipKb],
  ['total CSS', totalCssKb, BUDGET.totalCssGzipKb],
]

let failed = false
for (const [label, value, budget] of rows) {
  const ok = value <= budget
  if (!ok) failed = true
  console.log(
    `${ok ? '✅' : '❌'} ${label.padEnd(10)} ${value.toFixed(1).padStart(7)} kB gzip  (budget ${budget} kB)`
  )
}

console.log(`   ${jsFiles.length} chunk JS, ${cssFiles.length} file CSS; chunk terbesar: ${largest[0]}`)

if (failed) {
  console.error('\nBudget bundle terlampaui. Kurangi import, atau sengaja naikkan anggaran + catat alasannya.')
  process.exit(1)
}