# Activepieces integration — Media Web Indonesia

Status: implementation plan / non-invasive integration.
Target UI: https://automation.bisabikinweb.site
Existing site: https://media.bisabikinweb.site
Existing repository: https://github.com/mejaviskinc/bisabikinweb-media

## Safety boundary

This integration must be additive. Do not replace the Media Web frontend, the existing Supabase project, the existing Instagram OAuth connection, or the current Instagram publishing Edge Function.

The existing publishing path is:

1. GitHub Actions workflow: `.github/workflows/instagram-autopost.yml`
2. It requests a GitHub Actions OIDC token with audience `bisabikinweb-instagram-autopost`.
3. It calls Supabase Edge Function `media-instagram-autopost`.
4. The Edge Function validates the OIDC token against this repository, the main branch, and schedule/workflow_dispatch events.
5. It reads eligible original articles from `public.media_articles`, creates five carousel slides, writes to `public.media_instagram_distributions`, publishes through Meta Graph API, and records the permalink.

The current GitHub workflow already contains ten daily cron slots (WIB comments in the YAML). Do not add a second recurring Instagram publishing schedule in Activepieces. This prevents duplicate triggers and preserves the existing OIDC security boundary.

## Free deployment options

### Option A — Activepieces Cloud Free (start here)

- Hosted by Activepieces; no VPS or Docker administration.
- Free tier is documented as 1,000 credits/month. A flow run consumes a credit, so batch work and avoid one flow run per tiny task.
- The Cloud URL is hosted by Activepieces. Do not assume that `automation.bisabikinweb.site` can be attached as a custom domain to the free Cloud plan.
- Use this option to prototype and test the GitHub/Supabase connections.

### Option B — Oracle Cloud Always Free (for the custom subdomain)

Oracle documents an Always Free Ampere A1 allowance equivalent to up to 2 OCPUs and 12 GB RAM, subject to home-region availability and capacity. This is a free cloud VM, not GitHub Pages hosting. It meets the published Activepieces minimum of 2 vCPU and 4 GB RAM on paper. Account verification and temporary capacity shortages may prevent provisioning.

The current Activepieces Docker image publishes linux/arm64 images. Pin and test the selected release before production. Do not assume free compute capacity is guaranteed.

Official references:
- https://www.oracle.com/cloud/free/
- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- https://www.activepieces.com/docs/install/options/docker-compose
- https://hub.docker.com/r/activepieces/activepieces/tags

## Domain plan

When self-hosting is ready:

- DNS record: `A`
- Name: `automation`
- Target: Oracle VM public IPv4
- HTTPS: reverse proxy with automatic TLS (Caddy or equivalent)
- Public ports: 80 and 443 only; keep Activepieces internal app port 8080 inaccessible from the public internet.
- Set Activepieces `AP_FRONTEND_URL=https://automation.bisabikinweb.site`.

Do not change DNS until the VM, reverse proxy, TLS, and health check are ready. For Activepieces Cloud Free, keep the provider URL and leave this subdomain unused.

## First Activepieces flow: safe manual dispatch

Purpose: let an administrator manually request the existing Instagram workflow without bypassing its OIDC checks.

Create a flow with:
1. Manual Trigger (or a protected webhook trigger).
2. HTTP action:
   - Method: POST
   - URL: `https://api.github.com/repos/mejaviskinc/bisabikinweb-media/actions/workflows/instagram-autopost.yml/dispatches`
   - Headers:
     - `Accept: application/vnd.github+json`
     - `Authorization: Bearer <GitHub fine-grained token stored as a secret/connection>`
     - `X-GitHub-Api-Version: 2022-11-28`
     - `Content-Type: application/json`
   - JSON body: `{"ref":"main"}`
3. Treat HTTP 204 as accepted dispatch, not proof that Instagram published.
4. Follow with a separate status-check step using the GitHub Actions workflow-runs endpoint:
   `GET https://api.github.com/repos/mejaviskinc/bisabikinweb-media/actions/workflows/instagram-autopost.yml/runs?per_page=5`
5. Confirm the completed run and then verify `instagram_permalink` / `status=published` in the existing Media Web admin or Supabase database.

GitHub token requirements:
- Fine-grained personal access token restricted to repository `mejaviskinc/bisabikinweb-media`.
- Repository permission: Actions = Read and write.
- Metadata = Read-only (normally granted automatically).
- Store the token only in Activepieces Connections/Secrets. Never commit it to GitHub, put it in frontend code, or send it to a browser.

Important: this dispatch endpoint only starts the existing workflow. The GitHub Action itself obtains the OIDC token and calls the Edge Function. Do not call `media-instagram-autopost` directly from Activepieces: its current authorization deliberately rejects ordinary bearer tokens.

## Supabase connection rules

The existing schema already includes:
- `public.media_instagram_connections`
- `public.media_instagram_distributions`
- `public.media_instagram_video_distributions`
- `public.media_articles`

The Instagram connection and distribution tables have RLS enabled and direct access revoked from anon/authenticated roles. Do not weaken those policies to make a connector work.

For initial setup:
- Use the existing Supabase project URL.
- Use a publishable/anon key only for read-only access to data that is already publicly readable under RLS.
- Do not put the Supabase service-role key into GitHub Pages or browser JavaScript.
- Do not grant Activepieces broad service-role access just to read publishing status. If privileged monitoring is needed later, add a narrowly scoped Supabase Edge Function that authenticates Activepieces and returns only approved status fields.

The existing Supabase piece supports row search/create/update/upsert and Storage operations. Use it only against tables and buckets whose RLS permissions are intentionally configured for the required access.

## Suggested initial workflows

1. **Manual Instagram dispatch** — described above; no new schedule.
2. **Daily publication report** — one scheduled run per day; read recent GitHub Actions runs and report success/failure. A run accepted by GitHub is not the same as an Instagram permalink.
3. **Editorial queue monitor** — read only rows that the current RLS policy permits; do not modify article status or publish articles automatically.
4. **Failure notification** — alert when a GitHub Actions run fails; include the run URL and error summary, never expose access tokens.

## Acceptance checklist

- [ ] Activepieces Cloud Free workspace created, or Oracle Always Free VM provisioned.
- [ ] If self-hosted: Docker Compose v2, persistent volumes, HTTPS, backups, and health check confirmed.
- [ ] `automation.bisabikinweb.site` points to the VM only after TLS is ready.
- [ ] GitHub token is fine-grained and stored only as a secret in Activepieces.
- [ ] Manual dispatch returns HTTP 204.
- [ ] GitHub Actions run obtains OIDC token and completes.
- [ ] Instagram distribution row reaches `published`.
- [ ] Real Instagram permalink opens successfully.
- [ ] Existing ten daily slots remain the only automatic Instagram schedule.
- [ ] Existing Media Web website and Supabase RLS policies remain unchanged.

## Source repositories and docs

- Activepieces source: https://github.com/activepieces/activepieces
- Media Web source: https://github.com/mejaviskinc/bisabikinweb-media
- Activepieces Supabase piece: https://www.activepieces.com/pieces/supabase
- Activepieces Docker Compose guide: https://www.activepieces.com/docs/install/options/docker-compose
