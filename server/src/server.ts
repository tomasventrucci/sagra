import express from 'express';
import http from 'http';
import path from 'path';
import { Server } from 'socket.io';
import dotenv from 'dotenv';
import { pool } from './db';
import { createOrderTransaction } from './services/orderService';

dotenv.config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.json());

// 0.1 Lista utenti attivi per la schermata di login (senza esporre i PIN)
app.get('/api/users', async (_req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, role FROM users WHERE is_active = TRUE ORDER BY id ASC'
    );
    res.json(result.rows);
  } catch (err: any) {
    console.error('Errore GET /api/users:', err.message);
    res.status(500).json({ error: err.message });
  }
});


// 0.2 Verifica PIN e login operatore
app.post('/api/auth/login', async (req, res) => {
  try {
    const { userId, pin } = req.body;
    const result = await pool.query(
      'SELECT id, name, role FROM users WHERE id = $1 AND pin_code = $2 AND is_active = TRUE',
      [userId, pin]
    );

    if (result.rowCount === 0) {
      res.status(401).json({ error: 'PIN errato. Riprova.' });
      return;
    }

    res.json({ user: result.rows[0] });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 1. Endpoint Menu (Categorie e Prodotti attivi)
app.get('/api/menu', async (_req, res) => {
  try {
    const catRes = await pool.query('SELECT * FROM categories ORDER BY sort_order ASC');
    const prodRes = await pool.query(`
      SELECT p.*, c.is_beverage 
      FROM products p 
      JOIN categories c ON p.category_id = c.id 
      WHERE p.is_active = TRUE 
      ORDER BY p.sort_order ASC
    `);
    res.json({ categories: catRes.rows, products: prodRes.rows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Endpoint Storico Ordini dell'Operatore per la serata attiva
app.get('/api/orders/my', async (req, res) => {
  try {
    const userId = Number(req.query.userId);
    if (!userId) {
      res.status(400).json({ error: 'userId mancante' });
      return;
    }

    const ordRes = await pool.query(
      `SELECT o.* FROM orders o
       JOIN events e ON o.event_id = e.id
       WHERE e.is_active = TRUE AND o.user_id = $1
       ORDER BY o.created_at DESC`,
      [userId]
    );
    res.json(ordRes.rows);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Endpoint Creazione Ordine, Sconti, Scalo Giacenze e Stampa Custom
app.post('/api/orders', async (req, res) => {
  try {
    const result = await createOrderTransaction(req.body, io);
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 4. Erogazione file statici del Frontend React compilato (client/dist)
const clientDistPath = path.join(__dirname, '../../client/dist');
app.use(express.static(clientDistPath));

// Fallback SPA compatibile con Express 5
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(clientDistPath, 'index.html'));
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server Sagra attivo su http://0.0.0:${PORT}`);
});
