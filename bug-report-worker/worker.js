const MAX_BODY_BYTES = 32768;
const DISCORD_RATE_WINDOW_MS = 60_000;
const recentByIp = new Map();

const scrub = (val, maxLen = 2000) => {
    let s = `${val || ``}`.slice(0, maxLen);
    s = s.replace(/\/home\/[^/\s'"`)]+/g, `~`);
    s = s.replace(/[A-Za-z]:\\Users\\[^\\\s'"`)]+/g, `~`);
    s = s.replace(/Bearer\s+[A-Za-z0-9._\-+=]+/gi, `Bearer [REDACTED]`);
    s = s.replace(/gh[pousr]_[A-Za-z0-9_]{10,}/g, `[REDACTED_GH_TOKEN]`);
    s = s.replace(/https?:\/\/discord(?:app)?\.com\/api\/webhooks\/[^\s'"`)]+/gi, `[REDACTED_WEBHOOK]`);
    s = s.replace(/([?&;\s])(token|access_token|refresh_token|secret|password|apikey|api_key|sig|lsig|signature|cookie|authorization)=([^&\s'"`)]+)/gi, `$1$2=[REDACTED]`);
    return s;
};

const corsHeaders = {
    "Access-Control-Allow-Origin": `*`,
    "Access-Control-Allow-Methods": `POST, OPTIONS`,
    "Access-Control-Allow-Headers": `Content-Type`,
};

const jsonResp = (obj, status = 200) => new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": `application/json`, ...corsHeaders },
});

const isRateLimited = (ip) => {
    const now = Date.now();
    const last = recentByIp.get(ip) || 0;
    if(now - last < 10_000) return true;
    recentByIp.set(ip, now);
    if(recentByIp.size > 500) {
        for(const [k, t] of recentByIp) {
            if(now - t > DISCORD_RATE_WINDOW_MS) recentByIp.delete(k);
        }
    }
    return false;
};

export default {
    async fetch(request, env) {
        if(request.method === `OPTIONS`) return new Response(null, { status: 204, headers: corsHeaders });
        if(request.method !== `POST`) return jsonResp({ error: `Method not allowed` }, 405);

        const ip = request.headers.get(`CF-Connecting-IP`) || `unknown`;
        if(isRateLimited(ip)) return jsonResp({ error: `Too many reports; try again in a few seconds.` }, 429);

        const raw = await request.text();
        if(raw.length > MAX_BODY_BYTES) return jsonResp({ error: `Payload too large` }, 413);

        let payload;
        try {
            payload = JSON.parse(raw);
        } catch {
            return jsonResp({ error: `Invalid JSON` }, 400);
        }

        const meta = payload && typeof payload.meta === `object` ? payload.meta : {};
        const version = scrub(meta.version || `unknown`, 32);
        const commit = scrub(meta.commit || `unknown`, 40);
        const osText = scrub(`${meta.platform || `unknown`} ${meta.release || ``} (${meta.arch || ``})`, 80);
        const title = scrub(payload.title || `SabYTDL Error`, 180);
        const message = scrub(payload.message || `-- unknown --`, 1500);
        const stack = scrub(payload.stack || ``, 2000);
        const note = scrub(payload.note || ``, 800);
        const logTail = scrub(payload.logTail || ``, 2500);
        const timestamp = new Date().toISOString();

        let issueUrl = null;
        if(env.GITHUB_TOKEN && env.GITHUB_REPO) {
            const bodyParts = [
                `## SabYTDL Crash Report (automated)`,
                `**Version:** \`v${version}\` (\`${commit}\`)\n**OS:** \`${osText}\`\n**Time:** \`${timestamp}\``,
                `### Error\n${message}`,
            ];
            if(note) bodyParts.push(`### User Note\n${note}`);
            if(stack) bodyParts.push(`### Stack\n\`\`\`\n${stack}\n\`\`\``);
            if(logTail) bodyParts.push(`### Recent Log (scrubbed)\n\`\`\`\n${logTail}\n\`\`\``);

            const ghResp = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/issues`, {
                method: `POST`,
                headers: {
                    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
                    Accept: `application/vnd.github+json`,
                    "User-Agent": `sabytdl-bug-report-worker`,
                    "Content-Type": `application/json`,
                },
                body: JSON.stringify({
                    title: `[Bug] ${title}`,
                    body: bodyParts.join(`\n\n`),
                    labels: [`bug`],
                }),
            });
            if(ghResp.ok) {
                const ghData = await ghResp.json();
                issueUrl = ghData.html_url || null;
            }
        }

        let discordSent = false;
        if(env.DISCORD_WEBHOOK_URL) {
            const fields = [
                { name: `Version`, value: `\`v${version}\` (\`${commit.slice(0, 7)}\`)`, inline: true },
                { name: `OS`, value: `\`${osText}\``, inline: true },
                { name: `Error`, value: message.slice(0, 1020) || `unknown`, inline: false },
            ];
            if(note) fields.push({ name: `User Note`, value: note.slice(0, 1020), inline: false });
            if(stack) fields.push({ name: `Stack`, value: `\`\`\`\n${stack.slice(0, 990)}\n\`\`\``, inline: false });
            if(issueUrl) fields.push({ name: `GitHub Issue`, value: issueUrl, inline: false });

            const discordResp = await fetch(env.DISCORD_WEBHOOK_URL, {
                method: `POST`,
                headers: { "Content-Type": `application/json` },
                body: JSON.stringify({
                    username: `SabYTDL Bug Reporter`,
                    embeds: [
                        {
                            title: title.slice(0, 250),
                            color: 0x00c8ff,
                            fields,
                            timestamp,
                        },
                    ],
                }),
            });
            discordSent = discordResp.ok;
        }

        return jsonResp({ ok: true, discordSent, issueUrl });
    },
};
