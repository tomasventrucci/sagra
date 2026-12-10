import { Pool } from 'pg';
import path from 'path';
import dotenv from 'dotenv';

// Carica sempre il file .env dentro la cartella server/
dotenv.config({ path: process.env.SAGRASOFT_ENV_FILE || path.resolve(__dirname, '../../.env') });

console.log('Configurazione DB caricata:', {
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
});

export const pool = new Pool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 5435,
  database: process.env.DB_NAME || 'postgres',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  max: 20,
  idleTimeoutMillis: 30000,
});
