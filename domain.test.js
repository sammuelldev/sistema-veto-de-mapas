import test from 'node:test';
import assert from 'node:assert/strict';
import {room,join,veto} from './domain.js';
const start=()=>join(room('a','Alfa'),'b','Beta');
test('limite de capitães e retorno à vaga',()=>{const r=start();assert.equal(join(r,'a','Alfa'),r);assert.throws(()=>join(r,'c','Gama'));});
test('bloqueia espera, turno alheio e veto repetido',()=>{assert.throws(()=>veto(room('a','A'),'a','Mirage',0));let r=start();assert.throws(()=>veto(r,'b','Mirage',0));r=veto(r,'a','Mirage',0);assert.throws(()=>veto(r,'a','Mirage',0));assert.throws(()=>veto(r,'b','Mirage',1));});
test('seis vetos encerram a sala',()=>{let r=start();for(const [n,map] of r.maps.slice(0,6).entries())r=veto(r,r.players[r.turn],map,n);assert.equal(r.winner,'Overpass');assert.equal(r.phase,'done');assert.throws(()=>veto(r,'a','Overpass',6));});
