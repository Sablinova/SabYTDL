# SabYTDL Bug Report Worker (Discord + GitHub)

This Cloudflare Worker receives scrubbed crash reports from SabYTDL and forwards them to:
- **Discord** channel `1588121177472241898` (server `1241548679270105109`) via a Discord webhook secret.
- **GitHub Issues** on `Sablinova/SabYTDL` (optional, when `GITHUB_TOKEN` is configured).

Never commit or embed `DISCORD_WEBHOOK_URL` or `GITHUB_TOKEN` inside the Electron app (`app.asar`).

## Deploy (3 steps)

1. In Discord, open channel `1588121177472241898` → **Edit Channel → Integrations → Webhooks → New Webhook** and copy the Webhook URL.
2. Deploy from this folder with Wrangler:
   ```bash
   npx wrangler secret put DISCORD_WEBHOOK_URL
   # Optional: fine-grained GitHub PAT with Issues: Read & Write on Sablinova/SabYTDL
   npx wrangler secret put GITHUB_TOKEN
   npx wrangler deploy
   ```
3. Paste the deployed Worker URL (e.g. `https://sabytdl-bug-reports.<your-subdomain>.workers.dev`) into `bugReportEndpoint` in `defaultConfig.json` (or your local `~/.config/sabytdl/config.json`).

Until `bugReportEndpoint` is set, clicking **Send Bug Report** in SabYTDL smoothly falls back to opening a pre-filled GitHub Issue URL.
