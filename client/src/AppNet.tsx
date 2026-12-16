import { useEffect, useState } from 'react';
// Networked App — the production multiplayer client. Switches between the Lobby
// and the live table based on whether a started room exists. The table scene and
// all its components are UNCHANGED; only the data source moved to the server.
import { useGhoulNet } from './net/useGhoulNet';
import { useSoundEffects } from './hooks/useSoundEffects';
import GhoulPokerTableScene from './components/GhoulPokerTableScene';
import ActionBar from './components/ActionBar';
import { ParticleField, Confetti } from './components/FX';
import ShaderBackground from './components/ShaderBackground';
import { ChatPanel, HistoryPanel, Toast } from './components/Panels';
import Lobby from './components/Lobby';
import { ReconnectScreen, LatencyBadge } from './components/NetOverlay';
import SpeedPill from './components/SpeedPill';
import { IN_DISCORD, openInvite, setPresence } from './discord/discord';
import './styles/app.css';

export default function AppNet() {
  const sound = useSoundEffects();
  const g = useGhoulNet(sound.play);
  const [showChat, setShowChat] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  const inGame = !!g.room?.started && g.state.players.length > 0;
  const you = g.state.players.find((p) => p.you);

  // Discord rich presence: friends see what you're up to and can hop in
  const humans = g.room?.players.filter((p) => !p.isBot).length ?? 1;
  const seatsUsed = g.room?.players.length ?? 1;
  useEffect(() => {
    if (!IN_DISCORD) return;
    if (inGame) setPresence(`Hand #${g.state.handNo || 1} · pot ${g.state.pot.toLocaleString()}`, `${humans} ghoul${humans === 1 ? '' : 's'} at the table`, seatsUsed, g.room?.maxSeats ?? 6);
    else setPresence('Pulling up chairs', 'Waiting to deal', seatsUsed, g.room?.maxSeats ?? 6);
  }, [inGame, g.state.handNo, g.state.pot, humans, seatsUsed, g.room?.maxSeats]);

  return (
    <>
      {/* the table covers the backdrop in-game: freeze it there to free the GPU */}
      <ShaderBackground paused={inGame} />
      <ParticleField paused={inGame} />
      <ReconnectScreen conn={g.conn} />
      {!inGame && <div className="topright-net"><LatencyBadge conn={g.conn} latency={g.latency} /></div>}

      {!inGame ? (
        <div className="screen screen-lobby" key="lobby">
        <Lobby
          profile={g.profile}
          room={g.room}
          conn={g.conn}
          latency={g.latency}
          onQuickplay={() => g.quickplay()}
          onCreate={(pub) => g.createRoom(pub)}
          onJoin={(code) => g.joinRoom(code)}
          onReady={(v) => g.ready(v)}
          onStart={() => g.startGame()}
          onLeave={() => g.leaveRoom()}
          onSetName={(n) => g.setName(n)}
          onAddBot={g.addBot}
          onRemoveBot={g.removeBot}
          onPractice={() => g.practice()}
          onRegister={g.register}
          onLogin={g.login}
          onLogout={g.logout}
          fetchLeaderboard={g.fetchLeaderboard}
        />
        </div>
      ) : (
        <div className="app app-immersive screen screen-table" key="table">
          <header className="topbar net-topbar">
            <div className="brand">
              <img src="/assets/ui/logo.png" className="topbar-logo" alt="GHOUL POKER" />
              <small className="roomtag">ROOM {g.room?.code}</small>
            </div>
            <div className="tablemeta">
              <span className="tm-stakes">NL HOLD'EM ◆ <b>10 / 20</b> ◆ </span>HAND #{g.state.handNo || '—'}
            </div>
            <SpeedPill
              speed={g.room?.speed ?? 'normal'}
              isHost={!!g.profile && g.profile.id === g.room?.hostId}
              onChange={g.setSpeed}
            />
            <LatencyBadge conn={g.conn} latency={g.latency} />
            {IN_DISCORD
              ? <button className="gbtn invite leave-btn" onClick={openInvite}>INVITE</button>
              : <button className="gbtn fold leave-btn" onClick={() => g.leaveRoom()}>LEAVE TABLE</button>}
          </header>

          <main className="center">
            <div className="table-area">
              <GhoulPokerTableScene
                state={g.state}
                winners={g.winners}
                winningCards={g.winningCards}
                bubble={g.bubble}
                chipFlights={g.chipFlights}
                potPulse={g.potPulse}
                winBurst={g.winBurst}
                allInCinematic={g.allInCinematic}
                onCardFlip={() => sound.play('card_flip')}
                turnClock={g.turnClock}
                avatars={g.avatars}
              />
              {!g.seated && <div className="sitout-banner">🪑 You've got a seat — dealt in next hand</div>}
            </div>
            <ActionBar
              isIdle={!g.prompt}
              prompt={g.prompt}
              status={g.status}
              youStack={you?.stack ?? 0}
              pot={g.state.pot}
              onDeal={() => { /* server auto-deals next hand; no client deal */ }}
              onAct={g.act}
              allInActive={!!g.allInCinematic}
              hideDeal
              clock={g.prompt ? g.turnClock : null}
              pending={g.pending}
              inHand={!!you && !you.folded && !you.allin && g.state.stage !== 'idle' && g.state.stage !== 'showdown'}
              owe={you ? Math.max(0, g.state.toCall - you.bet) : 0}
              handNo={g.state.handNo}
            />
          </main>

          {/* AAA mode: the table IS the screen — chat/history are popouts */}
          <button className={`overlay-toggle chat-toggle${showChat ? ' on' : ''}`} onClick={() => setShowChat((v) => !v)}>
            CHAT 💬
          </button>
          {showChat && (
            <div className="overlay chat-overlay">
              <button className="overlay-close" onClick={() => setShowChat(false)}>✕</button>
              <ChatPanel chat={g.chat} onSend={g.sendChat} onEmote={(e) => g.sendChat(e)} />
            </div>
          )}
          <button className={`overlay-toggle history-toggle${showHistory ? ' on' : ''}`} onClick={() => setShowHistory((v) => !v)}>
            ☠ HISTORY
          </button>
          {showHistory && (
            <div className="overlay history-overlay">
              <button className="overlay-close" onClick={() => setShowHistory(false)}>✕</button>
              <HistoryPanel history={g.history} />
            </div>
          )}
        </div>
      )}

      <Toast toast={g.toast} />
      <Confetti trigger={g.confettiKey} />
    </>
  );
}
