import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LAST_KNOWN_STARS, githubStars } from '../src/lib/github-stars.mjs';

const repo = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const quiet = { log: () => {}, token: undefined };
const answers = (body, init) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), init);

test('the star count comes from GitHub', async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return new Response(JSON.stringify({ stargazers_count: 1234 }));
  };

  assert.equal(await githubStars({ ...quiet, fetchImpl }), 1234);
  assert.equal(request.url, 'https://api.github.com/repos/verygoodplugins/automem');
  assert.equal(request.options.headers.Authorization, undefined);
  // A slow answer must not hold up a deploy.
  assert.ok(request.options.signal instanceof AbortSignal);

  await githubStars({ ...quiet, token: 'test-token', fetchImpl });
  assert.equal(request.options.headers.Authorization, 'Bearer test-token');
});

test('the build uses the last known count when GitHub gives no usable answer', async () => {
  const failures = {
    offline: async () => { throw new TypeError('fetch failed'); },
    'rate limited': answers({ message: 'API rate limit exceeded' }, { status: 403 }),
    'not JSON': answers('<html>'),
    'no count': answers({}),
    zero: answers({ stargazers_count: 0 }),
    text: answers({ stargazers_count: '<b>9</b>' }),
  };

  for (const [name, fetchImpl] of Object.entries(failures)) {
    const lines = [];
    assert.equal(await githubStars({ fetchImpl, token: 'test-token', log: (line) => lines.push(line) }), LAST_KNOWN_STARS, name);
    assert.equal(lines.length, 1, name);
    assert.doesNotMatch(lines[0], /test-token/u, name);
  }
});

test('the header shows the count from the build, and production builds can ask GitHub', async () => {
  const navigation = await repo('src/components/Navigation.astro');
  assert.match(navigation, /\{__GITHUB_STARS__\.toLocaleString\('en-US'\)\}/u);
  assert.match(await repo('astro.config.mjs'), /__GITHUB_STARS__: JSON\.stringify\(isBuilding \? await githubStars\(\) : LAST_KNOWN_STARS\)/u);

  // GitHub limits anonymous requests per address, and Actions runners share theirs.
  const build = (await repo('.github/workflows/deploy.yml')).match(/- name: Build\n[\s\S]*?\n\n/u)[0];
  assert.match(build, /GITHUB_TOKEN: \$\{\{ github\.token \}\}/u);
});
