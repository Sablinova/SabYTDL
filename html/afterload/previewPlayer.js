(() => {
    let activeAudio = null;
    let activeTimer = null;
    let activeFadeTimer = null;
    let activeCleanup = null;

    const formatSec = (s) => {
        const clamped = Math.max(0, Math.floor(s));
        const m = Math.floor(clamped / 60);
        const sec = clamped % 60;
        return `${m}:${`${sec}`.padStart(2, `0`)}`;
    };

    const stopActivePreview = () => {
        if(activeTimer) {
            clearInterval(activeTimer);
            activeTimer = null;
        }
        if(activeFadeTimer) {
            clearInterval(activeFadeTimer);
            activeFadeTimer = null;
        }
        if(activeAudio) {
            const old = activeAudio;
            activeAudio = null;
            try {
                old.pause();
                old.removeAttribute(`src`);
                old.load();
            } catch(e) {}
        }
        if(activeCleanup) {
            const cb = activeCleanup;
            activeCleanup = null;
            cb();
        }
    };

    window.stopMediaPreview = stopActivePreview;

    window.attachPreviewButton = (headingContainer, info) => {
        if(!headingContainer || !info || info.entries || !window.mainQueue || typeof window.mainQueue.getPreview != `function`) return;

        const existing = headingContainer.querySelector(`.sab-preview-bar`);
        if(existing) existing.remove();
        stopActivePreview();

        const title = (info.media_metadata && info.media_metadata.general && info.media_metadata.general.title) || info.title || ``;
        const artist = (info.media_metadata && info.media_metadata.general && info.media_metadata.general.artist) || info.artist || ``;
        const duration = Number(info.originalDuration || (info.duration && typeof info.duration == `number` ? info.duration : (info.duration && info.duration.units ? info.duration.units.ms / 1000 : 0))) || 0;
        const hasAudioFmt = Array.isArray(info.formats) && info.formats.some(f => f && f.audio && f.url);
        if(!title && !hasAudioFmt) return;

        const bar = document.createElement(`div`);
        bar.className = `sab-preview-bar`;

        const btn = document.createElement(`button`);
        btn.type = `button`;
        btn.className = `sab-preview-btn`;
        btn.setAttribute(`aria-label`, `Preview popular 30-second clip`);

        const icon = document.createElement(`i`);
        icon.className = `fas fa-play`;
        btn.appendChild(icon);

        const infoCol = document.createElement(`div`);
        infoCol.className = `sab-preview-info`;

        const label = document.createElement(`div`);
        label.className = `sab-preview-label`;
        label.textContent = `Preview 30s`;

        const progressWrap = document.createElement(`div`);
        progressWrap.className = `sab-preview-progress`;
        const progressFill = document.createElement(`div`);
        progressFill.className = `sab-preview-progress-fill`;
        progressWrap.appendChild(progressFill);

        infoCol.appendChild(label);
        infoCol.appendChild(progressWrap);

        bar.appendChild(btn);
        bar.appendChild(infoCol);
        headingContainer.appendChild(bar);

        let isPlaying = false;
        let isLoading = false;

        const resetUI = (msg = `Preview 30s`) => {
            isPlaying = false;
            isLoading = false;
            btn.disabled = false;
            icon.className = `fas fa-play`;
            label.textContent = msg;
            progressFill.style.width = `0%`;
            bar.classList.remove(`is-playing`);
        };

        btn.addEventListener(`click`, async () => {
            if(isPlaying || isLoading) {
                stopActivePreview();
                resetUI();
                return;
            }

            stopActivePreview();
            isLoading = true;
            icon.className = `fas fa-spinner fa-spin`;
            label.textContent = `Finding popular clip...`;

            let preview = null;
            try {
                preview = await window.mainQueue.getPreview({
                    title,
                    artist,
                    url: info.webpage_url || info.url || ``,
                    extractor: info.extractor || ``,
                    duration,
                    heatmap: Array.isArray(info.heatmap) ? info.heatmap : null,
                    formats: Array.isArray(info.formats) ? info.formats.map(f => ({
                        url: f.url,
                        audio: Boolean(f.audio),
                        video: Boolean(f.video),
                        ext: f.ext,
                        protocol: f.protocol,
                        format_note: f.format_note,
                        abr: f.abr,
                        tbr: f.tbr,
                    })) : null,
                });
            } catch(e) {
                preview = null;
            }

            if(!isLoading) return;
            if(!preview || !preview.url) {
                resetUI(`Preview unavailable`);
                return;
            }

            const audio = new Audio();
            audio.volume = 0.9;
            audio.src = preview.url;

            const startAt = Number(preview.start) || 0;
            const clipDuration = Number(preview.clipDuration) || 30;

            activeAudio = audio;
            activeCleanup = () => resetUI();

            const beginPlayback = () => {
                if(activeAudio !== audio) return;
                if(startAt > 0 && Number.isFinite(audio.duration) && startAt < audio.duration - 2) {
                    audio.currentTime = startAt;
                }
                audio.play().then(() => {
                    isLoading = false;
                    isPlaying = true;
                    icon.className = `fas fa-stop`;
                    bar.classList.add(`is-playing`);

                    const startedWall = Date.now();
                    let fading = false;

                    activeTimer = setInterval(() => {
                        if(activeAudio !== audio) return;
                        const elapsed = (Date.now() - startedWall) / 1000;
                        const remaining = Math.max(0, clipDuration - elapsed);
                        const pct = Math.min(100, (elapsed / clipDuration) * 100);
                        progressFill.style.width = `${pct}%`;
                        label.textContent = `${preview.source} · ${formatSec(remaining)}`;

                        if(remaining <= 1.5 && !fading) {
                            fading = true;
                            const startVol = audio.volume;
                            const fadeStart = Date.now();
                            activeFadeTimer = setInterval(() => {
                                const t = Math.min(1, (Date.now() - fadeStart) / 1400);
                                audio.volume = Math.max(0, startVol * (1 - t));
                                if(t >= 1) {
                                    clearInterval(activeFadeTimer);
                                    activeFadeTimer = null;
                                }
                            }, 50);
                        }

                        if(elapsed >= clipDuration) {
                            stopActivePreview();
                        }
                    }, 120);
                }).catch(() => {
                    stopActivePreview();
                    resetUI(`Preview blocked`);
                });
            };

            audio.addEventListener(`loadedmetadata`, beginPlayback, { once: true });
            audio.addEventListener(`ended`, () => {
                if(activeAudio !== audio) return;
                stopActivePreview();
            }, { once: true });
            audio.addEventListener(`error`, () => {
                if(activeAudio !== audio) return;
                stopActivePreview();
                resetUI(`Preview failed`);
            }, { once: true });
            audio.load();
        });
    };
})();
