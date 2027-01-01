// The star count in the site header. The build asks GitHub once and bakes the
// answer into every page, so visitors' browsers never call GitHub.

// Shown in development, and when GitHub doesn't answer during a build.
export const LAST_KNOWN_STARS = 840;

const REPO_API = 'https://api.github.com/repos/verygoodplugins/automem';

export async function githubStars({
  fetchImpl = fetch,
  token = process.env.GITHUB_TOKEN,
  log = console.log,
} = {}) {
  try {
    const response = await fetchImpl(REPO_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);

    const { stargazers_count: count } = await response.json();
    if (!Number.isInteger(count) || count <= 0) throw new Error('GitHub sent no star count');

    log(`[github-stars] ${count} stars`);
    return count;
  } catch (error) {
    // An old number is better than a failed deploy.
    log(`[github-stars] Using the last known count, ${LAST_KNOWN_STARS}: ${error.message}`);
    return LAST_KNOWN_STARS;
  }
}
