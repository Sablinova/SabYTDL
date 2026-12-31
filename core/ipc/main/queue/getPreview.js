const { compareTwoStrings } = require(`string-similarity`);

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

const tryHeatmapPreview = ({ formats, heatmap, duration }) => {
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

    if(audioFormats.length === 0) return null;

    const dur = Number(duration) || 0;
    const clipDuration = dur > 0 ? Math.min(30, dur) : 30;
    let start = 0;
    let source = `YouTube`;

    if(Array.isArray(heatmap) && heatmap.length > 0) {
        const peak = heatmap.reduce((best, cur) => {
            if(!cur || typeof cur.value !== `number`) return best;
            return !best || cur.value > best.value ? cur : best;
        }, null);
        if(peak && Number.isFinite(Number(peak.start_time))) {
            start = Math.max(0, Number(peak.start_time));
            if(dur > 0 && start + clipDuration > dur) start = Math.max(0, dur - clipDuration);
            source = `YouTube · Most Replayed`;
        }
    } else if(dur > 45) {
        start = Math.round(dur * 0.25);
    }

    return {
        url: audioFormats[0].url,
        start,
        clipDuration,
        source,
        label: null,
    };
};

const getPreview = async (payload = {}) => {
    const title = `${payload.title || ``}`.trim();
    const artist = `${payload.artist || ``}`.trim();
    const duration = Number(payload.duration) || 0;
    const isLongNonMusic = duration > 600 && !`${payload.extractor || ``}`.toLowerCase().includes(`spotify`);

    if(title && !isLongNonMusic) {
        const itunes = await tryItunesPreview(title, artist);
        if(itunes) return itunes;

        const deezer = await tryDeezerPreview(title, artist);
        if(deezer) return deezer;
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
};
