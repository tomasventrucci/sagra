'use strict';

// Da eseguire solo durante una nuova installazione. Le credenziali arrivano su stdin.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Client } = require(path.join(__dirname, '..', 'server', 'node_modules', 'pg'));

async function initialize(config) {
  const { port, adminPassword, appPassword, adminName, adminPin } = config;
  const database = config.database ?? 'sagrasoft';
  const appUser = config.appUser ?? 'sagrasoft_app';
  const invalid = [];
  if (!Number.isInteger(port) || port < 1 || port > 65535) invalid.push('porta PostgreSQL');
  if (typeof adminPassword !== 'string' || !adminPassword) invalid.push('password PostgreSQL');
  if (typeof appPassword !== 'string' || !/^[a-f0-9]{32,128}$/.test(appPassword)) invalid.push('credenziale interna generata');
  if (typeof adminName !== 'string' || !adminName.trim() || adminName.trim().length > 80) invalid.push('nome amministratore');
  if (typeof adminPin !== 'string' || !/^\d{4}$/.test(adminPin)) invalid.push('PIN amministratore');
  if (!/^sagrasoft[a-z0-9_]{0,40}$/.test(database)) invalid.push('nome database');
  if (!/^sagrasoft[a-z0-9_]{0,40}$/.test(appUser)) invalid.push('nome utente database');
  if (invalid.length) throw new Error(`Dati di inizializzazione non validi: ${invalid.join(', ')}.`);
  const base = { host: '127.0.0.1', port, user: 'postgres', password: adminPassword, connectionTimeoutMillis: 10000 };
  const admin = new Client({ ...base, database: 'postgres' });
  let application;
  try {
    await admin.connect();
    const version = await admin.query('SHOW server_version_num');
    const serverMajor = Math.floor(Number(version.rows[0].server_version_num) / 10000);
    if (serverMajor < 15 || (config.pgDumpMajor && serverMajor !== config.pgDumpMajor)) throw new Error('PostgreSQL deve essere almeno versione 15 e gli strumenti di backup devono avere la stessa versione principale del server.');
    const existing = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [database]);
    const role = await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [appUser]);
    if (existing.rowCount || role.rowCount) throw new Error('Database o ruolo già presente: inizializzazione interrotta per proteggere i dati.');
    if (config.checkOnly === true) return;
    // I nomi e la password sono vincolati sopra a un insieme ristretto di caratteri.
    await admin.query(`CREATE ROLE "${appUser}" LOGIN PASSWORD '${appPassword}'`);
    await admin.query(`CREATE DATABASE "${database}" OWNER "${appUser}"`);
    application = new Client({ host: '127.0.0.1', port, user: appUser, password: appPassword, database, connectionTimeoutMillis: 10000 });
    await application.connect();
    const schemaBytes = fs.readFileSync(path.join(__dirname, '..', 'server', 'src', 'db', 'init.sql'));
    const schemaHash = createHash('sha256').update(schemaBytes).digest('hex');
    const schema = schemaBytes.toString('utf8').replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, '');
    await application.query('BEGIN');
    await application.query(schema);
    await application.query("INSERT INTO users(name,pin_code,role) VALUES ($1,$2,'ADMIN')", [adminName.trim(), adminPin]);
    await application.query('INSERT INTO app_schema_metadata(id,schema_sha256) VALUES (1,$1)', [schemaHash]);
    await application.query('COMMIT');
  } catch (error) {
    if (application) { try { await application.query('ROLLBACK'); } catch {} }
    throw error;
  } finally {
    if (application) await application.end();
    await admin.end();
  }
}

if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { input += chunk; });
  process.stdin.on('end', async () => {
    try { const config = JSON.parse(input); await initialize(config); process.stdout.write(config.checkOnly === true ? 'Connessione PostgreSQL verificata.\n' : 'Database inizializzato.\n'); }
    catch (error) { process.stderr.write(`Inizializzazione interrotta: ${error.message}\n`); process.exitCode = 1; }
  });
}

module.exports = { initialize };
