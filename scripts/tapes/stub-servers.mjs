// Answers for the example addresses in the tapes, so that a recording needs no
// server and shows nobody's real one. _preamble.sh loads it into the installer
// with NODE_OPTIONS=--import. Other addresses go to the network as usual.
const BRIDGE = 'https://your-mcp-bridge.up.railway.app';
const API = 'https://your-automem.up.railway.app';

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function answer(url) {
  const { origin, pathname } = new URL(url);
  if (origin === API) {
    if (pathname !== '/health') return json({ status: 'success', results: [], count: 0 });
    return json({ status: 'healthy', falkordb: 'connected', qdrant: 'connected', memory_count: 0, graph: 'memories' });
  }
  if (origin !== BRIDGE) return undefined;
  if (pathname === '/health') return json({ status: 'ok' });
  if (pathname.startsWith('/.well-known/oauth-protected-resource')) {
    return json({ resource: `${BRIDGE}/mcp`, authorization_servers: [`${BRIDGE}/`], resource_name: 'AutoMem' });
  }
  if (pathname === '/mcp') {
    const metadata = `${BRIDGE}/.well-known/oauth-protected-resource/mcp`;
    return json({ error: 'unauthorized' }, 401, { 'www-authenticate': `Bearer resource_metadata="${metadata}"` });
  }
  return json({ error: 'not found' }, 404);
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => answer(String(input?.url ?? input)) ?? realFetch(input, init);
