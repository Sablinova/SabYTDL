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

const renderCompactFormatCard = (card, format, formatDownloadType) => {
    card.classList.add(`sab-format-card`);
    card.dataset.formatType = formatDownloadType;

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

    formatName.textContent = `${tags.format}${tags.drm ? ` (DRM)` : ``}`;
    formatName.title = `${tags.format}${tags.filesize ? ` (${tags.filesize})` : ``}${tags.drm ? ` (DRM)` : ``}`;

    const chipsRow = document.createElement(`div`);
    chipsRow.className = `sab-format-chips`;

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

const createFormatFilterBar = (formatList, formats) => {
    const counts = { all: formats.length, both: 0, video: 0, audio: 0 };
    for(const f of formats) {
        if(f.audio && f.video) counts.both++;
        else if(f.video) counts.video++;
        else if(f.audio) counts.audio++;
    }

    const activeTypes = [counts.both, counts.video, counts.audio].filter(c => c > 0).length;
    if(formats.length < 2 || activeTypes < 2) return null;

    const bar = document.createElement(`div`);
    bar.className = `sab-format-filters`;
    bar.setAttribute(`role`, `group`);
    bar.setAttribute(`aria-label`, `Filter formats`);

    const defs = [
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
            const visible = key === `all` || card.dataset.formatType === key;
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
        pill.setAttribute(`aria-pressed`, def.key === `all` ? `true` : `false`);
        pill.addEventListener(`click`, () => setFilter(def.key));
        bar.appendChild(pill);
    }

    formatList.appendChild(bar);
    return bar;
};