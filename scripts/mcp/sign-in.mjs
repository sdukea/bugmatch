// Sign in to Bug Match's MCP server (OAuth 2.1: dynamic client registration + PKCE).
// Run: node scripts/mcp/sign-in.mjs, open the URL it writes to auth-url.txt, approve.
// Writes the token to token.json next to this script; never prints it.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_ID = process.env.BUGMATCH_APP_ID || '0fa689f9-43d5-40b4-8586-2a4642eb6499';
const RESOURCE = `https://mcp.atlassian.com/forge/${APP_ID}`;
// The authorization server is read from the resource's metadata, as MCP clients do.
const meta = await (await fetch(RESOURCE.replace('https://mcp.atlassian.com/', 'https://mcp.atlassian.com/.well-known/oauth-protected-resource/'))).json();
const AS = meta.authorization_servers[0];
const PORT = 8765;
const REDIRECT = `http://localhost:${PORT}/callback`;

const reg = await fetch(`${AS}/dcr/register`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    client_name: 'Bug Match MCP test',
    redirect_uris: [REDIRECT],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  }),
});
const client = await reg.json();
if (!reg.ok) { console.error('register failed', reg.status, JSON.stringify(client)); process.exit(1); }

const verifier = crypto.randomBytes(48).toString('base64url');
const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
const state = crypto.randomBytes(16).toString('hex');
const url = new URL('https://auth.atlassian.com/authorize');
url.search = new URLSearchParams({
  response_type: 'code', client_id: client.client_id, redirect_uri: REDIRECT,
  code_challenge: challenge, code_challenge_method: 'S256', state, resource: RESOURCE,
}).toString();
fs.writeFileSync(path.join(DIR, 'auth-url.txt'), url.toString());
console.log('AUTH_URL_WRITTEN');

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, REDIRECT);
  if (u.pathname !== '/callback') { res.end(); return; }
  if (u.searchParams.get('state') !== state) { res.end('state mismatch'); console.error('state mismatch'); return; }
  const code = u.searchParams.get('code');
  if (!code) { res.end('no code: ' + u.searchParams.get('error')); console.error('error', u.searchParams.get('error'), u.searchParams.get('error_description')); server.close(); return; }
  const tok = await fetch('https://auth.atlassian.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: client.client_id, code_verifier: verifier, resource: RESOURCE }),
  });
  const body = await tok.json();
  if (!tok.ok) { res.end('token exchange failed'); console.error('token failed', tok.status, JSON.stringify(body).slice(0, 300)); server.close(); return; }
  fs.writeFileSync(path.join(DIR, 'token.json'), JSON.stringify({ ...body, client_id: client.client_id }), { mode: 0o600 });
  res.end('Bug Match MCP test: signed in. You can close this tab.');
  console.log('TOKEN_SAVED scope=' + (body.scope || '') + ' expires_in=' + body.expires_in);
  server.close();
});
server.listen(PORT, '127.0.0.1');
