import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeApp, deleteApp} from 'firebase/app';
import {getAuth, connectAuthEmulator, signInAnonymously} from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, collection, doc, getDocFromServer,
  getDocsFromServer, onSnapshot, setDoc, updateDoc, deleteDoc, terminate,
} from 'firebase/firestore';

const host = '127.0.0.1';
const options = {projectId: 'demo-veto', apiKey: 'demo-veto', appId: '1:1:web:demo'};
const pool = ['Mirage', 'Inferno', 'Nuke', 'Ancient', 'Anubis', 'Dust II', 'Overpass'];
const denied = {code: 'permission-denied'};

function client(context, name) {
  const app = initializeApp(options, name);
  const auth = getAuth(app);
  const db = getFirestore(app);
  connectAuthEmulator(auth, 'http://' + host + ':9099', {disableWarnings: true});
  connectFirestoreEmulator(db, host, 8080);
  context.after(async () => {
    await terminate(db);
    await deleteApp(app);
  });
  return {auth, db, room: code => doc(db, 'rooms', code)};
}

async function request(path, user, body) {
  const token = typeof user === 'string' ? user : await user?.getIdToken();
  const response = await fetch('http://' + host + ':3001/api/rooms' + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && {Authorization: 'Bearer ' + token}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(65_000),
  });
  return {status: response.status, data: await response.json()};
}

function watch(context, ref, snapshots) {
  let rejectWatch;
  const failure = new Promise((_resolve, reject) => { rejectWatch = reject; });
  // An error can precede the next wait for a snapshot.
  failure.catch(() => {});
  const unsubscribe = onSnapshot(ref, {includeMetadataChanges: true}, snapshot => {
    if (snapshot.exists() && !snapshot.metadata.fromCache) snapshots.push(snapshot.data());
  }, rejectWatch);
  context.after(unsubscribe);

  return async function waitFor(predicate) {
    const result = new Promise((resolve, reject) => {
      const expires = Date.now() + 12_000;
      function check() {
        if (snapshots.some(predicate)) resolve();
        else if (Date.now() >= expires) reject(new Error('Estado esperado não chegou pelo listener.'));
        else setTimeout(check, 40);
      }
      check();
    });
    await Promise.race([failure, result]);
  };
}

test('API Express, Auth e regras do Firestore com o SDK cliente', {timeout: 150_000}, async t => {
  const a = client(t, 'capitao-a');
  const b = client(t, 'capitao-b');
  const c = client(t, 'candidato-c');
  const unsigned = client(t, 'sem-sessao');
  const [captainA, captainB, outsider] = await Promise.all([a, b, c].map(async item => {
    const {user} = await signInAnonymously(item.auth);
    assert.equal(user.isAnonymous, true);
    return user;
  }));

  let code;
  await t.test('recusa token ausente e token inválido e cria com o Firebase anônimo', async () => {
    assert.equal((await request('', null, {name: 'Alfa'})).status, 401);
    assert.equal((await request('', 'invalid', {name: 'Alfa'})).status, 401);
    const created = await request('', captainA, {name: 'Alfa'});
    assert.equal(created.status, 201);
    code = created.data.code;
    assert.match(code, /^[A-Z2-9]{6}$/);
    const initial = (await getDocFromServer(a.room(code))).data();
    assert.equal(initial.phase, 'waiting');
    assert.deepEqual(initial.maps, pool);
    assert.deepEqual(initial.players, [captainA.uid]);
    assert.equal((await request('/' + code + '/veto', captainA, {map: 'Mirage', round: 0})).status, 409);
  });

  await t.test('entrada, reentrada idempotente, terceira entrada e veto por estranho', async () => {
    assert.equal((await request('/' + code + '/join', captainB, {name: 'Bravo'})).status, 200);
    assert.equal((await request('/' + code + '/join', captainB, {name: 'Outro nome'})).status, 200);
    const third = await request('/' + code + '/join', outsider, {name: 'Charlie'});
    assert.equal(third.status, 409);
    assert.equal(third.data.error, 'Sala cheia.');
    const current = (await getDocFromServer(b.room(code))).data();
    assert.equal(current.phase, 'live');
    assert.equal(current.turn, 0);
    assert.deepEqual(current.teams, ['Alfa', 'Bravo']);
    assert.deepEqual(current.players, [captainA.uid, captainB.uid]);
    assert.equal((await request('/' + code + '/veto', outsider, {map: 'Mirage', round: 0})).status, 403);
  });

  await t.test('regras do SDK cliente permitem ler a própria sala e bloqueiam o resto', async () => {
    assert.equal((await getDocFromServer(a.room(code))).exists(), true);
    assert.equal((await getDocFromServer(b.room(code))).exists(), true);
    await assert.rejects(getDocFromServer(c.room(code)), denied);
    await assert.rejects(getDocFromServer(unsigned.room(code)), denied);
    await assert.rejects(getDocsFromServer(collection(a.db, 'rooms')), denied);
    await assert.rejects(setDoc(doc(collection(a.db, 'rooms')), {players: [captainA.uid]}), denied);
    await assert.rejects(updateDoc(a.room(code), {turn: 1}), denied);
    await assert.rejects(deleteDoc(b.room(code)), denied);
  });

  const seenA = [];
  const seenB = [];
  const waitA = watch(t, a.room(code), seenA);
  const waitB = watch(t, b.room(code), seenB);
  await Promise.all([waitA(state => state.phase === 'live'), waitB(state => state.phase === 'live')]);
  const ban = (actor, map, round) => request('/' + code + '/veto', actor, {map, round});

  await t.test('veto fora de turno, clique duplo simultâneo e veto repetido', async () => {
    assert.equal((await ban(captainB, 'Mirage', 0)).status, 403);
    const attempts = await Promise.all([ban(captainA, 'Mirage', 0), ban(captainA, 'Mirage', 0)]);
    assert.deepEqual(attempts.map(item => item.status).sort(), [200, 409]);
    const firstBan = state => state.history.length === 1 && state.turn === 1 && state.history[0].map === 'Mirage';
    await Promise.all([waitA(firstBan), waitB(firstBan)]);
    const repeated = await ban(captainB, 'Mirage', 1);
    assert.equal(repeated.status, 409);
    assert.equal(repeated.data.error, 'Mapa indisponível.');
  });

  await t.test('seis vetos alternados chegam às duas sessões e encerram a partida', async () => {
    for (const [round, map] of pool.entries()) {
      if (round === 0 || round === 6) continue;
      assert.equal((await ban(round % 2 === 0 ? captainA : captainB, map, round)).status, 200);
      await Promise.all([waitA(state => state.history.length === round + 1), waitB(state => state.history.length === round + 1)]);
    }
    const expected = pool.slice(0, 6).map((map, index) => ({map, side: index % 2}));
    for (const seen of [seenA, seenB]) {
      const final = seen.find(state => state.phase === 'done');
      assert.ok(final);
      assert.equal(final.winner, 'Overpass');
      assert.equal(final.turn, null);
      assert.deepEqual(final.history, expected);
    }
    assert.equal((await ban(captainA, 'Overpass', 6)).status, 409);
  });

  await t.test('disputa simultânea pela última vaga admite exatamente um capitão', async () => {
    const created = await request('', captainA, {name: 'Alfa'});
    assert.equal(created.status, 201);
    const path = '/' + created.data.code + '/join';
    const competing = [captainB, outsider];
    const attempts = await Promise.all(competing.map((user, index) => request(path, user, {name: ['Bravo', 'Charlie'][index]})));
    assert.deepEqual(attempts.map(item => item.status).sort(), [200, 409]);
    const winner = competing[attempts.findIndex(item => item.status === 200)];
    const current = (await getDocFromServer(a.room(created.data.code))).data();
    assert.deepEqual(current.players, [captainA.uid, winner.uid]);
  });
});
