# auth.md

AutoMem's public website at `https://automem.ai` is a marketing and documentation
site. It does not issue OAuth credentials, register agents, or expose a hosted
AutoMem API from this domain.

Agents should use the API base URL and credentials for the user's own AutoMem
deployment. Self-hosted AutoMem deployments use bearer-token authentication as
documented in the authentication reference.

## Agent Audience

This file is for coding agents, browser agents, and MCP-capable assistants that
need to understand how to authenticate with AutoMem deployments.

## Authentication Model

- Website origin: `https://automem.ai`
- Website role: documentation and discovery
- Hosted agent registration on this origin: not provided
- Production API on this origin: not provided
- Self-hosted API authentication: bearer token
- Relevant docs: https://automem.ai/docs/reference/authentication/

## Credential Use

For self-hosted AutoMem, configure clients with the deployment-specific API URL
and token. Do not send credentials to `https://automem.ai` unless a future
document explicitly states that this domain is acting as the API resource server.

## Machine-readable API

https://automem.ai/openapi.json describes the self-hosted AutoMem HTTP API.
Set `baseUrl` to the deployment origin, such as `http://localhost:8001`.
Send its `AUTOMEM_API_TOKEN` in the Authorization header as a bearer token.
Use the separate MCP bridge URL and OAuth flow only for remote MCP clients.

A protected API route returns 401 for a missing or invalid client key. If
the deployment itself has no API token configured, it returns 503. For
example, an unauthorized request can return this JSON body.

```json
{"status":"error","code":401,"message":"Unauthorized"}
```

## Related Resources

- OpenAPI: https://automem.ai/openapi.json
- Quick start: https://automem.ai/docs/getting-started/quick-start/
- API reference: https://automem.ai/docs/reference/api/direct-vs-mcp/
- MCP client setup: https://automem.ai/docs/cli/setup/
