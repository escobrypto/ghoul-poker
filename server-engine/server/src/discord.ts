// ============================================================================
// Discord Activity sign-in.
// The Activity (running inside Discord) gets a one-time OAuth `code` from the
// Embedded App SDK and POSTs it here. We trade it for an access token with our
// client secret (which never leaves the server), read the player's Discord
// identity, and hand back BOTH the access token (the SDK needs it to finish
// authenticating) and a normal Ghoul Poker session token. From then on the
// socket authenticates exactly like any signed-in player.
// ============================================================================
import type { IncomingMessage, ServerResponse } from 'http';
import type { Store } from './Store.js';

const CLIENT_ID = process.env.DISCORD_CLIENT_ID || process.env.VITE_DISCORD_CLIENT_ID || '';
const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || '';
const API = 'https://discord.com/api/v10';

export const discordEnabled = () => !!(CLIENT_ID && CLIENT_SECRET);
export const discordOrigin = () => (CLIENT_ID ? `https://${CLIENT_ID}.discordsays.com` : null);

/** Discord ids are snowflakes, avatar hashes are hex — anything else is refused */
export function discordAvatarUrl(user: { id: string; avatar?: string | null; discriminator?: string }): string | null {
  if (!/^\d{5,25}$/.test(user.id)) return null;
  if (user.avatar && /^(a_)?[0-9a-f]{8,64}$/.test(user.avatar)) {
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`;
  }
  // no custom avatar: Discord's default blurple ghost-of-a-logo, picked from the id
  const idx = Number((BigInt(user.id) >> 22n) % 6n);
  return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
}

// tiny per-IP limiter: token exchange is cheap to abuse
const hits = new Map<string, { n: number; reset: number }>();
function limited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now > h.reset) { hits.set(ip, { n: 1, reset: now + 60_000 }); return false; }
  return ++h.n > 20;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (now > v.reset) hits.delete(k); }, 120_000).unref();

function readJson(req: IncomingMessage, max = 4096): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > max) { reject(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { resolve(body ? JSON.parse(body) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

export async function handleDiscordToken(req: IncomingMessage, res: ServerResponse, store: Store) {
  if (!discordEnabled()) return send(res, 503, { error: 'Discord sign-in is not configured on this server' });
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (limited(ip)) return send(res, 429, { error: 'Slow down' });

  let code = '';
  try { code = String((await readJson(req))?.code || ''); } catch { return send(res, 400, { error: 'Bad request' }); }
  if (!code || code.length > 200) return send(res, 400, { error: 'Missing code' });

  try {
    const tok = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'authorization_code', code }),
    });
    const tj: any = await tok.json().catch(() => ({}));
    if (!tok.ok || !tj.access_token) {
      console.log('discord: code exchange failed', tok.status, tj?.error);
      return send(res, 401, { error: 'Discord sign-in failed' });
    }
    const me = await fetch(`${API}/users/@me`, { headers: { Authorization: `Bearer ${tj.access_token}` } });
    const user: any = await me.json().catch(() => ({}));
    if (!me.ok || !user?.id) return send(res, 401, { error: 'Could not read your Discord profile' });

    const display = String(user.global_name || user.username || 'Ghoul');
    const r = await store.loginWithProvider('discord', String(user.id), display, discordAvatarUrl(user));
    if (!r.ok) return send(res, 500, { error: r.error });
    await store.grantFounderIfEligible(r.account.id); // a returning player may already qualify
    return send(res, 200, { access_token: tj.access_token, token: r.sessionToken });
  } catch (e) {
    console.error('discord: token route failed', e);
    return send(res, 502, { error: 'Discord is unreachable right now' });
  }
}
