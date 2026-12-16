// ============================================================================
// useGhoulNet — the client's networked game hook. REPLACES useGhoulPoker as the
// data source. It contains NO poker logic: no applyAction, no aiDecision, no
// drive loop. It receives authoritative redacted snapshots and exposes the exact
// surface the existing App/scene already consume, so rendering code is unchanged.
//
// Animations are reconstructed by DIFFING consecutive snapshots (the "network
// interpolation" layer): pot increased on a seat -> chips fly; new board card ->
// deal; allin flipped true -> cinematic. The UI never learns it's networked.
// ============================================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSocket, ConnStatus } from './socket';
import { adaptTable, AdaptedView, orderedIndexOf } from './adapt';
import type { PublicTable, HandResult, RoomInfo, ProfilePayload } from './protocol';
import type { TableState, ActionType } from '../engine/table';

import type { SfxName } from '../hooks/useSoundEffects';
import type { TurnClock } from '../components/TurnRing';

export interface ChipFlight { key: number; from: number; to: number; color: number; fromBet?: boolean; toBet?: boolean; }
export interface ChatLine { id: number; name?: string; msg: string; sys?: boolean; }
export interface HistoryLine { id: number; name: string; action: string; amt: number; you: boolean; }

let uid = 1; const nextId = () => uid++;

const EMPTY_TABLE: TableState = {
  players: [], deck: [], board: [], pot: 0, toCall: 0, minRaise: 20,
  button: 0, turn: -1, stage: 'idle', lastRaiser: -1,
};

export function useGhoulNet(onSound?: (n: SfxName) => void) {
  const sfx = (n: SfxName) => { try { onSound?.(n); } catch { /* sound optional */ } };
  const sock = getSocket();

  // ---- rendered state (scene-shaped) ----
  const [state, setState] = useState<TableState>(EMPTY_TABLE);
  const [profile, setProfile] = useState<ProfilePayload | null>(null);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [history, setHistory] = useState<HistoryLine[]>([]);
  const [status, setStatus] = useState('Connecting to the trenches…');
  const [conn, setConn] = useState<ConnStatus>('connecting');
  const [latency, setLatency] = useState(0);

  // animation event state (same shapes the scene already uses)
  const [winners, setWinners] = useState<number[]>([]);
  const [winningCards, setWinningCards] = useState<string[]>([]);
  const [chipFlights, setChipFlights] = useState<ChipFlight[]>([]);
  const [potPulse, setPotPulse] = useState(0);
  const [winBurst, setWinBurst] = useState<{ seat: number; xp: number; key: number } | null>(null);
  const [allInCinematic, setAllInCinematic] = useState<{ seat: number; name: string; key: number } | null>(null);
  const [toast, setToast] = useState<{ text: string; kind: string } | null>(null);
  const [confettiKey, setConfettiKey] = useState(0);
  const [prompt, setPrompt] = useState<{ need: number; minRaise: number; maxRaise: number; strength: number } | null>(null);
  const [turnEndsAt, setTurnEndsAt] = useState<number | null>(null);
  // server-synced action clock (whoever is acting) + which seat it belongs to
  const [turnClock, setTurnClock] = useState<TurnClock | null>(null);
  const [turnSeatIdx, setTurnSeatIdx] = useState(-1);
  const [avatars, setAvatars] = useState<Record<number, string>>({});
  const [seated, setSeated] = useState(true);
  // optimistic input: the action you just tapped, until the server answers
  const [pending, setPending] = useState<ActionType | null>(null);
  const pendingTimer = useRef<number | null>(null);
  const latencyRef = useRef(0);

  const prevView = useRef<AdaptedView | null>(null);
  const lastHandNo = useRef<number>(-1);

  const showToast = useCallback((text: string, kind = '') => {
    setToast({ text, kind }); setTimeout(() => setToast(null), 1400);
  }, []);

  const flyChips = useCallback((from: number, to: number, count = 5, opts: { fromBet?: boolean; toBet?: boolean } = {}) => {
    sfx('chip_slide');
    const flights = Array.from({ length: count }, (_, i) => ({ key: nextId(), from, to, color: i % 5, ...opts }));
    setChipFlights((cf) => [...cf, ...flights]);
    setTimeout(() => {
      sfx('chip_land');
      if (to === -1 && !opts.toBet) setPotPulse((p) => p + 1);
      const keys = new Set(flights.map((f) => f.key));
      setChipFlights((cf) => cf.filter((f) => !keys.has(f.key)));
    }, 560);
  }, []);

  // ---- the snapshot handler: adapt + diff to reconstruct animations ----
  const onTable = useCallback((t: PublicTable) => {
    const view = adaptTable(t);
    const prev = prevView.current;

    // new hand → reset transient visuals, no stale-diff animations
    const isNewHand = t.handNo !== lastHandNo.current;
    if (isNewHand) {
      lastHandNo.current = t.handNo;
      setWinners([]); setWinningCards([]);
      prevView.current = null; // suppress diff burst on the fresh hand
    }

    // DIFF (only when we have a comparable previous frame from the same hand)
    if (prev && prev.state.players.length === view.state.players.length) {
      // chips: any seat whose committed bet increased → fly chips seat→pot
      view.state.players.forEach((p, i) => {
        const before = prev.state.players.find((x) => x.id === p.id);
        if (before && p.bet > before.bet) {
          const paid = p.bet - before.bet;
          const count = Math.max(2, Math.min(6, Math.round(paid / 40) + 2));
          flyChips(i, i, count, { toBet: true }); // seat → its spot on the felt
        }
        // all-in just flipped true → cinematic + stinger
        if (before && !before.allin && p.allin) {
          sfx('all_in_stinger');
          setAllInCinematic({ seat: i, name: p.name, key: nextId() });
          showToast('ALL IN', 'allin');
          setTimeout(() => setAllInCinematic(null), 1150);
        }
      });
      // street over: every bet on the felt slides into the middle
      const hadBets = prev.state.players.some((p) => p.bet > 0);
      const betsCleared = view.state.players.every((p) => p.bet === 0);
      if (hadBets && betsCleared) {
        prev.state.players.forEach((p) => {
          const i = view.state.players.findIndex((x) => x.id === p.id);
          if (p.bet > 0 && i >= 0) flyChips(i, -1, Math.max(2, Math.min(5, Math.round(p.bet / 60) + 2)), { fromBet: true });
        });
      }

      // board grew → a card was dealt (card_flip handled per-card in CryptoCard)
      if (view.state.board.length > prev.state.board.length) sfx('card_flip');
    }

    // turn prompt for the local player (server-authoritative; client only suggests UI)
    const you = view.state.players[0];
    if (you && t.turnSeatId === you.id) {
      const need = t.toCall - you.bet;
      setStatus(need > 0 ? `Your move. Call needs ◈${need}.` : 'Your move. You can check.');
      setPrompt({
        need,
        minRaise: Math.min(you.stack + you.bet, t.toCall + t.minRaise),
        maxRaise: you.stack + you.bet,
        strength: 0, // client does NOT compute hand strength (would leak/compute logic)
      });
    } else {
      setPrompt(null);
      const turnName = view.state.players.find((p) => p.id === t.turnSeatId)?.name;
      if (turnName) setStatus(`${turnName} is thinking…`);
      else if (t.stage === 'idle' || t.stage === 'showdown') setStatus('Waiting for the next hand…');
      else setStatus('Dealing…');
    }

    setTurnEndsAt(t.turnEndsAt);

    // ---- turn clock: computed off the SERVER's clock, so a wrong phone clock
    // can't make the ring lie. Only re-keyed when the turn actually changes.
    if (t.turnEndsAt != null && t.turnSeatId != null) {
      const total = t.turnMs ?? 20_000;
      const serverNow = t.serverNow ?? Date.now();
      const remain = Math.max(0, Math.min(total, t.turnEndsAt - serverNow - latencyRef.current / 2));
      const key = `${t.handNo}:${t.turnSeatId}:${t.turnEndsAt}`;
      setTurnClock((c) => (c && c.key === key ? c : { key, deadline: performance.now() + remain, total }));
      setTurnSeatIdx(orderedIndexOf(view, t.turnSeatId));
    } else {
      setTurnClock(null);
      setTurnSeatIdx(-1);
    }

    // any authoritative snapshot answers a pending tap
    if (pendingTimer.current) { clearTimeout(pendingTimer.current); pendingTimer.current = null; }
    setPending(null);

    setAvatars((a) => (JSON.stringify(a) === JSON.stringify(view.avatars) ? a : view.avatars));
    setSeated(view.seated);
    setState(view.state);
    prevView.current = view;
  }, [flyChips, showToast]);

  const onHandResult = useCallback((r: HandResult) => {
    const view = prevView.current;
    if (!view) return;
    const winnerIds = r.winners.map((w) => w.id);
    setWinners(winnerIds.map((id) => id)); // scene matches by id
    setWinningCards(r.winningCards);

    // map first winner to ordered seat index for burst + pot sweep
    const primary = r.winners[0];
    const seatIdx = orderedIndexOf(view, primary.id);
    const youWon = view.state.players[0]?.id === primary.id || winnerIds.includes(view.state.players[0]?.id);

    sfx('pot_collect');
    if (seatIdx >= 0) flyChips(-1, seatIdx, Math.max(5, Math.min(12, Math.round(primary.amount / 200) + 4)));
    setWinBurst({ seat: seatIdx, xp: youWon ? 70 : 0, key: nextId() });
    setTimeout(() => sfx('achievement_unlock'), 260);
    setTimeout(() => setWinBurst(null), 1600);

    const names = r.winners.map((w) => w.name).join(' & ');
    showToast(youWon ? 'YOU WIN' : `${names} WIN`, 'win');
    if (youWon) setConfettiKey((k) => k + 1);
    setHistory((h) => [{
      id: nextId(), name: names, you: youWon,
      action: r.handName ? `wins ${r.handName}` : 'wins (fold)', amt: primary.amount,
    }, ...h.slice(0, 49)]);
    setStatus(`${names} take${r.winners.length > 1 ? '' : 's'} the pot${r.handName ? ' — ' + r.handName : ''}.`);
  }, [flyChips, showToast]);

  // ---- wire socket once ----
  useEffect(() => {
    sock.on({
      onTable,
      onHandResult,
      onRoomInfo: (r: RoomInfo) => setRoom(r),
      onProfile: (p: ProfilePayload) => setProfile(p),
      onChat: (m) => setChat((c) => [...c.slice(-79), { id: nextId(), name: m.name, msg: m.msg, sys: m.id === 0 }]),
      onStatus: (s, lat) => { setConn(s); setLatency(lat); latencyRef.current = lat; },
      onError: (msg) => showToast(msg, 'allin'),
    });
  }, [onTable, onHandResult, showToast, sock]);

  // ---- public actions (thin pass-throughs to the server) ----
  const act = useCallback((type: ActionType, amount?: number) => {
    // instant feedback: lock the bar + buzz, then let the server confirm.
    // Double taps can't double-submit; a dropped packet unlocks after 2.5s.
    setPending(type);
    try { navigator.vibrate?.(type === 'fold' ? 8 : 14); } catch { /* not supported */ }
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    pendingTimer.current = window.setTimeout(() => { setPending(null); pendingTimer.current = null; }, 2500);
    sock.act(type, amount);
  }, [sock]);
  const sendChat = useCallback((msg: string) => sock.sendChat(msg), [sock]);
  const quickplay = useCallback((cb?: (code: string | null) => void) => sock.quickplay(cb || (() => {})), [sock]);
  const createRoom = useCallback((isPublic: boolean, cb?: (c: string | null) => void) => sock.createRoom(isPublic, cb || (() => {})), [sock]);
  const joinRoom = useCallback((code: string, cb?: (ok: boolean) => void) => sock.joinRoom(code, cb || (() => {})), [sock]);
  const ready = useCallback((v: boolean) => sock.ready(v), [sock]);
  const startGame = useCallback(() => sock.startGame(), [sock]);
  const leaveRoom = useCallback(() => { sock.leaveRoom(); setRoom(null); setState(EMPTY_TABLE); }, [sock]);
  const setName = useCallback((n: string) => sock.setName(n), [sock]);
  const register = useCallback((usr: string, pw: string, cb: (err: string | null) => void) => sock.register(usr, pw, cb), [sock]);
  const addBot = useCallback(() => sock.addBot(), [sock]);
  const setSpeed = useCallback((sp: 'normal' | 'fast' | 'turbo') => sock.setSpeed(sp), [sock]);
  const removeBot = useCallback((botId: number) => sock.removeBot(botId), [sock]);
  const practice = useCallback((cb?: (code: string | null) => void) => sock.practice(cb || (() => {})), [sock]);
  const login = useCallback((usr: string, pw: string, cb: (err: string | null) => void) => sock.login(usr, pw, cb), [sock]);
  const logout = useCallback(() => sock.logout(), [sock]);
  const fetchLeaderboard = useCallback((cb: (rows: import('./protocol').LeaderRow[]) => void) => sock.requestLeaderboard(cb), [sock]);

  return {
    // scene-shaped state (same surface as before)
    state, winners, winningCards, chipFlights, potPulse, winBurst, allInCinematic,
    toast, confettiKey, prompt, status, history, chat,
    bubble: null as null, xpGain: 0, missions: [] as any[], achievementUnlocked: false,
    isIdle: state.stage === 'idle',
    // networking surface
    profile, room, conn, latency, turnEndsAt, turnClock, turnSeatIdx, pending, avatars, seated,
    // actions
    act, sendChat, quickplay, createRoom, joinRoom, ready, startGame, leaveRoom, setName, fetchLeaderboard,
    register, login, logout, addBot, removeBot, practice, setSpeed,
  };
}
