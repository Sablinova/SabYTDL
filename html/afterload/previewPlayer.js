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

    const stopFade = () => {
        if(activeFadeTimer) {
            clearInterval(activeFadeTimer);
            activeFadeTimer = null;
        }
    };

    const stopActivePreview = () => {
        if(activeTimer) {
            clearInterval(activeTimer);
            activeTimer = null;
        }
        stopFade();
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

    const applyClipToTrim = async (headingContainer, clip) => {
        const listbox = headingContainer.closest(`#listbox`) || document.querySelector(`#listbox`);
        if(!listbox || !clip) return false;

        const qualityButtons = listbox.querySelector(`#qualityButtons`);
        const saveOptions = qualityButtons && qualityButtons.querySelector(`#saveOptions`);
        if(saveOptions && saveOptions.classList.contains(`d-none`)) {
            const openBtn = qualityButtons.querySelector(`#downloadBest:not(.d-none)`)
                || qualityButtons.querySelector(`.downloadBestFormat:not(.d-none)`);
            if(openBtn) openBtn.click();
            await new Promise(r => setTimeout(r, 80));
        }

        const activeSaveOpts = (qualityButtons && qualityButtons.querySelector(`#saveOptions`)) || listbox.querySelector(`#saveOptions`);
        if(!activeSaveOpts) return false;

        const trimOptions = activeSaveOpts.querySelector(`#trimOptions`);
        if(!trimOptions || trimOptions.classList.contains(`d-none`)) {
            const ffmpegOptions = activeSaveOpts.querySelector(`#ffmpegOptions`);
            const convertBtn = activeSaveOpts.querySelector(`#convertDownload`);
            if(ffmpegOptions && ffmpegOptions.classList.contains(`d-none`) && convertBtn && !convertBtn.classList.contains(`d-none`)) {
                convertBtn.click();
                await new Promise(r => setTimeout(r, 120));
            }
        }

        const trimFrom = activeSaveOpts.querySelector(`#trimFrom`);
        const trimTo = activeSaveOpts.querySelector(`#trimTo`);
        const trimFromInput = activeSaveOpts.querySelector(`#trimFromInput`);
        const trimToInput = activeSaveOpts.querySelector(`#trimToInput`);
        const finalTrimOptions = activeSaveOpts.querySelector(`#trimOptions`);
        if(!trimFrom || !trimTo || !finalTrimOptions || finalTrimOptions.classList.contains(`d-none`)) return false;

        const maxMs = Number(trimTo.max) || 0;
        if(maxMs <= 0) return false;

        const fromMs = Math.max(0, Math.min(Math.round(clip.start * 1000), maxMs));
        const toMs = Math.max(fromMs, Math.min(Math.round(clip.end * 1000), maxMs));

        trimFrom.value = `0`;
        trimFrom.dispatchEvent(new Event(`input`, { bubbles: true }));
        trimTo.value = `${toMs}`;
        trimTo.dispatchEvent(new Event(`input`, { bubbles: true }));
        trimFrom.value = `${fromMs}`;
        trimFrom.dispatchEvent(new Event(`input`, { bubbles: true }));
        if(trimFromInput) trimFromInput.dispatchEvent(new Event(`blur`, { bubbles: true }));
        if(trimToInput) trimToInput.dispatchEvent(new Event(`blur`, { bubbles: true }));

        finalTrimOptions.scrollIntoView({ behavior: `smooth`, block: `center` });
        return true;
    };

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

        let selectedLen = 30;
        let lastClip = null;
        let activePreview = null;
        let activeStartAt = 0;
        let activeClipDur = 30;
        let isPlaying = false;
        let isLoading = false;
        let isDragging = false;
        let fading = false;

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

        const topRow = document.createElement(`div`);
        topRow.className = `sab-preview-top`;

        const label = document.createElement(`div`);
        label.className = `sab-preview-label`;
        label.textContent = `Preview ${selectedLen}s`;

        const actions = document.createElement(`div`);
        actions.className = `sab-preview-actions`;

        const lenToggle = document.createElement(`button`);
        lenToggle.type = `button`;
        lenToggle.className = `sab-preview-pill`;
        lenToggle.textContent = `${selectedLen}s`;
        lenToggle.title = `Toggle preview clip length (15s / 30s)`;
        lenToggle.setAttribute(`aria-label`, `Toggle preview length between 15 and 30 seconds`);

        const trimBtn = document.createElement(`button`);
        trimBtn.type = `button`;
        trimBtn.className = `sab-preview-pill sab-preview-trim-btn`;
        trimBtn.textContent = `Use in Trim`;
        trimBtn.disabled = true;
        trimBtn.title = `Play a preview first to fill Trim From / To`;

        actions.appendChild(lenToggle);
        actions.appendChild(trimBtn);
        topRow.appendChild(label);
        topRow.appendChild(actions);

        const scrubber = document.createElement(`input`);
        scrubber.type = `range`;
        scrubber.className = `sab-preview-scrubber`;
        scrubber.min = `0`;
        scrubber.max = `1000`;
        scrubber.value = `0`;
        scrubber.disabled = true;
        scrubber.setAttribute(`aria-label`, `Seek preview clip`);
        scrubber.style.setProperty(`--sab-preview-pct`, `0%`);

        infoCol.appendChild(topRow);
        infoCol.appendChild(scrubber);

        bar.appendChild(btn);
        bar.appendChild(infoCol);
        headingContainer.appendChild(bar);

        const setScrubberPct = (pct) => {
            const clamped = Math.max(0, Math.min(100, pct));
            scrubber.value = `${Math.round(clamped * 10)}`;
            scrubber.style.setProperty(`--sab-preview-pct`, `${clamped}%`);
        };

        const updateTrimTooltip = () => {
            if(!lastClip) {
                trimBtn.disabled = true;
                trimBtn.title = `Play a preview first to fill Trim From / To`;
                return;
            }
            trimBtn.disabled = false;
            if(Number.isFinite(lastClip.trackStart)) {
                const end = lastClip.duration > 0
                    ? Math.min(lastClip.duration, lastClip.trackStart + selectedLen)
                    : (lastClip.trackStart + selectedLen);
                trimBtn.title = `Set Trim ${formatSec(lastClip.trackStart)} – ${formatSec(end)} (${lastClip.trackSource || lastClip.source})`;
            } else if(lastClip.trackAudioUrl) {
                trimBtn.title = `Detect where this ${selectedLen}s clip starts in the track and fill Trim`;
            } else {
                trimBtn.title = `${lastClip.source} clip doesn't include a track timestamp`;
            }
        };

        const resetUI = (msg = `Preview ${selectedLen}s`) => {
            isPlaying = false;
            isLoading = false;
            isDragging = false;
            fading = false;
            activePreview = null;
            btn.disabled = false;
            icon.className = `fas fa-play`;
            label.textContent = msg;
            scrubber.disabled = true;
            setScrubberPct(0);
            bar.classList.remove(`is-playing`);
            updateTrimTooltip();
        };

        lenToggle.addEventListener(`click`, () => {
            selectedLen = selectedLen === 30 ? 15 : 30;
            lenToggle.textContent = `${selectedLen}s`;
            btn.setAttribute(`aria-label`, `Preview popular ${selectedLen}-second clip`);
            if(isPlaying && activeAudio) {
                const maxByAudio = Number.isFinite(activeAudio.duration) ? Math.max(1, activeAudio.duration - activeStartAt) : selectedLen;
                activeClipDur = Math.min(selectedLen, maxByAudio);
                if(lastClip) {
                    lastClip.clipLen = activeClipDur;
                    updateTrimTooltip();
                }
                const elapsed = Math.max(0, activeAudio.currentTime - activeStartAt);
                if(elapsed >= activeClipDur) {
                    stopActivePreview();
                }
            } else if(!isLoading) {
                label.textContent = `Preview ${selectedLen}s`;
            }
        });

        scrubber.addEventListener(`pointerdown`, () => { isDragging = true; });
        scrubber.addEventListener(`pointerup`, () => { isDragging = false; });
        scrubber.addEventListener(`input`, () => {
            if(!isPlaying || !activeAudio) return;
            const pct = Math.max(0, Math.min(100, Number(scrubber.value) / 10));
            const targetOffset = (pct / 100) * activeClipDur;
            activeAudio.currentTime = activeStartAt + targetOffset;
            setScrubberPct(pct);
            const remaining = Math.max(0, activeClipDur - targetOffset);
            if(remaining > 1.5 && fading) {
                stopFade();
                fading = false;
                activeAudio.volume = 0.9;
            }
            if(activePreview) {
                label.textContent = `${activePreview.source} · ${formatSec(targetOffset)} / ${formatSec(activeClipDur)}`;
            }
        });
        scrubber.addEventListener(`change`, () => { isDragging = false; });

        trimBtn.addEventListener(`click`, async () => {
            if(!lastClip) return;
            const prevText = `Use in Trim`;
            trimBtn.disabled = true;

            if(!Number.isFinite(lastClip.trackStart) && lastClip.previewUrl && lastClip.trackAudioUrl) {
                trimBtn.textContent = `Matching...`;
                try {
                    const matched = await window.mainQueue.getPreview({
                        action: `matchOffset`,
                        previewUrl: lastClip.previewUrl,
                        trackAudioUrl: lastClip.trackAudioUrl,
                        httpHeaders: lastClip.trackHeaders || null,
                        duration: lastClip.duration || duration,
                    });
                    if(matched && matched.offset !== null && matched.offset !== undefined && Number.isFinite(Number(matched.offset))) {
                        lastClip.trackStart = Number(matched.offset);
                        lastClip.trackSource = `Matched (${Math.round((matched.score || 0) * 100)}%)`;
                    }
                } catch(e) {}
            }

            if(!Number.isFinite(lastClip.trackStart)) {
                trimBtn.textContent = `No offset`;
                setTimeout(() => {
                    trimBtn.textContent = prevText;
                    updateTrimTooltip();
                }, 1800);
                return;
            }

            const start = Math.max(0, lastClip.trackStart);
            const end = lastClip.duration > 0 ? Math.min(lastClip.duration, start + selectedLen) : (start + selectedLen);
            const ok = await applyClipToTrim(headingContainer, { start, end, source: lastClip.trackSource || lastClip.source });
            trimBtn.textContent = ok ? `Trim ${formatSec(start)}` : `Unavailable`;
            setTimeout(() => {
                trimBtn.textContent = prevText;
                updateTrimTooltip();
            }, 1800);
        });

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
                        http_headers: f.http_headers || null,
                    })) : null,
                    httpHeaders: info._headers || info.http_headers || null,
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

            const rawStart = Number(preview.start) || 0;
            const rawClipDur = Number(preview.clipDuration) || 30;
            activePreview = preview;
            activeStartAt = rawStart;
            activeClipDur = Math.min(selectedLen, rawClipDur);

            activeAudio = audio;
            activeCleanup = () => resetUI();

            const beginPlayback = () => {
                if(activeAudio !== audio) return;
                if(Number.isFinite(audio.duration) && audio.duration > 0) {
                    if(activeStartAt >= audio.duration - 1) activeStartAt = 0;
                    activeClipDur = Math.min(activeClipDur, Math.max(1, audio.duration - activeStartAt));
                    if(activeStartAt > 0) audio.currentTime = activeStartAt;
                }
                lastClip = {
                    trackStart: preview.trackStart !== null && preview.trackStart !== undefined && Number.isFinite(Number(preview.trackStart)) ? Number(preview.trackStart) : null,
                    trackSource: preview.trackSource || null,
                    clipLen: activeClipDur,
                    previewUrl: preview.url,
                    trackAudioUrl: preview.trackAudioUrl || null,
                    trackHeaders: preview.trackHeaders || info._headers || null,
                    duration,
                    source: preview.source,
                };
                updateTrimTooltip();

                audio.play().then(() => {
                    if(activeAudio !== audio) return;
                    isLoading = false;
                    isPlaying = true;
                    fading = false;
                    icon.className = `fas fa-stop`;
                    scrubber.disabled = false;
                    bar.classList.add(`is-playing`);

                    activeTimer = setInterval(() => {
                        if(activeAudio !== audio) return;
                        const elapsed = Math.max(0, audio.currentTime - activeStartAt);
                        const remaining = Math.max(0, activeClipDur - elapsed);
                        if(!isDragging) {
                            const pct = activeClipDur > 0 ? Math.min(100, (elapsed / activeClipDur) * 100) : 0;
                            setScrubberPct(pct);
                            label.textContent = `${preview.source} · ${formatSec(elapsed)} / ${formatSec(activeClipDur)}`;
                        }

                        if(remaining <= 1.5 && !fading) {
                            fading = true;
                            const startVol = audio.volume;
                            const fadeStart = Date.now();
                            activeFadeTimer = setInterval(() => {
                                const t = Math.min(1, (Date.now() - fadeStart) / 1400);
                                audio.volume = Math.max(0, startVol * (1 - t));
                                if(t >= 1) stopFade();
                            }, 50);
                        }

                        if(elapsed >= activeClipDur) {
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
