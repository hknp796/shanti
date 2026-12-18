import { config } from './config.js';
import { createDb, describeDb } from './db/client.js';
import { createApp } from './app.js';

const { db } = await createDb(config.DATABASE_URL, { caCert: config.DATABASE_CA_CERT });
const app = createApp(db);

app.listen(config.PORT, () => {
  console.log(`Shānti API listening on http://localhost:${config.PORT} (${config.NODE_ENV}) · ${describeDb(config.DATABASE_URL)}`);
});
