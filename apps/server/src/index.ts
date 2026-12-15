import { createApp } from './app.js';
import { ensureServerDirectories, serverConfig } from './config.js';
import { getDatabase } from './db/connection.js';
import { initializeSchema } from './db/schema.js';

ensureServerDirectories(serverConfig);
const db = getDatabase();
initializeSchema(db);

const { app } = createApp(db, serverConfig);

const server = app.listen(serverConfig.port, serverConfig.host, () => {
  console.log(
    `[styro-server] Aktif di http://localhost:${serverConfig.port} (SQLite driver: ${db.driverName})`
  );
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
