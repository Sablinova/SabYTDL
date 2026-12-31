const fs = require('fs');
const pfs = require(`../util/promisifiedFS`)
const path = require('path');

const { safeStorage } = require(`electron`)

const PLAIN_FALLBACK_PREFIX = Buffer.from(`SABYTDL_NOENC_V1:`, `utf8`);

const writeAuthFile = (service, data) => {
    const authDir = path.join(global.configPath, `auth`);
    const filePath = path.join(authDir, service);
    fs.mkdirSync(authDir, { recursive: true, mode: 0o700 });
    const serialized = JSON.stringify(data, null, 4);

    if (safeStorage.isEncryptionAvailable()) {
        fs.writeFileSync(filePath, safeStorage.encryptString(serialized), { mode: 0o600 });
        return { encrypted: true };
    }

    // Fallback for Linux/SteamOS environments without an active OS keyring (e.g. KWallet/gnome-keyring).
    fs.writeFileSync(filePath, Buffer.concat([PLAIN_FALLBACK_PREFIX, Buffer.from(serialized, `utf8`)]), { mode: 0o600 });
    try { fs.chmodSync(filePath, 0o600); } catch {}
    return { encrypted: false };
};

const readAuthFile = (filePath) => {
    const buf = fs.readFileSync(filePath);
    if (buf.subarray(0, PLAIN_FALLBACK_PREFIX.length).equals(PLAIN_FALLBACK_PREFIX)) {
        return JSON.parse(buf.subarray(PLAIN_FALLBACK_PREFIX.length).toString(`utf8`));
    }
    return JSON.parse(safeStorage.decryptString(buf));
};

const sendNotification = require(`../core/sendNotification`);

let websiteMap = new Map();

const clients = require(`fs`).readdirSync(require(`../util/getPath`)(`./core/authentication`, true) || []).filter(f => f.endsWith(`.js`)).map(f => {
    const module = require(`./authentication/${f}`);

    const retObj = Object.assign(module, { name: f.split(`.`).slice(0, -1).join(`.`) });

    if(retObj.urls) retObj.urls.forEach(u => websiteMap.set(u, retObj));

    return retObj;
});

console.log(`---------------------\n${clients.length} authentication clients found:\n${clients.map(o => `${o.name} / [${o.urls ? o.urls.join(` | `) : `(no urls)`}]`).join(`\n`)}\n---------------------`)

module.exports = {
    check: (arg) => {
        if(clients.find(c => c.name == arg)) return arg;

        const parsed = require(`url`).parse(`${arg}`);

        if(websiteMap.has(parsed.host)) return websiteMap.get(parsed.host).name;
        if(websiteMap.has(parsed.hostname)) return websiteMap.get(parsed.hostname).name;
        if(websiteMap.has(parsed.href)) return websiteMap.get(parsed.href).name;

        return false;
    },
    list: () => new Promise(async res => {
        const retObj = {};

        for(const c of clients.filter(o => !o.hidden)) {
            let extendedDescription = null;

            if(c.extendedDescription) {
                const ext = await c.extendedDescription();
                if(ext) extendedDescription = ext;
            }

            retObj[c.name] = Object.assign({}, c, {
                authSaved: await pfs.existsSync(path.join(global.configPath, `auth`, c.name)),
                extendedDescription,
                reset: null,
                getToken: null,
                tokenTimeout: null,
                setup: null
            });
        }

        console.log(`returning list:`, retObj)

        return res(retObj);
    }),
    remove: (rawService) => {
        const service = module.exports.check(rawService);
        const client = clients.find(c => c.name == service);
        
        if(fs.existsSync(path.join(global.configPath, `auth`, service))) {
            fs.unlinkSync(path.join(global.configPath, `auth`, service));
            if(client && client.reset) {
                console.log(`resetting ${service} authentication`)
                client.reset();
            };
            return true;
        } else return false;
    },
    getKey: (rawService, force) => new Promise(async res => {
        const service = module.exports.check(rawService);
        console.log(`searching for auth service ${service} / ${rawService}`)
        if(clients.find(c => c.name == service)) {
            const client = clients.find(c => c.name == service)

            console.log(`using ${service} authentication client`);
    
            const returnMsg = (error, note) => sendNotification({
                type: error ? `warn` : `info`,
                headingText: `Authentication for "${service[0].toUpperCase() + service.slice(1)}"`,
                bodyText: (client[error ? `error` : `complete`] ? client[error ? `error` : `complete`] : `Authentication for "${service[0].toUpperCase() + service.slice(1)}" has ${error ? `failed` : `been completed`}.`) + (error ? `\n\n${error}` : ``) + (note ? `\n\n${note}` : ``)
            })
    
            if(!fs.existsSync(path.join(global.configPath, `auth`, service)) || force) {
                console.log(`auth file does not exist / force: ${force}, running setup`)
    
                client.setup().then(r => {
                    fs.mkdirSync(path.join(global.configPath, `auth`), { recursive: true });
    
                    console.log(r)
    
                    if(typeof r == `string`) {
                        console.log(`authentication failed: ${r}`)
                        returnMsg(r);
                        return res(null);
                    } else {
                        console.log(`authentication succeeded: ${JSON.stringify(r)}`)
                        const saved = writeAuthFile(service, r);
                        returnMsg(null, saved.encrypted ? null : `Note: No OS keyring detected on this system, so credentials were saved locally with owner-only (0600) permissions.`);
                        return res(r);
                    };
                }).catch(e => {
                    console.log(`authentication failed: ${e}`)
                    returnMsg(e);
                    return res(null);
                })
            } else if(fs.existsSync(path.join(global.configPath, `auth`, service))) {
                console.log(`auth file exists, skipping setup`);
    
                try {
                    const obj = readAuthFile(path.join(global.configPath, `auth`, service));
                    return res(obj);
                } catch(e) {
                    console.log(`authentication failed: ${e} - restarting authentication`);
                    fs.unlinkSync(path.join(global.configPath, `auth`, service));
                    return module.exports.getKey(service, force).then(res);
                }
            };
        } else res(null);
    }),
    getToken: (rawService, force) => new Promise(async res => {
        const service = module.exports.check(rawService);

        const key = await module.exports.getKey(service, force);

        const client = clients.find(c => c.name == service);

        if(key && client) {
            if(client && client.getToken) {
                client.getToken(key).then(r => {
                    console.log(`auth/${service}: got token`)
                    res(r.value);
                }).catch(e => {
                    console.log(`auth/${service}: failed to get token: ${e}`)
                    res(null);
                })
            } else {
                console.log(`auth/${service}: no getToken function found`)
                res(key);
            }
        } else {
            console.log(`auth/${service}: no key or client found`)
            res(null);
        }
    })
}