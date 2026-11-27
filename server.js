import express from 'express';
import {randomInt} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {room, join, veto, fail} from './domain.js';

const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST;
const local = Boolean(authEmulator && firestoreEmulator);
const projectId = local ? 'demo-veto' : process.env.FIREBASE_PROJECT_ID;

if (Boolean(authEmulator) !== Boolean(firestoreEmulator)) {
  throw new Error('Inicie os emuladores de Authentication e Firestore juntos.');
}
if (!projectId) {
  throw new Error('Preencha FIREBASE_PROJECT_ID no .env ou execute npm run dev para usar os emuladores.');
}

initializeApp({projectId});
const db = getFirestore();
const app = express();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

app.use('/api', express.json({limit: '4kb'}));
app.use('/api', async (req, res, next) => {
  const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  try {
    if (!token) throw new Error('Token ausente');
    req.uid = (await getAuth().verifyIdToken(token)).uid;
  } catch {
    return res.status(401).json({error: 'Sessão inválida. Recarregue a página.'});
  }
  next();
});

app.post('/api/rooms', async (req, res) => {
  const data = room(req.uid, req.body?.name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = Array.from({length: 6}, () => alphabet[randomInt(alphabet.length)]).join('');
    try {
      await db.collection('rooms').doc(code).create(data);
      return res.status(201).json({code});
    } catch (error) {
      if (error.code !== 6) throw error;
    }
  }
  fail('Tente criar a sala novamente.', 503);
});

app.post('/api/rooms/:code/:action', async (req, res) => {
  const {code, action} = req.params;
  if (!/^[A-Z2-9]{6}$/.test(code)) fail('Informe um código de seis caracteres.', 400);
  if (action !== 'join' && action !== 'veto') fail('Ação inexistente.', 404);

  await db.runTransaction(async transaction => {
    const ref = db.collection('rooms').doc(code);
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) fail('Sala inexistente.', 404);
    const current = snapshot.data();
    const updated = action === 'join'
      ? join(current, req.uid, req.body?.name)
      : veto(current, req.uid, req.body?.map, req.body?.round);
    if (updated !== current) transaction.set(ref, updated);
  });
  res.json({code});
});

app.use('/api', (_req, res) => res.status(404).json({error: 'Ação inexistente.'}));
app.use(express.static(fileURLToPath(new URL('./dist/', import.meta.url))));
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (!error.status) console.error(error);
  const message = {
    'entity.parse.failed': 'Dados da solicitação inválidos.',
    'entity.too.large': 'A solicitação é muito grande.',
  }[error.type] ?? (error.status ? error.message : 'Falha ao acessar a sala. Tente novamente.');
  res.status(error.status || 500).json({error: message});
});

app.listen(3001, local ? '127.0.0.1' : '0.0.0.0', () => console.log('API na porta 3001'));
