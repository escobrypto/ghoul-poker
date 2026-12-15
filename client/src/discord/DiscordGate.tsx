// Splash shown while the Activity signs in with Discord, then the normal app.
import { useEffect, useState } from 'react';
import { bootDiscord } from './discord';

let bootOnce: Promise<void> | null = null;

export default function DiscordGate({ children }: { children: React.ReactNode }) {
  const [step, setStep] = useState('Opening the trench door…');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = () => {
    setError(null);
    bootOnce = bootOnce ?? bootDiscord(setStep);
    bootOnce.then(() => setReady(true)).catch((e) => { bootOnce = null; setError(String(e?.message || e)); });
  };
  useEffect(run, []);

  if (ready) return <>{children}</>;
  return (
    <div className="discord-gate">
      <img src="/assets/ui/logo.png" alt="GHOUL POKER" className="dg-logo" />
      {error ? (
        <>
          <div className="dg-msg err">{error}</div>
          <button className="gbtn call" onClick={run}>TRY AGAIN</button>
        </>
      ) : (
        <>
          <div className="net-spinner" />
          <div className="dg-msg">{step}</div>
        </>
      )}
    </div>
  );
}
