'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { Client } = require(path.join(__dirname, '..', 'server', 'node_modules', 'pg'));

async function checkSchema(config) {
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535 ||
      !/^sagrasoft[a-z0-9_]{0,40}$/.test(config.database) || !/^sagrasoft[a-z0-9_]{0,40}$/.test(config.user) ||
      typeof config.password !== 'string' || !config.password) throw new Error('Configurazione database non valida.');
  const client = new Client({ host: '127.0.0.1', port: config.port, database: config.database, user: config.user, password: config.password, connectionTimeoutMillis: 10000 });
  try {
    await client.connect();
    const table = await client.query("SELECT to_regclass('public.app_schema_metadata') AS name");
    if (!table.rows[0].name) throw new Error('Versione dello schema sconosciuta: aggiornamento automatico non consentito.');
    const metadata = await client.query('SELECT schema_sha256 FROM public.app_schema_metadata WHERE id=1');
    if (metadata.rowCount !== 1) throw new Error('Versione dello schema assente: aggiornamento automatico non consentito.');
    const schema = fs.readFileSync(path.join(__dirname, '..', 'server', 'src', 'db', 'init.sql'));
    const incoming = createHash('sha256').update(schema).digest('hex');
    if (metadata.rows[0].schema_sha256.trim() !== incoming) throw new Error('Lo schema è cambiato: serve una procedura di aggiornamento dedicata prima di proseguire.');
    return { schemaSha256: incoming };
  } finally { await client.end(); }
}

function run(executable, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { ...options, windowsHide: true });
    let error = '';
    child.stderr?.on('data', (data) => { error += data.toString(); });
    child.once('error', reject);
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`Comando PostgreSQL non riuscito (codice ${code}): ${error.trim()}`)));
  });
}

async function backup(config) {
  if (!path.isAbsolute(config.pgDumpPath ?? '') || !path.isAbsolute(config.pgRestorePath ?? '') || !path.isAbsolute(config.backupPath ?? '')) throw new Error('Percorsi di backup non validi.');
  const file = config.backupPath;
  const temporary = `${file}.partial`;
  if (fs.existsSync(file)) throw new Error('Il file di backup esiste già; non sarà sovrascritto.');
  let descriptor;
  let owned = false;
  try {
    descriptor = fs.openSync(temporary, 'wx', 0o600);
    owned = true;
    await run(config.pgDumpPath, ['--format=custom', '--host=127.0.0.1', '--port', String(config.port), '--username', config.user, '--dbname', config.database],
      { env: { ...process.env, PGPASSWORD: config.password }, stdio: ['ignore', descriptor, 'pipe'] });
    fs.closeSync(descriptor); descriptor = undefined;
    await run(config.pgRestorePath, ['--list', temporary], { stdio: ['ignore', 'ignore', 'pipe'] });
    // link impedisce di sostituire un file creato dopo il controllo iniziale.
    fs.linkSync(temporary, file);
    fs.unlinkSync(temporary); owned = false;
    return { backupPath: file };
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    if (owned && fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { input += chunk; });
  process.stdin.on('end', async () => {
    try { const config = JSON.parse(input); await checkSchema(config); await backup(config); process.stdout.write('Schema verificato e backup creato.\n'); }
    catch (error) { process.stderr.write(`Aggiornamento interrotto: ${error.message}\n`); process.exitCode = 1; }
  });
}

module.exports = { checkSchema, backup };
