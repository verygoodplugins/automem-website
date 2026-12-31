import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pins } from "./helpers/source-pins.mjs";

const rootUrl = new URL("../", import.meta.url);
const sourceUrl = (path) => new URL(path, rootUrl);
const readSource = (path) => readFile(sourceUrl(path), "utf8");

test("robots.txt declares Content Signals for agents", async () => {
  const robots = await readSource("public/robots.txt");

  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Content-Signal: ai-train=yes, search=yes, ai-input=yes$/m);
  assert.match(robots, /^Sitemap: https:\/\/automem\.ai\/sitemap-index\.xml$/m);
});

test("agent readiness helper serves homepage markdown and discovery Link headers", async () => {
  const helperUrl = sourceUrl("src/lib/agent-readiness.mjs");
  assert.equal(existsSync(helperUrl), true, "expected src/lib/agent-readiness.mjs to exist");

  const helper = await import(helperUrl.href);
  const markdown = helper.getHomepageMarkdown();
  assert.match(markdown, /^---\ntitle: AutoMem/m);
  assert.match(markdown, /# AutoMem/);
  assert.match(markdown, /https:\/\/automem\.ai\/docs\//);

  const markdownResponse = helper.createHomepageMarkdownResponse("GET");
  assert.equal(markdownResponse.status, 200);
  assert.equal(markdownResponse.headers.get("Content-Type"), "text/markdown; charset=utf-8");
  assert.equal(markdownResponse.headers.get("Vary"), "Accept");
  assert.equal(markdownResponse.headers.get("Content-Signal"), "ai-train=yes, search=yes, ai-input=yes");
  assert.ok(Number(markdownResponse.headers.get("x-markdown-tokens")) > 0);
  assert.equal(await markdownResponse.text(), markdown);

  const htmlResponse = new Response("<!doctype html>", {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
  const linkedResponse = helper.withAgentDiscoveryHeaders(htmlResponse, new URL("https://automem.ai/"));
  const linkHeader = linkedResponse.headers.get("Link");

  assert.match(linkHeader, /<\/\.well-known\/api-catalog>; rel="api-catalog"/);
  assert.match(linkHeader, /<\/llms\.txt>; rel="describedby"/);
  assert.match(linkHeader, /<\/auth\.md>; rel="describedby"/);
  assert.equal(linkedResponse.headers.get("Vary"), "Accept");
  assert.ok(linkHeader.includes(
    '</openapi.json>; rel="service-desc"; type="application/json"; anchor="https://github.com/verygoodplugins/automem"'
  ));
  assert.equal(markdownResponse.headers.get("Link"), linkHeader);
  assert.ok(markdown.includes("https://automem.ai/openapi.json"));
});

test("API catalog is a truthful docs catalog, not fake OAuth metadata", async () => {
  const helperUrl = sourceUrl("src/lib/agent-readiness.mjs");
  assert.equal(existsSync(helperUrl), true, "expected src/lib/agent-readiness.mjs to exist");

  const { getApiCatalog } = await import(helperUrl.href);
  const catalog = getApiCatalog();
  const serialized = JSON.stringify(catalog);

  assert.ok(Array.isArray(catalog.linkset));
  const server = catalog.linkset.find(item => item.anchor === "https://github.com/verygoodplugins/automem");
  assert.ok(server["service-desc"].some(link =>
    link.href === "https://automem.ai/openapi.json" && link.type === "application/json"));
  assert.match(serialized, /https:\/\/automem\.ai\/docs\/reference\/api\/direct-vs-mcp\//);
  assert.match(serialized, /https:\/\/automem\.ai\/docs\/operations\/health\//);
  assert.doesNotMatch(serialized, /token_endpoint|authorization_endpoint|jwks_uri/);
});

test("openapi.json describes the self-hosted API and not this website", async () => {
  const spec = JSON.parse(await readSource("public/openapi.json"));
  const serialized = JSON.stringify(spec);

  assert.equal(spec.openapi, "3.1.0");
  const release = pins["verygoodplugins/automem"].releases.find(r => r.version === spec.info.version);
  assert.ok(release, "describe a published server release");
  assert.ok(spec.info.description.includes(release.sha));
  for (const path of ["public/llms.txt", "public/auth.md"]) {
    assert.ok((await readSource(path)).includes("https://automem.ai/openapi.json"), path);
  }
  assert.equal(spec.servers.length, 1);
  assert.equal(spec.servers[0].url, "{baseUrl}");
  assert.equal(
    spec.servers[0].variables.baseUrl.default,
    "http://localhost:8001",
  );
  assert.doesNotMatch(
    serialized,
    /https:\/\/automem\.ai\/(memory|recall|health|oauth)/,
  );
  assert.equal(spec.components.securitySchemes.oauth2, undefined);
  assert.equal(spec.components.securitySchemes.bearerAuth.scheme, "bearer");
  assert.deepEqual(spec.components.schemas.Error.required, [
    "status",
    "code",
    "message",
  ]);
  assert.deepEqual(spec.components.schemas.StoreMemoryRequest.required, [
    "content",
  ]);
  assert.equal(
    spec.components.schemas.StoreMemoryRequest.properties.supersedes_memory_id,
    undefined,
  );
  assert.equal(
    spec.paths["/recall"].get.parameters.some((parameter) =>
      parameter.$ref?.includes("RecallQuery"),
    ),
    true,
  );
  assert.equal(
    spec.paths["/recall"].get.parameters.some(
      (parameter) => parameter.name === "format",
    ),
    false,
  );
  assert.equal(spec.paths["/health"].get.security.length, 0);

  assert.deepEqual(spec.components.schemas.Memory.properties.metadata.type, ["object", "null"]);
  assert.equal(spec.components.schemas.StoreMemoryRequest.properties.metadata.type, "object");
  assert.match(spec.components.parameters.RecallQueries.description, /replaces `query`/);
  assert.ok(spec.paths["/memory"].post.responses["503"]);
  assert.ok(spec.components.schemas.RecallResponse.properties.score_weights);
  const admin = spec.paths["/admin/sync"].post.security;
  assert.ok(admin.some(option => option.bearerAuth && option.adminToken));
  assert.ok(admin.every(option => Object.keys(option).length === 2));
  assert.deepEqual(spec.paths["/backup"].get.security.map(option => Object.keys(option)).flat().sort(),
    ["adminApiKey", "adminToken", "adminTokenQuery"]);

  const methods = new Set();
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const method of Object.keys(item)) {
      if (method === "parameters") continue;
      methods.add(`${method.toUpperCase()} ${path}`);
    }
  }
  for (const route of [
    "POST /memory",
    "POST /memory/batch",
    "GET /memory/{memory_id}",
    "PATCH /memory/{memory_id}",
    "DELETE /memory/{memory_id}",
    "GET /memory/by-tag",
    "DELETE /memory/by-tag",
    "POST /associate",
    "GET /recall",
    "GET /startup-recall",
    "GET /analyze",
    "GET /memories/{memory_id}/related",
    "POST /admin/reembed",
    "POST /admin/sync",
    "GET /backup",
    "POST /consolidate",
    "GET /consolidate/status",
    "GET /enrichment/status",
    "POST /enrichment/reprocess",
    "GET /graph/snapshot",
    "GET /graph/neighbors/{memory_id}",
    "GET /graph/stats",
    "GET /graph/types",
    "GET /graph/relations",
    "GET /stream",
    "GET /stream/status",
    "GET /entities",
    "GET /entities/audit",
    "GET /entities/merge-candidates",
    "GET /entity/{slug}",
    "POST /entity/{slug}/merge",
    "GET /health",
    "GET /viewer/",
    "GET /viewer/{path}",
  ]) {
    assert.equal(methods.has(route), true, `missing ${route}`);
  }
});

test("auth.md is self-contained and does not claim hosted agent OAuth", async () => {
  const authUrl = sourceUrl("public/auth.md");
  assert.equal(existsSync(authUrl), true, "expected public/auth.md to exist");

  const authMd = await readFile(authUrl, "utf8");

  assert.match(authMd, /^# auth\.md$/m);
  assert.match(authMd, /does not issue OAuth credentials/i);
  assert.match(authMd, /self-hosted AutoMem/i);
});

test("Agent Skills index points to a digest-verified skill artifact", async () => {
  const indexUrl = sourceUrl("public/.well-known/agent-skills/index.json");
  const skillUrl = sourceUrl("public/.well-known/agent-skills/use-automem-docs/SKILL.md");
  assert.equal(existsSync(indexUrl), true, "expected Agent Skills index to exist");
  assert.equal(existsSync(skillUrl), true, "expected Agent Skills artifact to exist");

  const indexText = await readFile(indexUrl, "utf8");
  const skillText = await readFile(skillUrl, "utf8");
  const index = JSON.parse(indexText);

  assert.equal(index.$schema, "https://schemas.agentskills.io/discovery/0.2.0/schema.json");
  assert.equal(index.skills.length, 1);

  const [skill] = index.skills;
  const digest = createHash("sha256").update(skillText).digest("hex");
  assert.equal(skill.name, "use-automem-docs");
  assert.equal(skill.type, "skill-md");
  assert.equal(skill.url, "https://automem.ai/.well-known/agent-skills/use-automem-docs/SKILL.md");
  assert.equal(skill.digest, `sha256:${digest}`);
});

test("Pages worker routes include homepage and API catalog for agent negotiation", async () => {
  const bundler = await readSource("scripts/bundle-worker.mjs");

  assert.match(bundler, /'\/'/);
  assert.match(bundler, /'\/\.well-known\/api-catalog'/);
});

test("middleware canonicalizes the trailing-slash blog index", async () => {
  const middleware = await readSource("src/middleware.ts");

  assert.match(middleware, /url\.pathname === ['"]\/blog\/['"]/);
  assert.match(middleware, /canonicalBlogUrl\.pathname = ['"]\/blog['"]/);
  assert.match(middleware, /status:\s*308/);
  assert.match(middleware, /['"]Cache-Control['"]:\s*['"]no-store/);
});

test("homepage is server-rendered so middleware can negotiate markdown", async () => {
  const homepage = await readSource("src/pages/index.astro");

  assert.match(homepage, /export const prerender = false;/);
});
