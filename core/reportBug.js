const fs = require(`fs`);
const os = require(`os`);
const path = require(`path`);
const { shell } = require(`electron`);

const REPO_ISSUES_URL = `https://github.com/Sablinova/SabYTDL/issues/new`;
const DEFAULT_BUG_REPORT_ENDPOINT = `https://sabytdl-bug-reports.sablinova.workers.dev`;

const scrubSensitive = (input) => {
    let text = `${input || ``}`;
    text = text.replace(/\/home\/[^/\s'"`)]+/g, `~`);
    text = text.replace(/[A-Za-z]:\\Users\\[^\\\s'"`)]+/g, `~`);
    text = text.replace(/[A-Za-z]:\/Users\/[^/\s'"`)]+/g, `~`);
    text = text.replace(/Bearer\s+[A-Za-z0-9._\-+=]+/gi, `Bearer [REDACTED]`);
    text = text.replace(/gh[pousr]_[A-Za-z0-9_]{10,}/g, `[REDACTED_GH_TOKEN]`);
    text = text.replace(/https?:\/\/discord(?:app)?\.com\/api\/webhooks\/[^\s'"`)]+/gi, `[REDACTED_WEBHOOK]`);
    text = text.replace(/([?&;\s])(token|access_token|refresh_token|secret|password|apikey|api_key|sig|lsig|signature|cookie|authorization)=([^&\s'"`)]+)/gi, `$1$2=[REDACTED]`);
    return text;
};

const getLogTail = (maxLines = 35, maxChars = 3000) => {
    try {
        const logDir = global.configPath ? path.join(global.configPath, `logs`) : null;
        if(!logDir) return ``;
        const latestLog = path.join(logDir, `latest.log`);
        const errorLog = path.join(logDir, `errors.log`);
        const targetLog = fs.existsSync(latestLog) ? latestLog : (fs.existsSync(errorLog) ? errorLog : null);
        if(!targetLog) return ``;
        const raw = fs.readFileSync(targetLog, `utf8`);
        const lines = raw.split(/\r?\n/).slice(-maxLines).join(`\n`);
        const scrubbed = scrubSensitive(lines);
        return scrubbed.length > maxChars ? scrubbed.slice(-maxChars) : scrubbed;
    } catch(e) {
        return ``;
    }
};

const getAppMeta = () => {
    let version = `unknown`;
    let commit = `unknown`;
    try {
        version = require(`../package.json`).version || version;
    } catch(e) {}
    try {
        const buildMeta = require(`../build.json`);
        if(buildMeta && buildMeta.extraMetadata && buildMeta.extraMetadata.commitHash) {
            commit = buildMeta.extraMetadata.commitHash;
        }
    } catch(e) {}
    return {
        version,
        commit,
        platform: os.platform(),
        release: os.release(),
        arch: os.arch(),
    };
};

const buildBugReport = (payload = {}) => {
    const meta = getAppMeta();
    const title = scrubSensitive(payload.headingText || payload.title || `SabYTDL Error`).slice(0, 180);
    const message = scrubSensitive(payload.bodyText || payload.content || `-- unknown --`).slice(0, 2000);
    const stack = scrubSensitive(payload.stack || ``).slice(0, 2500);
    const stackType = `${payload.stackType || `js`}`.slice(0, 12);
    const note = scrubSensitive(payload.note || ``).slice(0, 1000);
    const logTail = getLogTail();

    return {
        title,
        message,
        stack,
        stackType,
        note,
        logTail,
        meta,
        timestamp: new Date().toISOString(),
    };
};

const buildGitHubIssueUrl = (report) => {
    const sections = [
        `## SabYTDL Bug Report`,
        `**Version:** \`v${report.meta.version}\` (\`${report.meta.commit}\`)\n**OS:** \`${report.meta.platform} ${report.meta.release} (${report.meta.arch})\`\n**Time:** \`${report.timestamp}\``,
        `### Error\n${report.message}`,
    ];
    if(report.note) sections.push(`### User Note\n${report.note}`);
    if(report.stack) sections.push(`### Stack\n\`\`\`${report.stackType}\n${report.stack}\n\`\`\``);
    if(report.logTail) sections.push(`### Recent Log (scrubbed)\n\`\`\`\n${report.logTail}\n\`\`\``);
    sections.push(`### Below this line, please describe what you were doing.\n----\n`);

    let body = sections.join(`\n\n`);
    if(body.length > 6200) body = body.slice(0, 6200) + `\n\n...(truncated)`;

    return `${REPO_ISSUES_URL}?labels=bug&title=${encodeURIComponent(`[Bug] ${report.title}`)}&body=${encodeURIComponent(body)}`;
};

const getEndpoint = () => {
    if(process.env.SABYTDL_BUG_REPORT_URL && process.env.SABYTDL_BUG_REPORT_URL.trim()) {
        return process.env.SABYTDL_BUG_REPORT_URL.trim();
    }
    const conf = global.lastConfig;
    if(conf && typeof conf.bugReportEndpoint === `string` && conf.bugReportEndpoint.trim()) {
        return conf.bugReportEndpoint.trim();
    }
    return DEFAULT_BUG_REPORT_ENDPOINT;
};

const submitBugReport = async (payload = {}) => {
    const report = buildBugReport(payload);
    const issueUrl = buildGitHubIssueUrl(report);

    if(payload.forceGitHub) {
        await shell.openExternal(issueUrl);
        return { ok: true, destination: `github`, issueUrl };
    }

    const endpoint = getEndpoint();
    if(endpoint && /^https?:\/\//i.test(endpoint)) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const resp = await fetch(endpoint, {
                method: `POST`,
                headers: { "Content-Type": `application/json` },
                body: JSON.stringify(report),
                signal: controller.signal,
            });
            clearTimeout(timer);
            if(resp.ok) {
                const data = await resp.json().catch(() => ({}));
                if(data.discordSent || data.issueUrl) {
                    return {
                        ok: true,
                        destination: `worker`,
                        discordSent: Boolean(data.discordSent),
                        issueUrl: data.issueUrl || issueUrl,
                    };
                }
                console.warn(`Bug report endpoint did not forward report (secrets not set yet?); falling back to GitHub Issues`);
            } else console.warn(`Bug report endpoint returned ${resp.status}; falling back to GitHub Issues`);
        } catch(e) {
            clearTimeout(timer);
            console.warn(`Bug report endpoint failed; falling back to GitHub Issues:`, e.message || e);
        }
    }

    await shell.openExternal(issueUrl);
    return { ok: true, destination: `github`, issueUrl };
};

module.exports = {
    scrubSensitive,
    buildBugReport,
    buildGitHubIssueUrl,
    submitBugReport,
};
