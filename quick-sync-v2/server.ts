import { createQuickSyncServer } from './server/app.ts';

const PORT = Number(process.env.PORT) || 3000;
const instance = createQuickSyncServer();

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down Quick Link gracefully…`);
  const forceTimer = setTimeout(() => process.exit(1), 8_000);
  forceTimer.unref();
  try {
    await instance.close();
    console.log('Quick Link closed cleanly.');
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  void shutdown('uncaughtException');
});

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
