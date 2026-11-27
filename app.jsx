import React, {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {doc, onSnapshot} from 'firebase/firestore';
import {configurationError, db, identity, post} from './client.js';
import './style.css';

const mapArt = {
  Mirage: 'mirage',
  Inferno: 'inferno',
  Nuke: 'nuke',
  Ancient: 'ancient',
  Anubis: 'anubis',
  'Dust II': 'dust',
  Overpass: 'overpass',
};
const roomKey = 'vetoRoom';
const validCode = /^[A-Z2-9]{6}$/;

function Home({ready, sessionError, onEnter}) {
  const [mode, setMode] = useState('create');
  const [name, setName] = useState('');
  const [entry, setEntry] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const joining = mode === 'join';

  function changeMode(next) {
    setMode(next);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (submitting.current || !ready) return;
    if (joining && !validCode.test(entry)) {
      setError('Use as seis letras ou números do código da sala.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const code = await post(joining ? '/' + entry + '/join' : '', {name});
      onEnter(code);
    } catch (failure) {
      setError(failure.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="entry-layout" data-enter>
      <div className="entry-copy">
        <h1>Veto de <em>mapas</em></h1>
        <p>Em uma melhor de um, dois capitães alternam seis vetos. O mapa que sobrar decide onde a partida será jogada.</p>
      </div>
      <form className="entry-panel" onSubmit={submit}>
        <div className="mode-switch" role="group" aria-label="Acesso à sala">
          <button type="button" aria-pressed={!joining} disabled={busy} onClick={() => changeMode('create')}>Criar sala</button>
          <button type="button" aria-pressed={joining} disabled={busy} onClick={() => changeMode('join')}>Entrar com código</button>
        </div>
        <label htmlFor="team-name">Nome do time</label>
        <input id="team-name" required maxLength={32} value={name} onChange={event => setName(event.target.value)} placeholder="Digite o nome do seu time" />
        {joining && (
          <>
            <label htmlFor="entry-code">Código da sala</label>
            <input
              id="entry-code" className="code-input" required minLength={6} maxLength={6} value={entry}
              autoCapitalize="characters" autoComplete="off" spellCheck={false}
              onChange={event => setEntry(event.target.value.trim().toUpperCase())} placeholder="6 caracteres"
            />
          </>
        )}
        {(sessionError || error) && <p className="error" role="alert">{sessionError || error}</p>}
        <button className="primary" disabled={busy || !ready || !name.trim() || (joining && entry.length !== 6)}>
          {busy ? 'Conectando…' : joining ? 'Entrar na sala' : 'Criar sala'}
          <span aria-hidden="true">↗</span>
        </button>
      </form>
    </section>
  );
}

function Waiting({code}) {
  const codeInput = useRef(null);
  const [feedback, setFeedback] = useState('');

  async function copy() {
    const field = codeInput.current;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        field.focus();
        field.select();
        if (!document.execCommand('copy')) throw new Error('Cópia indisponível');
      }
      setFeedback('Código copiado.');
    } catch {
      field.focus();
      field.select();
      setFeedback('Copie o código selecionado.');
    }
  }

  return (
    <section className="entry-layout" data-enter>
      <div className="entry-copy">
        <h1>Aguardando o <em>adversário</em></h1>
        <p>Envie o código ao segundo capitão. Você começa quando ele entrar.</p>
      </div>
      <div className="entry-panel invite">
        <label htmlFor="invite-code">Código da sala</label>
        <input ref={codeInput} id="invite-code" className="invite-code" readOnly value={code} onFocus={event => event.target.select()} />
        <button className="primary" type="button" onClick={copy}>Copiar código <span aria-hidden="true">↗</span></button>
        <p className="copy-feedback" role="status">{feedback}</p>
      </div>
    </section>
  );
}

function Captain({name, side, mine, active}) {
  return (
    <section className={'captain captain-' + side} data-active={active}>
      <p className="captain-label">Capitão {side === 0 ? 'A' : 'B'}{mine && <span> · Você</span>}</p>
      <p className="captain-name">{name}</p>
      {active && <span className="captain-turn">No turno</span>}
    </section>
  );
}

function MapArt({map}) {
  return (
    <span className="map-art" data-map={mapArt[map]} aria-hidden="true">
      <span className="map-mark" />
    </span>
  );
}

function MapCard({map, bannedBy, selected, winner, canChoose, onChoose}) {
  const state = bannedBy ? 'banned' : selected ? 'selected' : winner ? 'winner' : 'available';
  return (
    <li className="map-card" data-state={state}>
      <button type="button" aria-pressed={selected} disabled={!canChoose || !!bannedBy} onClick={() => onChoose(map)}>
        <MapArt map={map} />
        <span className="map-info">
          <strong className="map-name">{map}</strong>
          <span className="map-state">
            {bannedBy ? '× Vetado' : selected ? '✓ Selecionado' : winner ? 'Mapa da partida' : 'Disponível'}
          </span>
          {bannedBy && <span className="map-team">{bannedBy}</span>}
        </span>
      </button>
    </li>
  );
}

function Match({code, room, user, online}) {
  const [choice, setChoice] = useState(null);
  const [sentRound, setSentRound] = useState(null);
  const [error, setError] = useState(null);
  const pending = useRef(null);
  const round = room.history.length;
  const done = room.phase === 'done';
  const mySide = room.players.indexOf(user.uid);
  const myTurn = !done && mySide === room.turn;
  const selected = choice?.round === round ? choice.map : '';
  const sending = sentRound === round;
  const canChoose = online && myTurn && !sending;
  const bannedBy = new Map(room.history.map(({map, side}) => [map, room.teams[side]]));
  const vetoTotal = room.maps.length - 1;

  async function confirm() {
    if (pending.current !== null || !canChoose || !selected) return;
    pending.current = round;
    setSentRound(round);
    setError(null);
    try {
      await post('/' + code + '/veto', {map: selected, round});
    } catch (failure) {
      setError({round, message: failure.message});
      setSentRound(null);
    } finally {
      pending.current = null;
    }
  }

  return (
    <div className="match-layout" data-enter>
      {room.teams.map((name, side) => (
        <Captain key={side} name={name} side={side} mine={side === mySide} active={!done && side === room.turn} />
      ))}
      <section className="match-board" aria-labelledby="match-title">
        <div className="turn" aria-live="polite" aria-atomic="true">
          {done ? (
            <div className="winner">
              <MapArt map={room.winner} />
              <div>
                <p className="detail">Mapa da partida</p>
                <h1 id="match-title">{room.winner}</h1>
              </div>
            </div>
          ) : (
            <>
              <p className="detail">Veto {round + 1} de {vetoTotal}</p>
              <h1 id="match-title">{myTurn ? 'Sua vez de vetar' : 'Vez de ' + room.teams[room.turn]}</h1>
              <div className="round-track" aria-hidden="true">
                {Array.from({length: vetoTotal}, (_, index) => (
                  <span key={index} data-stage={index < round ? 'complete' : index === round ? 'current' : 'next'} />
                ))}
              </div>
            </>
          )}
        </div>
        <ul className="map-grid" aria-label="Mapas da partida">
          {room.maps.map(map => (
            <MapCard
              key={map} map={map} bannedBy={bannedBy.get(map)} selected={selected === map} winner={room.winner === map}
              canChoose={canChoose} onChoose={name => setChoice({round, map: name})}
            />
          ))}
        </ul>
        {!done && (
          <div className="confirmation">
            {error?.round === round && <p className="error" role="alert">{error.message}</p>}
            {!online && <p className="notice" role="status">Reconectando à sala…</p>}
            {myTurn && (
              <button type="button" className="primary veto-button" disabled={!canChoose || !selected} onClick={confirm}>
                {sending ? 'Confirmando…' : selected ? 'Vetar ' + selected : 'Selecione um mapa'}
                <span aria-hidden="true">↗</span>
              </button>
            )}
          </div>
        )}
      </section>
      {round > 0 && (
        <section className="history" aria-labelledby="history-title">
          <h2 id="history-title">Ordem dos vetos</h2>
          <ol>
            {room.history.map(({map, side}) => (
              <li key={map}><strong>{map}</strong><span>{room.teams[side]}</span></li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function Room({code, user, sessionError, onLeave}) {
  const [room, setRoom] = useState(null);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    return onSnapshot(doc(db, 'rooms', code), {includeMetadataChanges: true}, snapshot => {
      if (snapshot.exists()) {
        setRoom(snapshot.data());
        setOnline(!snapshot.metadata.fromCache);
      } else if (!snapshot.metadata.fromCache) {
        setRoom(null);
        setOnline(false);
        setError('Sala indisponível. Volte ao início.');
      }
    }, failure => {
      setOnline(false);
      setError(failure.code === 'permission-denied'
        ? 'Esta sala não está acessível nesta sessão. Volte ao início para tentar entrar novamente.'
        : 'Não foi possível acompanhar a sala. Recarregue a página para reconectar.');
    });
  }, [code, user]);

  return (
    <>
      <div className="room-bar">
        <div className="detail">{room?.phase === 'waiting' ? 'Sala de espera' : <>Sala <strong>{code}</strong></>}</div>
        <button type="button" className="back" onClick={onLeave}><span aria-hidden="true">←</span> Voltar ao início</button>
      </div>
      {(sessionError || error) && <p className="error" role="alert">{sessionError || error}</p>}
      {!room && !error && !sessionError && <p className="notice" role="status">Conectando à sala…</p>}
      {room?.phase === 'waiting' && <Waiting code={code} />}
      {room && room.phase !== 'waiting' && <Match code={code} room={room} user={user} online={online} />}
    </>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [sessionError, setSessionError] = useState(configurationError);
  const [code, setCode] = useState(() => {
    const saved = localStorage.getItem(roomKey);
    return validCode.test(saved ?? '') ? saved : '';
  });

  useEffect(() => {
    if (!configurationError) {
      identity().then(setUser).catch(() => setSessionError('Falha ao iniciar a sessão. Confira a conexão e recarregue a página.'));
    }
  }, []);

  function enter(next) {
    localStorage.setItem(roomKey, next);
    setCode(next);
  }

  function leave() {
    localStorage.removeItem(roomKey);
    setCode('');
  }

  return (
    <>
      <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
      <header className="masthead">
        <div className="wrap masthead-inner">
          <span className="wordmark"><i aria-hidden="true" />VETO</span>
          <span className="format">Counter-Strike 2<span aria-hidden="true">/</span><strong>MD1</strong></span>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="wrap">
        {code
          ? <Room key={code} code={code} user={user} sessionError={sessionError} onLeave={leave} />
          : <Home ready={!!user} sessionError={sessionError} onEnter={enter} />}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
