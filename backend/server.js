require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const { createStore } = require('./models/store');
const { seed, DEMO_PASSWORD } = require('./services/seed');
const { buildApp } = require('./app');

async function main() {
  const store = await createStore();
  await seed(store);
  if (store.mode === 'file') {
    console.log('[seed] Demo data ready in file store. Demo password for all seeded users:', DEMO_PASSWORD);
  }
  const app = buildApp(store);
  const port = Number(process.env.PORT || 5000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`BTBMS backend running on http://localhost:${port} (db: ${store.mode})`);
    console.log('Demo logins: admin@btbms.rw / officer@btbms.rw / passenger@btbms.rw  password: ' + DEMO_PASSWORD);
  });
}

main().catch((err) => {
  console.error('Failed to start BTBMS backend:', err);
  process.exit(1);
});
