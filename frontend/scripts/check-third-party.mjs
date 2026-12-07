#!/usr/bin/env node
/**
 * Guard pihak ketiga (Quest 26).
 *
 * Aturan proyek: tidak ada script pihak ketiga yang memblokir render.
 * Skrip ini gagal (exit 1) kalau `index.html` memuat <script> eksternal tanpa
 * defer/async, atau kalau ada preconnect ke origin yang tidak dipakai.
 *
 * Jalankan: bun run check:third-party
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const html = readFileSync(resolve(root, 'index.html'), 'utf8')

const problems = []

// 1. Script eksternal wajib defer/async (module sudah non-blocking)
const scriptTags = html.match(/<script\b[^>]*>/gi) ?? []
for (const tag of scriptTags) {
  const isExternal = /src=["']https?:\/\//i.test(tag)
  const isModule = /type=["']module["']/i.test(tag)
  const isDeferred = /\b(defer|async)\b/i.test(tag)
  if (isExternal && !isDeferred && !isModule) {
    problems.push(`script pihak ketiga memblokir render: ${tag}`)
  }
}

// 2. Preconnect hanya ke origin yang benar-benar dipakai
const preconnects = [...html.matchAll(/<link[^>]+rel=["']preconnect["'][^>]*>/gi)].map((m) => m[0])
for (const link of preconnects) {
  if (!/res\.cloudinary\.com/i.test(link)) {
    problems.push(`preconnect ke origin yang tidak dipakai: ${link}`)
  }
}

// 3. Tidak ada font/stylesheet pihak ketiga (font sudah self-host)
if (/fonts\.(googleapis|gstatic)\.com/i.test(html)) {
  problems.push('index.html masih memuat Google Fonts — font sudah self-host di /public/fonts')
}

if (problems.length) {
  console.error('❌ Guard pihak ketiga gagal:')
  for (const p of problems) console.error('  -', p)
  process.exit(1)
}

console.log(`✅ index.html bersih: ${scriptTags.length} script (semua lokal/module), ${preconnects.length} preconnect (Cloudinary).`)
