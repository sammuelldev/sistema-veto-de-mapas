import {initializeApp} from 'firebase/app';
import {getAuth, connectAuthEmulator, signInAnonymously} from 'firebase/auth';
import {getFirestore, connectFirestoreEmulator} from 'firebase/firestore';

const env = import.meta.env;
const local = env.DEV;
const config = local ? {
  projectId: 'demo-veto',
  apiKey: 'demo-veto',
  appId: '1:1:web:demo',
} : {
  projectId: env.VITE_PROJECT_ID,
  apiKey: env.VITE_API_KEY,
  appId: env.VITE_APP_ID,
  authDomain: env.VITE_AUTH_DOMAIN,
};

export const configurationError = Object.values(config).every(Boolean)
  ? ''
  : 'A configuração do Firebase está incompleta. Confira o arquivo .env.';
const firebaseApp = configurationError ? null : initializeApp(config);
const auth = firebaseApp && getAuth(firebaseApp);
export const db = firebaseApp && getFirestore(firebaseApp);

if (local) {
  const {hostname} = window.location;
  connectAuthEmulator(auth, 'http://' + hostname + ':9099', {disableWarnings: true});
  connectFirestoreEmulator(db, hostname, 8080);
}

export async function identity() {
  if (configurationError) throw new Error(configurationError);
  await auth.authStateReady();
  return auth.currentUser || (await signInAnonymously(auth)).user;
}

export async function post(path, body) {
  const token = await auth.currentUser.getIdToken();
  let response;
  try {
    response = await fetch('/api/rooms' + path, {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Sem conexão com a API. Tente novamente.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.code) {
    throw new Error(data?.error || 'API indisponível. Tente novamente.');
  }
  return data.code;
}
