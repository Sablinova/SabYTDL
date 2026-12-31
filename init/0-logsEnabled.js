const fs = require(`fs`);
const path = require(`path`);
const util = require(`util`);

const MAX_LOG_BYTES = 2 * 1024 * 1024;

const appendLine = (filePath, level, args) => {
    try {
        if (fs.existsSync(filePath) && fs.statSync(filePath).size > MAX_LOG_BYTES) {
            const prev = filePath.replace(/\.log$/, `.prev.log`);
            try { fs.renameSync(filePath, prev); } catch {}
        }
        const msg = args.map(a => (typeof a === `string` ? a : util.inspect(a, { depth: 4, colors: false }))).join(` `);
        fs.appendFileSync(filePath, `[${new Date().toISOString()}] [${level}] ${msg}\n`, `utf8`);
    } catch {}
};

module.exports = () => new Promise(async res => {
    const sendNotification = require(`../core/sendNotification`);
    const { app } = require(`electron`);
    const config = await require(`../getConfig`)();

    const logsDir = global.configPath ? path.join(global.configPath, `logs`) : null;
    const latestLog = logsDir ? path.join(logsDir, `latest.log`) : null;
    const errorLog = logsDir ? path.join(logsDir, `errors.log`) : null;

    if (logsDir) {
        try {
            fs.mkdirSync(logsDir, { recursive: true });
            if (fs.existsSync(latestLog)) {
                try { fs.renameSync(latestLog, path.join(logsDir, `previous.log`)); } catch {}
            }
        } catch {}
    }

    const origLog = console.log.bind(console);
    const origWarn = console.warn.bind(console);
    const origError = console.error.bind(console);

    // Always capture warnings/errors on disk so crashes can be diagnosed easily on SteamOS/Linux/Windows.
    if (errorLog) {
        console.warn = (...args) => {
            appendLine(errorLog, `WARN`, args);
            origWarn(...args);
        };
        console.error = (...args) => {
            appendLine(errorLog, `ERROR`, args);
            origError(...args);
        };
    }

    const debugEnv = process.env.SABYTDL_DEBUG === `1` || process.argv.includes(`--debug`);

    if (config.logsEnabled || debugEnv || global.testrun || global.headless) {
        if (latestLog) {
            console.log = (...args) => {
                appendLine(latestLog, `INFO`, args);
                origLog(...args);
            };
            console.warn = (...args) => {
                appendLine(latestLog, `WARN`, args);
                if (errorLog) appendLine(errorLog, `WARN`, args);
                origWarn(...args);
            };
            console.error = (...args) => {
                appendLine(latestLog, `ERROR`, args);
                if (errorLog) appendLine(errorLog, `ERROR`, args);
                origError(...args);
            };
            origLog(`Debug logs writing to: ${latestLog}`);
        }
        if (app.isPackaged) sendNotification({
            type: `warn`,
            headingText: `Debug logs enabled!`,
            bodyText: latestLog
                ? `Writing logs to ${latestLog}`
                : `Debug logs are enabled in the config. This may slightly slow down the app.`,
            redirect: `settings.html`,
            redirectMsg: `Go to settings`
        });
        return res(true);
    } else if (app.isPackaged) {
        origLog(`Packaged build -- disabling verbose logs (errors still logged to ${errorLog || `stderr`}). Run with --debug or SABYTDL_DEBUG=1 for full logs.`);
        console.log = () => {};
        return res(false);
    } else {
        origLog(`Running from source -- keeping logs enabled.`);
        return res(true);
    }
});
