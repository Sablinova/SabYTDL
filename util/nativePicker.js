const child_process = require(`child_process`);
const os = require(`os`);
const fs = require(`fs`);
const which = require(`which`);
const { dialog } = require(`electron`);

const isKdeDesktop = (env = process.env) => {
    const xdg = `${env.XDG_CURRENT_DESKTOP || ``}`.toLowerCase();
    const session = `${env.DESKTOP_SESSION || ``}`.toLowerCase();
    const kdeFull = `${env.KDE_FULL_SESSION || ``}`.toLowerCase();
    return kdeFull === `true` || /(kde|plasma)/.test(xdg) || /(kde|plasma)/.test(session);
};

const getLinuxPickerOrder = (env = process.env) => (
    isKdeDesktop(env)
        ? [`kdialog`, `zenity`, `yad`, `qarma`]
        : [`zenity`, `kdialog`, `yad`, `qarma`]
);

const runPickerBinary = (bin, args) => new Promise((resolve) => {
    let stdout = ``;
    let settled = false;
    const finish = (result) => {
        if(!settled) {
            settled = true;
            resolve(result);
        }
    };

    let proc;
    try {
        proc = child_process.spawn(bin, args, { stdio: [`ignore`, `pipe`, `ignore`] });
    } catch(e) {
        return finish({ status: `unavailable` });
    }

    proc.stdout.on(`data`, chunk => {
        stdout += chunk.toString();
    });

    proc.on(`error`, () => finish({ status: `unavailable` }));

    proc.on(`close`, (code) => {
        if(code === 0) {
            return finish({ status: `ok`, output: stdout.trim() });
        }
        // Exit code 1 means user clicked Cancel in kdialog/zenity/yad/qarma.
        if(code === 1) {
            return finish({ status: `canceled` });
        }
        return finish({ status: `unavailable` });
    });
});

const buildDirArgs = (tool, { title, defaultPath }) => {
    const startDir = defaultPath && fs.existsSync(defaultPath) ? defaultPath : os.homedir();
    const label = title || `Choose Folder`;

    if(tool === `kdialog`) {
        return [`--getexistingdirectory`, startDir, `--title`, label];
    }
    if(tool === `yad`) {
        return [`--file`, `--directory`, `--title=${label}`, `--filename=${startDir.replace(/\/+$/, ``)}/`];
    }
    // zenity and qarma share the same CLI flags.
    return [`--file-selection`, `--directory`, `--title=${label}`, `--filename=${startDir.replace(/\/+$/, ``)}/`];
};

const buildFileArgs = (tool, { title, defaultPath, multiple }) => {
    const startDir = defaultPath && fs.existsSync(defaultPath) ? defaultPath : os.homedir();
    const label = title || `Select File`;

    if(tool === `kdialog`) {
        const args = [`--getopenfilename`, startDir, `--title`, label];
        if(multiple) args.push(`--multiple`, `--separate-output`);
        return args;
    }
    if(tool === `yad`) {
        const args = [`--file`, `--title=${label}`, `--filename=${startDir.replace(/\/+$/, ``)}/`];
        if(multiple) args.push(`--multiple`, `--separator=\n`);
        return args;
    }
    const args = [`--file-selection`, `--title=${label}`, `--filename=${startDir.replace(/\/+$/, ``)}/`];
    if(multiple) args.push(`--multiple`, `--separator=\n`);
    return args;
};

const pickDirectory = async (opt = {}) => {
    if(process.platform === `linux`) {
        for(const tool of getLinuxPickerOrder()) {
            const bin = which.sync(tool, { nothrow: true });
            if(!bin) continue;
            const res = await runPickerBinary(bin, buildDirArgs(tool, opt));
            if(res.status === `ok` && res.output) {
                return res.output.split(/\r?\n/)[0].trim() || null;
            }
            if(res.status === `canceled`) {
                return null;
            }
        }
    }

    // On Windows, Electron's dialog.showOpenDialog uses native IFileDialog with FOS_PICKFOLDERS.
    try {
        const result = await dialog.showOpenDialog(global.window, Object.assign({
            properties: [`openDirectory`, `createDirectory`],
        }, opt));
        if(result && !result.canceled && result.filePaths && result.filePaths[0]) {
            return result.filePaths[0];
        }
    } catch(e) {}
    return null;
};

const pickFiles = async (opt = {}) => {
    const props = Array.isArray(opt.properties) ? opt.properties : [`openFile`];
    const multiple = props.includes(`multiSelections`);

    if(process.platform === `linux`) {
        for(const tool of getLinuxPickerOrder()) {
            const bin = which.sync(tool, { nothrow: true });
            if(!bin) continue;
            const res = await runPickerBinary(bin, buildFileArgs(tool, {
                title: opt.title,
                defaultPath: opt.defaultPath,
                multiple,
            }));
            if(res.status === `ok` && res.output) {
                const paths = res.output.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
                return paths.length > 0 ? paths : null;
            }
            if(res.status === `canceled`) {
                return null;
            }
        }
    }

    try {
        const result = await dialog.showOpenDialog(global.window, Object.assign({
            properties: [`openFile`],
        }, opt));
        if(result && !result.canceled && result.filePaths && result.filePaths[0]) {
            return result.filePaths;
        }
    } catch(e) {}
    return null;
};

module.exports = {
    isKdeDesktop,
    getLinuxPickerOrder,
    buildDirArgs,
    buildFileArgs,
    pickDirectory,
    pickFiles,
};
