// Minimal streamable-HTTP MCP client for Bug Match's MCP server. Sign in first (sign-in.mjs).
// Usage: node client.mjs list | node client.mjs call <tool> '<json args>'
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const URL_ = `https://mcp.atlassian.com/forge/${process.env.BUGMATCH_APP_ID || '0fa689f9-43d5-40b4-8586-2a4642eb6499'}`;
const { access_token } = JSON.parse(fs.readFileSync(path.join(DIR, 'token.json'), 'utf8'));
let session = null;
let id = 0;

async function rpc(method, params, notify = false) {
  const headers = {
    Authorization: `Bearer ${access_token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': '2025-06-18',
  };
  if (session) headers['Mcp-Session-Id'] = session;
  const body = notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++id, method, params };
  const res = await fetch(URL_, { method: 'POST', headers, body: JSON.stringify(body) });
  session = res.headers.get('mcp-session-id') || session;
  const text = await res.text();
  if (notify) return { status: res.status };
  if (!res.ok) return { status: res.status, error: text.slice(0, 500) };
  if ((res.headers.get('content-type') || '').includes('text/event-stream')) {
    const data = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).filter(Boolean);
    return JSON.parse(data[data.length - 1]);
  }
  return JSON.parse(text);
}

const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bugmatch-test', version: '1.0' } });
if (init.error || init.status) { console.log('INIT', JSON.stringify(init)); process.exit(1); }
console.log('SERVER', JSON.stringify(init.result?.serverInfo), 'protocol', init.result?.protocolVersion);
await rpc('notifications/initialized', {}, true);

const [cmd, tool, args] = process.argv.slice(2);
if (cmd === 'list') {
  const r = await rpc('tools/list', {});
  if (r.error || r.status) { console.log(JSON.stringify(r)); process.exit(1); }
  for (const t of r.result.tools) console.log(`- ${t.name}: ${(t.description || '').replace(/\s+/g, ' ').slice(0, 120)} | inputs: ${Object.keys(t.inputSchema?.properties || {}).join(', ')} | required: ${(t.inputSchema?.required || []).join(', ')}`);
} else if (cmd === 'call') {
  const t0 = Date.now();
  const r = await rpc('tools/call', { name: tool, arguments: JSON.parse(args || '{}') });
  console.log(`CALL ${tool} (${Date.now() - t0} ms)`);
  console.log(JSON.stringify(r.result ?? r, null, 1).slice(0, 3000));
}
