import { createApp } from './app.js';
import { ensureServerDirectories, serverConfig } from './config.js';
import { getDatabase } from './db/connection.js';
import { initializeSchema } from './db/schema.js';
import { getLanInterfaces } from './networkInfo.js';

ensureServerDirectories(serverConfig);
const db = getDatabase();
initializeSchema(db);

const { app } = createApp(db, serverConfig);

const server = app.listen(serverConfig.port, serverConfig.host, () => {
  console.log(
    `[styro-server] Aktif di http://localhost:${serverConfig.port} (SQLite driver: ${db.driverName})`
  );
  const lanList = getLanInterfaces(serverConfig.port);
  for (const item of lanList) {
    console.log(`[styro-server] (${item.name}) Editor / API : ${item.url}`);
    console.log(`[styro-server] (${item.name}) Stasiun PC   : ${item.url}/pc-station`);
  }
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
