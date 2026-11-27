export const maps = ['Mirage', 'Inferno', 'Nuke', 'Ancient', 'Anubis', 'Dust II', 'Overpass'];

export function fail(message, status = 409) {
  throw Object.assign(new Error(message), {status});
}

export function team(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 32) {
    fail('Informe um time de até 32 caracteres.', 400);
  }
  return value.trim();
}

export function room(uid, name) {
  return {players: [uid], teams: [team(name)], maps: [...maps], history: [], phase: 'waiting', turn: 0, winner: null};
}

export function join(current, uid, name) {
  if (current.players.includes(uid)) return current;
  if (current.players.length === 2) fail('Sala cheia.');
  return {
    ...current,
    players: [...current.players, uid],
    teams: [...current.teams, team(name)],
    phase: 'live',
  };
}

export function veto(current, uid, map, round) {
  if (!current.players.includes(uid)) fail('Você não participa desta sala.', 403);
  if (current.phase !== 'live') fail('O veto não está em andamento.');
  if (current.history.length !== round) fail('O turno mudou. Confira a sala.');
  if (current.players[current.turn] !== uid) fail('Aguarde a sua vez.', 403);
  if (!current.maps.includes(map) || current.history.some(item => item.map === map)) {
    fail('Mapa indisponível.');
  }

  const history = [...current.history, {map, side: current.turn}];
  const available = current.maps.filter(name => !history.some(item => item.map === name));
  if (available.length === 1) {
    return {...current, history, winner: available[0], phase: 'done', turn: null};
  }
  return {...current, history, turn: 1 - current.turn};
}
