// Table speed: host-only, validated, broadcast, and it actually changes pacing.
// Hands per 12s at NORMAL vs TURBO with the human calling instantly.
import { io } from 'socket.io-client';
const URL = 'http://localhost:8099';
let pass = 0, fail = 0;
const t = (n, c, d = '') => { if (c) { pass++; console.log('  ok -', n); } else { fail++; console.log('  FAIL -', n, d); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const emit = (s, ev, p) => new Promise((r) => s.emit(ev, p, r));

const H = io(URL, { transports: ['websocket'] });
const G = io(URL, { transports: ['websocket'] });
let info = null, ginfo = null, results = 0, leaks = 0, chat = [];
H.on('room:info', (r) => { info = r; });
G.on('room:info', (r) => { ginfo = r; });
H.on('hand:result', () => results++);
H.on('chat', (c) => chat.push(c.msg));
await wait(300);
const me = (await emit(H, 'auth', { name: 'SpeedHost' })).profile;
const gm = (await emit(G, 'auth', { name: 'Guest' })).profile;

const code = (await emit(H, 'room:create', { isPublic: false })).code;
await emit(H, 'room:addBot', undefined);
await wait(150);
t('room starts at NORMAL', info.speed === 'normal', info.speed);
await emit(G, 'room:join', { code });
await wait(150);
t('guest cannot change speed', (await emit(G, 'room:speed', { speed: 'turbo' })).error !== undefined);
t('junk speed rejected', (await emit(H, 'room:speed', { speed: 'ludicrous' })).error !== undefined);
t('still NORMAL after bad attempts', info.speed === 'normal');
G.emit('room:leave'); await wait(150);
await emit(H, 'room:addBot', undefined);

const meCalls = (tb) => { if (tb.turnSeatId === me.id) setTimeout(() => H.emit('action', { type: 'call' }), 20); };
H.on('table:state', meCalls);
H.on('table:state', (tb) => {
  if (tb.stage !== 'showdown' && tb.stage !== 'idle')
    for (const s of tb.seats) if (!s.isYou && s.cards.some((c) => c !== null)) leaks++;
});
H.emit('room:ready', { ready: true }); await wait(100);
H.emit('room:start'); 
const r0 = results; await wait(12000); const normal = results - r0;
t('host sets TURBO', (await emit(H, 'room:speed', { speed: 'turbo' })).ok === true);
await wait(200);
t('everyone sees TURBO in room info', info.speed === 'turbo');
t('table chat announces it', chat.some((m) => /TURBO/.test(m)));
const r1 = results; await wait(12000); const turbo = results - r1;
console.log(`  hands in 12s → normal ${normal}, turbo ${turbo}`);
t('TURBO plays clearly faster than NORMAL', turbo >= normal * 1.6 && turbo > normal, `${normal} vs ${turbo}`);
t('no hole-card leaks at turbo', leaks === 0, String(leaks));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
