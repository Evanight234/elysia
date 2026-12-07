/**
 * Lighthouse CI config — budget performa (Quest 33).
 *
 * Dijalankan di GitHub Actions terhadap hasil build statis (`frontend/dist`).
 * Assertion sengaja ketat: tanpa budget, hasil optimasi cepat mundur lagi.
 */
module.exports = {
  ci: {
    collect: {
      staticDistDir: './dist',
      url: ['http://localhost/login', 'http://localhost/register'],
      numberOfRuns: 1,
      settings: {
        preset: 'desktop',
        chromeFlags: '--headless=new --no-sandbox --disable-gpu',
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.85 }],
        'categories:accessibility': ['warn', { minScore: 0.9 }],
        'categories:best-practices': ['warn', { minScore: 0.9 }],
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        'total-blocking-time': ['error', { maxNumericValue: 300 }],
        'uses-responsive-images': 'off',
      },
    },
    upload: { target: 'temporary-public-storage' },
  },
}