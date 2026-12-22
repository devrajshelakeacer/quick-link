import { createQuickSyncServer } from './server/app.ts';

const PORT = Number(process.env.PORT) || 3000;
const instance = createQuickSyncServer();

instance
  .mountFrontend()
  .then(() => {
    instance.server.listen(PORT, '0.0.0.0', () => {
      console.log(`Quick Link listening on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to start Quick Link:', err);
    process.exit(1);
  });
