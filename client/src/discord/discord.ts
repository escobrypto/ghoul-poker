// ============================================================================
// Ghoul Poker as a Discord Activity.
//
// Inside Discord the game runs in an iframe on <client id>.discordsays.com and
// every network request has to go through Discord's proxy. Boot order:
//   1. remap our server + Discord's avatar CDN onto proxy paths (URL Mappings)
//   2. SDK handshake → OAuth code → our server trades it for a session
//   3. the normal socket connects with that session, and joins the table that
//      belongs to this voice-channel activity (everyone in the call lands together)
//
// Outside Discord none of this runs and the SDK is never even downloaded.
// ============================================================================
import type { DiscordSDK } from '@discord/embedded-app-sdk';

const params = new URLSearchParams(location.search);
/** Discord launches activities with ?frame_id=… — the reliable "am I in Discord" check */
export const IN_DISCORD = params.has('frame_id');

const CLIENT_ID: string = (import.meta as any).env?.VITE_DISCORD_CLIENT_ID || '';
const SERVER_URL: string = (import.meta as any).env?.VITE_SERVER_URL || 'http://localhost:8080';

/** proxy prefixes — must match Developer Portal → Activities → URL Mappings */
export const MAP_SERVER = '/server';
export const MAP_CDN = '/discord-cdn';

let sdk: DiscordSDK | null = null;
let instanceId: string | null = null;
let lastPresence = '';
let lastPresenceAt = 0;

export const discordInstanceId = () => instanceId;

/** Discord avatars live on cdn.discordapp.com, which the activity sandbox blocks — route via the proxy */
export function avatarUrl(url?: string | null): string | null {
  if (!url) return null;
  if (IN_DISCORD) return url.replace(/^https:\/\/cdn\.discordapp\.com/, MAP_CDN);
  return url;
}

export async function bootDiscord(onStep?: (msg: string) => void): Promise<void> {
  if (!CLIENT_ID) throw new Error('VITE_DISCORD_CLIENT_ID is not set on the website build.');
  onStep?.('Opening the trench door…');
  const { DiscordSDK, patchUrlMappings, Common } = await import('@discord/embedded-app-sdk');

  // every request to our game server (fetch + the socket's WebSocket) goes via /server
  const serverHost = new URL(SERVER_URL).host;
  patchUrlMappings([{ prefix: MAP_SERVER, target: serverHost }], { patchFetch: true, patchWebSocket: true, patchXhr: true });

  sdk = new DiscordSDK(CLIENT_ID);
  await sdk.ready();
  instanceId = sdk.instanceId;

  // poker on a phone plays best sideways
  sdk.commands.setOrientationLockState({
    lock_state: Common.OrientationLockStateTypeObject.LANDSCAPE,
    picture_in_picture_lock_state: Common.OrientationLockStateTypeObject.LANDSCAPE,
    grid_lock_state: Common.OrientationLockStateTypeObject.UNLOCKED,
  }).catch(() => { /* desktop / older clients */ });

  onStep?.('Checking your Discord ID…');
  const { code } = await sdk.commands.authorize({
    client_id: CLIENT_ID,
    response_type: 'code',
    state: '',
    prompt: 'none',
    scope: ['identify', 'guilds', 'rpc.activities.write'],
  });

  const res = await fetch(`${SERVER_URL}/api/discord/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token || !data.token) throw new Error(data.error || `Sign-in failed (${res.status})`);

  const auth = await sdk.commands.authenticate({ access_token: data.access_token });
  if (!auth) throw new Error('Discord did not accept the sign-in');

  // hand the game session to the normal socket auth (same key it already reads)
  try {
    localStorage.setItem('ghoul_token', data.token);
    localStorage.removeItem('ghoul_name');
    sessionStorage.removeItem('ghoul_room');
  } catch { /* storage blocked: socket falls back to a guest, still playable */ }
  onStep?.('Pulling up a chair…');
}

/** Discord's own "invite friends to this activity" sheet */
export function openInvite() {
  sdk?.commands.openInviteDialog().catch(() => {});
}

/** Rich presence on the player's profile/member list: "Hand #12 · 4 ghouls at the table" */
export function setPresence(details: string, state: string, partySize: number, partyMax: number) {
  if (!sdk) return;
  const key = `${details}|${state}|${partySize}`;
  const now = Date.now();
  if (key === lastPresence || now - lastPresenceAt < 8000) return; // Discord rate-limits presence
  lastPresence = key; lastPresenceAt = now;
  sdk.commands.setActivity({
    activity: {
      type: 0,
      details: details.slice(0, 120),
      state: state.slice(0, 120),
      party: instanceId ? { id: instanceId.slice(0, 120), size: [Math.max(1, partySize), Math.max(partySize, partyMax)] } : undefined,
    },
  } as any).catch(() => {});
}
