let platform = require('os').platform();

if(platform == `win32`) platform = `win`

const archString = process.arch.startsWith(`x`) ? process.arch.slice(1) : process.arch;

let file = platform + archString;

console.log(`System platform ${platform}; file name will be ${file}`);
console.log(`App data location: ${global.configPath}`);

const s = require('os').platform() == `win32` ? `\\` : `/`

const downloadPath = require(`path`).join(global.configPath, `ffmpeg-${file}`);

const fs = require('fs')
const path = require('path')
const pfs = require(`../promisifiedFS`)

const preferSystem = platform === `linux` || platform === `win`;

const getDownloadedBin = (name) => {
    if(!fs.existsSync(downloadPath)) return null;
    const entries = fs.readdirSync(downloadPath);
    if(!entries.length) return null;
    const bin = path.join(downloadPath, entries[0], `bin`, `${name}${platform === `win` ? `.exe` : ``}`);
    return fs.existsSync(bin) ? bin : null;
};

const pickBin = (systemBin, downloadedBin) => {
    if(preferSystem && systemBin) return systemBin;
    return downloadedBin || systemBin || null;
};

if(fs.existsSync(downloadPath) && !fs.existsSync(require('path').join(downloadPath + '/'))) {
    console.log(`Not a directory. Removing.`)
    fs.unlinkSync(downloadPath)
}

let systemPath = require(`which`).sync(`ffmpeg`, {nothrow: true});

let usableFFmpegPath = null;

const checkFFmpeg = (auto=false) => new Promise(async res => {
    if(!auto && module.exports.lastCheckedFFmpeg > Date.now() - 1000) return res(usableFFmpegPath);

    if(!auto) module.exports.lastCheckedFFmpeg = Date.now();

    systemPath = await require(`which`)(`ffmpeg`, {nothrow: true});

    usableFFmpegPath = pickBin(systemPath, getDownloadedBin(`ffmpeg`));

    res(usableFFmpegPath)
});

setInterval(() => checkFFmpeg(true), 30000); checkFFmpeg(true);

let usableFFprobePath = null;

const checkFFprobe = (auto=false) => new Promise(async res => {
    if(!auto && module.exports.lastCheckedFFprobe > Date.now() - 1000) return res(usableFFprobePath);

    if(!auto) module.exports.lastCheckedFFprobe = Date.now();

    let systemFFprobe = await require(`which`)(`ffprobe`, {nothrow: true});

    usableFFprobePath = pickBin(systemFFprobe, getDownloadedBin(`ffprobe`));

    res(usableFFprobePath)
});

setInterval(() => checkFFprobe(true), 30000); checkFFprobe(true);

module.exports = {
    platform, file, path: downloadPath, downloadPath, systemPath,
    lastCheckedFFmpeg: 0,
    lastCheckedFFprobe: 0,
    getPath: () => {
        module.exports.lastCheckedFFmpeg = Date.now();

        systemPath = require(`which`).sync(`ffmpeg`, {nothrow: true});
        usableFFmpegPath = pickBin(systemPath, getDownloadedBin(`ffmpeg`));

        return usableFFmpegPath
    },
    getPathPromise: () => checkFFmpeg(),
    getFFprobe: () => {
        module.exports.lastCheckedFFprobe = Date.now();

        let systemFFprobe = require(`which`).sync(`ffprobe`, {nothrow: true});
        usableFFprobePath = pickBin(systemFFprobe, getDownloadedBin(`ffprobe`));

        return usableFFprobePath
    },
    getFFprobePromise: () => checkFFprobe()
};