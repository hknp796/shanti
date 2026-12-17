import { config } from './config.js';
import { createDb } from './db/client.js';
import { createApp } from './app.js';

const db = createDb(config.DATABASE_URL);
const app = createApp(db);

app.listen(config.PORT, () => {
  console.log(`Shānti API listening on http://localhost:${config.PORT} (${config.NODE_ENV})`);
});
