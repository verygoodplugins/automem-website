// Static pages render against an empty build database, which has to be migrated
// or every page is EmDash's error message. Set this only for the prerenderer: a
// build-wide setting would end up in the live worker. It has to be a plugin,
// because Astro ignores `define` under `vite.environments.prerender`.
export function prerenderMigrations() {
  return {
    name: 'automem:prerender-migrations',
    apply: 'build',
    configEnvironment(name) {
      if (name !== 'prerender') return;
      return { define: { 'import.meta.env.EMDASH_MIGRATIONS_MODE': JSON.stringify('auto') } };
    },
  };
}
