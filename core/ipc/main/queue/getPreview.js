const { compareTwoStrings } = require(`string-similarity`);
const child_process = require(`child_process`);

const fetchJson = async (url, timeoutMs = 4500) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const resp = await fetch(url, {
            headers: { "User-Agent": `SabYTDL/1.0` },
            signal: controller.signal,
        });
        if(!resp.ok) return null;
        return await resp.json();
    } catch(e) {
        return null;
    } finally {
        clearTimeout(timer);
    }
};

const cleanQueryTitle = (title) => `${title || ``}`
    .replace(/\([^)]*(official|music video|lyric|audio|slowed|reverb|sped up|hd|4k|mv|visualizer)[^)]*\)/gi, ``)
    .replace(/\[[^\]]*(official|music video|lyric|audio|slowed|reverb|sped up|hd|4k|mv|visualizer)[^\]]*\]/gi, ``)
    .replace(/\s+/g, ` `)
    .trim();

const scoreMatch = (targetTitle, targetArtist, candTitle, candArtist) => {
    const tA = `${targetTitle || ``}`.toLowerCase();
    const tB = `${candTitle || ``}`.toLowerCase();
    const titleScore = tA && tB ? compareTwoStrings(tA, tB) : 0;
    const aA = `${targetArtist || ``}`.toLowerCase();
    const aB = `${candArtist || ``}`.toLowerCase();
    if(aA && aB) {
        const artistScore = compareTwoStrings(aA, aB);
        return (titleScore * 0.65) + (artistScore * 0.35);
    }
    return titleScore;
};

const tryItunesPreview = async (title, artist) => {
    const cleanedTitle = cleanQueryTitle(title);
    const term = [artist, cleanedTitle || title].filter(Boolean).join(` `).trim();
    if(!term) return null;

    const data = await fetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=5`);
    if(!data || !Array.isArray(data.results)) return null;

    let best = null;
    let bestScore = 0;
    for(const item of data.results) {
        if(!item || !item.previewUrl) continue;
        const s = scoreMatch(cleanedTitle || title, artist, item.trackName, item.artistName);
        if(s > bestScore) {
            bestScore = s;
            best = item;
        }
    }

    if(best && bestScore >= 0.45) {
        return {
            url: best.previewUrl,
            start: 0,
            clipDuration: 30,
            source: `iTunes`,
            label: `${best.artistName} - ${best.trackName}`,
        };
    }
    return null;
};

const tryDeezerPreview = async (title, artist) => {
    const cleanedTitle = cleanQueryTitle(title);
    const q = [artist, cleanedTitle || title].filter(Boolean).join(` `).trim();
    if(!q) return null;

    const data = await fetchJson(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=5`);
    if(!data || !Array.isArray(data.data)) return null;

    let best = null;
    let bestScore = 0;
    for(const item of data.data) {
        if(!item || !item.preview) continue;
        const s = scoreMatch(cleanedTitle || title, artist, item.title, item.artist && item.artist.name);
        if(s > bestScore) {
            bestScore = s;
            best = item;
        }
    }

    if(best && bestScore >= 0.45) {
        return {
            url: best.preview,
            start: 0,
            clipDuration: 30,
            source: `Deezer`,
            label: `${best.artist ? best.artist.name : ``} - ${best.title}`,
        };
    }
    return null;
};

const computeHeatmapStart = (heatmap, duration, clipDuration = 30) => {
    if(!Array.isArray(heatmap) || heatmap.length === 0) return null;
    const valid = heatmap
        .map(p => ({
            start: Number(p && p.start_time),
            end: Number(p && p.end_time),
            val: Number(p && p.value),
        }))
        .filter(p => Number.isFinite(p.start) && Number.isFinite(p.val))
        .sort((a, b) => a.start - b.start);
    if(valid.length === 0) return null;

    const dur = Number(duration) || valid[valid.length - 1].end || 0;
    const win = dur > 0 ? Math.min(clipDuration, dur) : clipDuration;

    // Pick the clipDuration window with the highest average replay value
    let bestStart = valid[0].start;
    let bestScore = -Infinity;
    for(const candidate of valid) {
        const wStart = Math.max(0, candidate.start);
        const wEnd = wStart + win;
        let sum = 0;
        let count = 0;
        for(const p of valid) {
            const mid = Number.isFinite(p.end) ? (p.start + p.end) / 2 : p.start;
            if(mid >= wStart && mid <= wEnd) {
                sum += p.val;
                count++;
            }
        }
        const score = count > 0 ? sum / count : candidate.val;
        if(score > bestScore) {
            bestScore = score;
            bestStart = wStart;
        }
    }

    if(dur > 0 && bestStart + win > dur) bestStart = Math.max(0, dur - win);
    return {
        start: Math.max(0, Math.round(bestStart * 10) / 10),
        source: `Most Replayed`,
    };
};

const pickBestAudioFormat = (formats) => {
    if(!Array.isArray(formats) || formats.length === 0) return null;
    const audioFormats = formats
        .filter(f => f && f.url && f.audio && !/^mhtml/i.test(f.protocol || ``) && !/storyboard/i.test(f.format_note || ``))
        .sort((a, b) => {
            const aOnly = a.audio && !a.video ? 1 : 0;
            const bOnly = b.audio && !b.video ? 1 : 0;
            if(aOnly !== bOnly) return bOnly - aOnly;
            const aMp4 = a.ext === `m4a` || a.ext === `mp4` ? 1 : 0;
            const bMp4 = b.ext === `m4a` || b.ext === `mp4` ? 1 : 0;
            if(aMp4 !== bMp4) return bMp4 - aMp4;
            return (b.abr || b.tbr || 0) - (a.abr || a.tbr || 0);
        });
    return audioFormats[0] || null;
};

const pcmToEnvelope = (buf, frameSamples = 20) => {
    const sampleCount = Math.floor(buf.length / 4);
    const frameCount = Math.floor(sampleCount / frameSamples);
    if(frameCount < 10) return null;
    const env = new Float32Array(frameCount);
    for(let i = 0; i < frameCount; i++) {
        let sumSq = 0;
        const base = i * frameSamples * 4;
        for(let j = 0; j < frameSamples; j++) {
            const v = buf.readFloatLE(base + (j * 4));
            sumSq += v * v;
        }
        env[i] = Math.sqrt(sumSq / frameSamples);
    }
    return env;
};

const findEnvelopeOffset = (clipEnv, trackEnv, frameSec = 0.1) => {
    if(!clipEnv || !trackEnv || clipEnv.length < 15 || trackEnv.length <= clipEnv.length) return null;
    const m = clipEnv.length;
    let cMean = 0;
    for(let i = 0; i < m; i++) cMean += clipEnv[i];
    cMean /= m;
    let cNorm = 0;
    for(let i = 0; i < m; i++) {
        const d = clipEnv[i] - cMean;
        cNorm += d * d;
    }
    if(cNorm <= 1e-9) return null;
    const cStd = Math.sqrt(cNorm);

    let bestScore = -1;
    let bestIdx = -1;
    const maxOffset = trackEnv.length - m;
    for(let off = 0; off <= maxOffset; off++) {
        let tMean = 0;
        for(let i = 0; i < m; i++) tMean += trackEnv[off + i];
        tMean /= m;
        let num = 0;
        let tNorm = 0;
        for(let i = 0; i < m; i++) {
            const cd = clipEnv[i] - cMean;
            const td = trackEnv[off + i] - tMean;
            num += cd * td;
            tNorm += td * td;
        }
        if(tNorm <= 1e-9) continue;
        const score = num / (cStd * Math.sqrt(tNorm));
        if(score > bestScore) {
            bestScore = score;
            bestIdx = off;
        }
    }

    if(bestIdx < 0 || bestScore < 0.42) return null;
    return {
        offset: Math.round(bestIdx * frameSec * 10) / 10,
        score: Math.round(bestScore * 100) / 100,
    };
};

const decodePcm200 = (ffmpegBin, sourceUrl, { seconds = 0, headers = null, timeoutMs = 10000 } = {}) => new Promise((resolve) => {
    if(!ffmpegBin || !sourceUrl) return resolve(null);
    const args = [`-hide_banner`, `-loglevel`, `error`];
    if(headers && typeof headers === `object` && Object.keys(headers).length > 0) {
        args.push(`-headers`, Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join(`\r\n`) + `\r\n`);
    }
    args.push(`-i`, sourceUrl);
    if(seconds > 0) args.push(`-t`, `${seconds}`);
    args.push(`-ac`, `1`, `-ar`, `200`, `-f`, `f32le`, `pipe:1`);

    const chunks = [];
    let total = 0;
    let settled = false;
    const proc = child_process.spawn(ffmpegBin, args, { stdio: [`ignore`, `pipe`, `ignore`] });
    const timer = setTimeout(() => {
        if(!settled) {
            settled = true;
            try { proc.kill(`SIGKILL`); } catch(e) {}
            resolve(null);
        }
    }, timeoutMs);

    proc.stdout.on(`data`, chunk => {
        total += chunk.length;
        if(total <= 8 * 1024 * 1024) chunks.push(chunk);
    });
    proc.on(`error`, () => {
        if(!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(null);
        }
    });
    proc.on(`close`, (code) => {
        if(!settled) {
            settled = true;
            clearTimeout(timer);
            if(code !== 0 || total < 400) return resolve(null);
            resolve(Buffer.concat(chunks));
        }
    });
});

const locateClipOffset = async ({ previewUrl, trackAudioUrl, httpHeaders = null, duration = 0 } = {}) => {
    if(!previewUrl || !trackAudioUrl) return null;
    const ffmpegPathUtil = require(`../../../../util/filenames/ffmpeg`);
    const ffmpegBin = ffmpegPathUtil.getPath();
    if(!ffmpegBin) return null;

    const maxTrackSec = duration > 0 ? Math.min(duration, 600) : 600;
    const [clipBuf, trackBuf] = await Promise.all([
        decodePcm200(ffmpegBin, previewUrl, { seconds: 14, timeoutMs: 8000 }),
        decodePcm200(ffmpegBin, trackAudioUrl, { seconds: maxTrackSec, headers: httpHeaders, timeoutMs: 12000 }),
    ]);
    if(!clipBuf || !trackBuf) return null;

    const clipEnv = pcmToEnvelope(clipBuf, 20);
    const trackEnv = pcmToEnvelope(trackBuf, 20);
    return findEnvelopeOffset(clipEnv, trackEnv, 0.1);
};

const tryHeatmapPreview = ({ formats, heatmap, duration }) => {
    const bestAudio = pickBestAudioFormat(formats);
    if(!bestAudio) return null;

    const dur = Number(duration) || 0;
    const clipDuration = dur > 0 ? Math.min(30, dur) : 30;
    let start = 0;
    let source = `YouTube`;
    let trackStart = 0;
    let trackSource = `Track start`;

    const heat = computeHeatmapStart(heatmap, dur, clipDuration);
    if(heat) {
        start = heat.start;
        source = `YouTube · Most Replayed`;
        trackStart = heat.start;
        trackSource = heat.source;
    } else if(dur > 45) {
        start = Math.round(dur * 0.25);
        trackStart = start;
        trackSource = `25% preview`;
    }

    return {
        url: bestAudio.url,
        start,
        clipDuration,
        source,
        label: null,
        trackStart,
        trackSource,
        trackAudioUrl: bestAudio.url,
    };
};

const getPreview = async (payload = {}) => {
    if(payload.action === `matchOffset`) {
        return locateClipOffset(payload);
    }

    const title = `${payload.title || ``}`.trim();
    const artist = `${payload.artist || ``}`.trim();
    const duration = Number(payload.duration) || 0;
    const isLongNonMusic = duration > 600 && !`${payload.extractor || ``}`.toLowerCase().includes(`spotify`);
    const bestAudio = pickBestAudioFormat(payload.formats);
    const heat = computeHeatmapStart(payload.heatmap, duration, 30);

    if(title && !isLongNonMusic) {
        const itunes = await tryItunesPreview(title, artist);
        if(itunes) {
            return Object.assign({}, itunes, {
                trackStart: heat ? heat.start : null,
                trackSource: heat ? heat.source : null,
                trackAudioUrl: bestAudio ? bestAudio.url : null,
                trackHeaders: (bestAudio && bestAudio.http_headers) || payload.httpHeaders || null,
            });
        }

        const deezer = await tryDeezerPreview(title, artist);
        if(deezer) {
            return Object.assign({}, deezer, {
                trackStart: heat ? heat.start : null,
                trackSource: heat ? heat.source : null,
                trackAudioUrl: bestAudio ? bestAudio.url : null,
                trackHeaders: (bestAudio && bestAudio.http_headers) || payload.httpHeaders || null,
            });
        }
    }

    return tryHeatmapPreview({
        formats: payload.formats,
        heatmap: payload.heatmap,
        duration,
    });
};

module.exports = {
    type: `handle`,
    func: (_e, payload) => getPreview(payload),
    getPreview,
    tryHeatmapPreview,
    computeHeatmapStart,
    pcmToEnvelope,
    findEnvelopeOffset,
};
