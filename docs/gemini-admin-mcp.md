# Gemini Admin 2 — Media Web Indonesia

## Endpoint
`https://kdlrobdzlxpjlkxbvzsd.supabase.co/functions/v1/media-admin-mcp`

MCP transport: Streamable HTTP (JSON-RPC POST), protocol version `2025-03-26`.

## Security
- Supabase Edge Function JWT verification is enabled.
- Calls must carry a valid Supabase Auth access token for an account authorized by the existing `bbweb_private.is_admin()` RLS policy.
- The function uses the caller JWT with the Supabase anon/publishable key. It does not use or expose the service-role key.
- Data access is restricted to `public.media_articles`; no access to `bbweb_articles`, store/order tables, or account administration.
- No delete tool is exposed.
- Gemini Connected Apps currently requires a supported authentication flow. Do not paste a service-role key or anon key as a substitute for an admin access token.

## Tools
- `media_list_articles`
- `media_get_article`
- `media_create_article`
- `media_update_article`
- `media_publish_article`
- `media_archive_article`
- `media_list_categories`

## Auto-publication policy
Creating an article publishes it automatically only if it passes all server-side checks: title >=20 characters, summary >=60 characters, at least 3 body blocks and 700 body characters, at least one HTTPS source URL, HTTPS cover image and image source page, image credit, license/permission metadata, image alt text, and category. If any check fails, the article is saved as a draft with a list of missing requirements.

These automated checks are editorial safeguards, not independent proof that facts are true or that a third-party image license is genuine. The editor remains responsible for confirming sources and image rights. Published records remain subject to the Media Web build/indexing rules, including the `media_original` flag.

## Gemini Web connection
Use Gemini Apps Developer Mode to test a public HTTPS MCP endpoint. Custom Connected Apps availability and authentication requirements vary by account and region. Do not assume direct connection is enabled for every Indonesian account. See Google's current documentation:
- https://developers.google.com/connected-apps/mcp/dev-mode
- https://developers.google.com/connected-apps/mcp
