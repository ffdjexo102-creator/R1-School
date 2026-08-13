const http = require('http');

const routes = [
  '/',
  '/dashboard',
  '/courses',
  '/lessons/1',
  '/quizzes/1',
  '/gamification',
  '/ai-tutor',
  '/chat',
  '/community',
  '/auth/login',
  '/auth/signup',
  '/teacher',
  '/admin',
  '/profile',
  '/settings'
];

console.log('====================================================');
console.log('    HTTP RUNTIME SUITE AGAINST HTTP://LOCALHOST:3000');
console.log('====================================================\n');

let passed = 0;
let failed = 0;

function checkRoute(route) {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:3000${route}`, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        if (res.statusCode === 200) {
          console.log(`  ✓ [200 OK] ${route} (${data.length} bytes HTML rendered)`);
          passed++;
        } else {
          console.error(`  ✗ [${res.statusCode}] ${route}`);
          failed++;
        }
        resolve();
      });
    });

    req.on('error', (err) => {
      console.error(`  ✗ [ERROR] ${route}: ${err.message}`);
      failed++;
      resolve();
    });
  });
}

async function run() {
  for (const r of routes) {
    await checkRoute(r);
  }

  console.log('\n====================================================');
  console.log(`HTTP RUNTIME SUMMARY: ${passed}/${routes.length} Routes Passed (${failed} Failed)`);
  console.log('====================================================\n');
}

run();
