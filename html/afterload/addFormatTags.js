const formatBytesCompact = (bytes) => {
    if(!bytes || !Number.isFinite(bytes)) return null;
    if(bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if(bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const formatBitrateCompact = (kbps) => {
    if(!kbps || !Number.isFinite(kbps)) return null;
    if(kbps >= 1000) return `${(kbps / 1000).toFixed(1)} Mbps`;
    return `${Math.round(kbps)} kbps`;
};

const formatSampleRateCompact = (asr) => {
    if(!asr || !Number.isFinite(asr)) return null;
    const khz = asr / 1000;
    return `${Number.isInteger(khz) ? khz : khz.toFixed(1)} kHz`;
};

const shortCodecName = (codec) => {
    if(!codec || codec == `none`) return null;
    const base = `${codec}`.split(`.`)[0];
    return base == `vp09` ? `vp9` : base;
};

const formatToTags = (format) => {
    const filesize = format.filesize || format.filesize_approx || null;
    const formattedSize = formatBytesCompact(filesize);

    const tags = {
        format: format.format_note || format.format_id,
        filesize: formattedSize,
        drm: format.has_drm ? true : false,
        meta: {
            video: {},
            audio: {},
        },
        extra: [],
        summary: [],
    };
    
    if(format.language) tags.format = format.language + ` / ${tags.format}`;
    
    if(format.vcodec) tags.meta.video['Codec'] = format.vcodec;
    if(format.video_ext) tags.meta.video['Extension'] = format.video_ext;
    if(format.width && format.height) tags.meta.video['Resolution'] = `${format.width}x${format.height}`;
    if(format.dynamic_range) tags.meta.video['Dynamic Range'] = format.dynamic_range;
    if(format.fps) tags.meta.video['FPS'] = format.fps;
    if(format.vbr) tags.meta.video['Bitrate'] = formatBitrateCompact(format.vbr) || format.vbr;

    if(format.acodec) tags.meta.audio['Codec'] = format.acodec;
    if(format.audio_ext) tags.meta.audio['Extension'] = format.audio_ext;
    if(format.asr) tags.meta.audio['Sample Rate'] = formatSampleRateCompact(format.asr) || format.asr;
    if(format.abr) tags.meta.audio['Bitrate'] = formatBitrateCompact(format.abr) || format.abr;
    if(format.audio_channels) tags.meta.audio['Channels'] = format.audio_channels;

    // concise summary chips for compact row display
    if(format.video) {
        if(format.height) {
            const fpsTag = format.fps && format.fps > 30 ? `${Math.round(format.fps)}` : ``;
            tags.summary.push(`${format.height}p${fpsTag}`);
        }
        const vc = shortCodecName(format.vcodec);
        if(vc) tags.summary.push(vc);
        if(format.dynamic_range && format.dynamic_range !== `SDR`) tags.summary.push(format.dynamic_range);
        const vbr = formatBitrateCompact(format.vbr);
        if(vbr) tags.summary.push(vbr);
    }

    if(format.audio) {
        const ac = shortCodecName(format.acodec);
        if(ac) tags.summary.push(ac);
        const abr = formatBitrateCompact(format.abr);
        if(abr) tags.summary.push(abr);
        if(!format.video) {
            const sr = formatSampleRateCompact(format.asr);
            if(sr) tags.summary.push(sr);
        }
    }

    if(formattedSize) tags.summary.push(formattedSize);
    if(format.format_id) tags.summary.push(`id ${format.format_id}`);

    // extra below

    if(format.format_id) tags.extra.push(`Format ID: ${format.format_id}`);
    if(format.protocol) tags.extra.push(`Protocol: ${format.protocol}`);
    if(format.fragments && format.fragments.length) tags.extra.push(`Fragments: ${format.fragments.length}`);
    if(format.quality) tags.extra.push(`Quality: ${format.quality}`);

    return tags
};

const pickRecommendedFormats = (formats) => {
    const recMap = new Map();
    if(!Array.isArray(formats) || formats.length === 0) return recMap;

    const videoTiers = [
        { height: 2160, tol: 160, label: `4K (2160p)` },
        { height: 1440, tol: 80, label: `2K (1440p)` },
        { height: 1080, tol: 60, label: `1080p` },
        { height: 720, tol: 40, label: `720p` },
        { height: 480, tol: 40, label: `480p` },
        { height: 360, tol: 30, label: `360p` },
    ];

    const scoreVideo = (f) => {
        const vc = shortCodecName(f.vcodec) || ``;
        let score = 0;
        if(f.audio && f.video) score += 4;
        if(vc === `avc1` || vc === `h264`) score += 3;
        else if(vc === `vp9`) score += 2;
        else if(vc === `av01`) score += 1.5;
        if(f.ext === `mp4`) score += 2;
        if(f.fps && f.fps >= 50) score += 1.2;
        if(f.filesize || f.filesize_approx) score += 0.3;
        if(f.vbr) score += Math.min(f.vbr / 10000, 0.8);
        return score;
    };

    const usedIndices = new Set();
    let order = 1;

    for(const tier of videoTiers) {
        let bestIdx = -1;
        let bestScore = -Infinity;
        for(let i = 0; i < formats.length; i++) {
            const f = formats[i];
            if(!f || !f.video || !f.height || usedIndices.has(i)) continue;
            if(Math.abs(f.height - tier.height) > tier.tol) continue;
            const s = scoreVideo(f);
            if(s > bestScore) {
                bestScore = s;
                bestIdx = i;
            }
        }
        if(bestIdx !== -1) {
            const f = formats[bestIdx];
            usedIndices.add(bestIdx);
            recMap.set(bestIdx, {
                label: tier.label,
                convertHint: f.audio ? (f.ext === `mp4` ? `Ready · MP4` : `Convert → MP4`) : `Auto Audio · MP4`,
                targetExt: `mp4`,
                order: order++,
            });
        }
    }

    // Best combined video+audio stream if not already selected
    let bestBothIdx = -1;
    let bestBothScore = -Infinity;
    for(let i = 0; i < formats.length; i++) {
        const f = formats[i];
        if(!f || !f.video || !f.audio || usedIndices.has(i)) continue;
        const s = (f.height || 0) + scoreVideo(f);
        if(s > bestBothScore) {
            bestBothScore = s;
            bestBothIdx = i;
        }
    }
    if(bestBothIdx !== -1) {
        usedIndices.add(bestBothIdx);
        recMap.set(bestBothIdx, {
            label: `Quick Play`,
            convertHint: formats[bestBothIdx].ext === `mp4` ? `Video + Audio` : `Convert → MP4`,
            targetExt: `mp4`,
            order: order++,
        });
    }

    // Audio tiers: Best Audio, Best M4A, Compact Audio
    const audioCandidates = [];
    for(let i = 0; i < formats.length; i++) {
        const f = formats[i];
        if(!f || !f.audio || f.video) continue;
        const br = Number(f.abr || f.tbr || 0);
        audioCandidates.push({ idx: i, f, br });
    }
    audioCandidates.sort((a, b) => b.br - a.br || (b.f.asr || 0) - (a.f.asr || 0));

    if(audioCandidates.length > 0) {
        const best = audioCandidates[0];
        usedIndices.add(best.idx);
        recMap.set(best.idx, {
            label: `Best Audio`,
            convertHint: `Convert → MP3`,
            targetExt: `mp3`,
            order: order++,
        });

        const bestM4a = audioCandidates.find(c => !usedIndices.has(c.idx) && (c.f.ext === `m4a` || shortCodecName(c.f.acodec) === `mp4a`));
        if(bestM4a) {
            usedIndices.add(bestM4a.idx);
            recMap.set(bestM4a.idx, {
                label: `Best M4A`,
                convertHint: `Convert → MP3`,
                targetExt: `mp3`,
                order: order++,
            });
        }

        const compact = audioCandidates
            .filter(c => !usedIndices.has(c.idx) && c.br >= 40 && best.br > 0 && c.br <= best.br * 0.72)
            .sort((a, b) => a.br - b.br)[0];
        if(compact) {
            usedIndices.add(compact.idx);
            recMap.set(compact.idx, {
                label: `Compact Audio`,
                convertHint: `Convert → MP3`,
                targetExt: `mp3`,
                order: order++,
            });
        }
    }

    return recMap;
};

const renderCompactFormatCard = (card, format, formatDownloadType, recMeta=null) => {
    card.classList.add(`sab-format-card`);
    card.dataset.formatType = formatDownloadType;
    if(recMeta) {
        card.dataset.recommended = `true`;
        card.style.order = `${recMeta.order}`;
    } else {
        card.dataset.recommended = `false`;
        card.style.order = `100`;
    }

    const formatName = card.querySelector(`#formatName`);
    const list = card.querySelector(`#formatMetaList`);
    const formatTagsEl = card.querySelector(`#formatTags`);

    const listMetaItems = {
        video: list.querySelector(`#formatMetaVideoItem`).cloneNode(true),
        audio: list.querySelector(`#formatMetaAudioItem`).cloneNode(true)
    };

    list.querySelector(`#formatMetaVideoItem`).remove();
    list.querySelector(`#formatMetaAudioItem`).remove();

    const tags = formatToTags(format);

    formatName.textContent = `${recMeta ? `${recMeta.label} — ` : ``}${tags.format}${tags.drm ? ` (DRM)` : ``}`;
    formatName.title = `${tags.format}${tags.filesize ? ` (${tags.filesize})` : ``}${tags.drm ? ` (DRM)` : ``}`;

    const chipsRow = document.createElement(`div`);
    chipsRow.className = `sab-format-chips`;

    if(recMeta) {
        const recChip = document.createElement(`span`);
        recChip.className = `sab-format-chip sab-format-chip-rec`;
        recChip.textContent = `Recommended`;
        chipsRow.appendChild(recChip);

        if(recMeta.convertHint) {
            const convChip = document.createElement(`span`);
            convChip.className = `sab-format-chip sab-format-chip-convert`;
            convChip.textContent = recMeta.convertHint;
            chipsRow.appendChild(convChip);
        }
    }

    if(tags.drm) {
        const drmChip = document.createElement(`span`);
        drmChip.className = `sab-format-chip sab-format-chip-drm`;
        drmChip.textContent = `DRM`;
        chipsRow.appendChild(drmChip);
    }

    for(const text of tags.summary) {
        const chip = document.createElement(`span`);
        chip.className = `sab-format-chip`;
        chip.textContent = text;
        chipsRow.appendChild(chip);
    }

    let metaCount = 0;
    for(const type of Object.keys(tags.meta)) {
        if(!listMetaItems[type]) continue;
        for(const key of Object.keys(tags.meta[type])) {
            if(tags.meta[type][key] != `none`) {
                const item = listMetaItems[type].cloneNode(true);
                item.querySelector(`#txt`).textContent = `${key}: ${tags.meta[type][key]}`;
                list.appendChild(item);
                metaCount++;
            }
        }
    }

    const parent = list.parentNode;
    parent.insertBefore(chipsRow, list);

    if(tags.extra.length > 0) {
        formatTagsEl.classList.remove(`d-none`);
        formatTagsEl.textContent = tags.extra.join(` | `);
    }

    if(metaCount > 0 || tags.extra.length > 0) {
        const details = document.createElement(`details`);
        details.className = `sab-format-details`;

        const summary = document.createElement(`summary`);
        summary.textContent = `Details`;
        details.appendChild(summary);

        parent.insertBefore(details, list);
        details.appendChild(list);
        details.appendChild(formatTagsEl);
    } else {
        list.classList.add(`d-none`);
    }

    return tags;
};

const addRecommendedConvertButton = (card, saveOptions, btn, btnClick, recMeta) => {
    if(!recMeta) return;
    const buttonsDiv = card.querySelector(`#buttonsDiv`);
    if(!buttonsDiv) return;

    const convertBtn = document.createElement(`button`);
    convertBtn.type = `button`;
    convertBtn.className = `sab-convert-quick-btn`;
    convertBtn.textContent = recMeta.targetExt ? `Convert ${recMeta.targetExt.toUpperCase()}` : `Convert`;
    convertBtn.title = `Open Download & Convert options`;
    convertBtn.addEventListener(`click`, async () => {
        const outExt = saveOptions.querySelector(`#outputExtension`);
        if(outExt && recMeta.targetExt) outExt.value = recMeta.targetExt;
        if(saveOptions.classList.contains(`d-none`)) {
            await saveOptionsAnimations.fadeIn(btn, saveOptions, btnClick);
        }
        const convertToggle = saveOptions.querySelector(`#convertDownload`);
        if(convertToggle && !convertToggle.classList.contains(`d-none`)) {
            convertToggle.click();
        }
    });

    buttonsDiv.insertBefore(convertBtn, btn);
};

const createFormatFilterBar = (formatList, formats, recMap) => {
    const counts = { recommended: recMap ? recMap.size : 0, all: formats.length, both: 0, video: 0, audio: 0 };
    for(const f of formats) {
        if(f.audio && f.video) counts.both++;
        else if(f.video) counts.video++;
        else if(f.audio) counts.audio++;
    }

    const activeTypes = [counts.both, counts.video, counts.audio].filter(c => c > 0).length;
    if(formats.length < 2 || (activeTypes < 2 && counts.recommended === 0)) return null;

    const defaultKey = counts.recommended > 0 && formats.length > counts.recommended ? `recommended` : `all`;

    const bar = document.createElement(`div`);
    bar.className = `sab-format-filters`;
    bar.setAttribute(`role`, `group`);
    bar.setAttribute(`aria-label`, `Filter formats`);
    bar.style.order = `0`;

    const defs = [
        counts.recommended > 0 ? { key: `recommended`, label: `Recommended (${counts.recommended})` } : null,
        { key: `all`, label: `All (${counts.all})` },
        counts.both ? { key: `both`, label: `Video + Audio (${counts.both})` } : null,
        counts.video ? { key: `video`, label: `Video (${counts.video})` } : null,
        counts.audio ? { key: `audio`, label: `Audio (${counts.audio})` } : null,
    ].filter(Boolean);

    const setFilter = (key) => {
        for(const b of bar.querySelectorAll(`.sab-filter-pill`)) {
            b.setAttribute(`aria-pressed`, b.dataset.filter === key ? `true` : `false`);
        }
        for(const card of formatList.querySelectorAll(`.sab-format-card`)) {
            const visible = key === `all`
                ? true
                : key === `recommended`
                    ? card.dataset.recommended === `true`
                    : card.dataset.formatType === key;
            card.hidden = !visible;
            card.classList.toggle(`d-none`, !visible);
        }
    };

    for(const def of defs) {
        const pill = document.createElement(`button`);
        pill.type = `button`;
        pill.className = `sab-filter-pill`;
        pill.dataset.filter = def.key;
        pill.textContent = def.label;
        pill.setAttribute(`aria-pressed`, def.key === defaultKey ? `true` : `false`);
        pill.addEventListener(`click`, () => setFilter(def.key));
        bar.appendChild(pill);
    }

    bar.applyDefault = () => setFilter(defaultKey);
    formatList.appendChild(bar);
    return bar;
};