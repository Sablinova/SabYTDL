(() => {
    const openBugReportModal = () => {
        if(!window.system || typeof window.system.reportBug != `function`) return;
        if(document.querySelector(`.sab-bug-modal-backdrop`)) return;

        const backdrop = document.createElement(`div`);
        backdrop.className = `sab-bug-modal-backdrop`;
        backdrop.setAttribute(`role`, `dialog`);
        backdrop.setAttribute(`aria-modal`, `true`);
        backdrop.setAttribute(`aria-labelledby`, `sabBugModalTitle`);

        const modal = document.createElement(`div`);
        modal.className = `sab-bug-modal`;

        const header = document.createElement(`div`);
        header.className = `sab-bug-modal-header`;

        const title = document.createElement(`h5`);
        title.id = `sabBugModalTitle`;
        title.innerHTML = `<i class="fas fa-bug" style="margin-right: 8px; color: #00f3ff;"></i>Report a Bug`;

        const closeBtn = document.createElement(`button`);
        closeBtn.type = `button`;
        closeBtn.className = `sab-bug-modal-close`;
        closeBtn.setAttribute(`aria-label`, `Close`);
        closeBtn.innerHTML = `<i class="fas fa-times"></i>`;

        header.appendChild(title);
        header.appendChild(closeBtn);

        const desc = document.createElement(`p`);
        desc.className = `sab-bug-modal-desc`;
        desc.textContent = `Send a bug report or feedback straight to the developer. Recent app logs are scrubbed of local paths and tokens automatically.`;

        const summaryInput = document.createElement(`input`);
        summaryInput.type = `text`;
        summaryInput.className = `sab-bug-modal-input`;
        summaryInput.maxLength = 120;
        summaryInput.placeholder = `Short summary (optional)`;

        const noteInput = document.createElement(`textarea`);
        noteInput.className = `sab-bug-modal-textarea`;
        noteInput.rows = 4;
        noteInput.maxLength = 1000;
        noteInput.placeholder = `What happened? Paste steps to reproduce or URLs if helpful (optional)...`;

        const status = document.createElement(`div`);
        status.className = `sab-bug-modal-status`;
        status.setAttribute(`aria-live`, `polite`);

        const footer = document.createElement(`div`);
        footer.className = `sab-bug-modal-footer`;

        const cancelBtn = document.createElement(`button`);
        cancelBtn.type = `button`;
        cancelBtn.className = `sab-bug-btn`;
        cancelBtn.textContent = `Cancel`;

        const ghBtn = document.createElement(`button`);
        ghBtn.type = `button`;
        ghBtn.className = `sab-bug-btn`;
        ghBtn.textContent = `Open GitHub`;

        const sendBtn = document.createElement(`button`);
        sendBtn.type = `button`;
        sendBtn.className = `sab-bug-btn sab-bug-btn-primary`;
        sendBtn.textContent = `Send Report`;

        footer.appendChild(cancelBtn);
        footer.appendChild(ghBtn);
        footer.appendChild(sendBtn);

        modal.appendChild(header);
        modal.appendChild(desc);
        modal.appendChild(summaryInput);
        modal.appendChild(noteInput);
        modal.appendChild(status);
        modal.appendChild(footer);
        backdrop.appendChild(modal);
        document.body.appendChild(backdrop);

        const close = () => {
            document.removeEventListener(`keydown`, onKeyDown);
            backdrop.remove();
        };

        const onKeyDown = (e) => {
            if(e.key === `Escape`) close();
        };

        const submit = async (forceGitHub = false) => {
            const summary = summaryInput.value.trim();
            const note = noteInput.value.trim();
            sendBtn.disabled = true;
            ghBtn.disabled = true;
            status.textContent = forceGitHub ? `Opening GitHub Issues...` : `Sending report...`;

            try {
                const res = await window.system.reportBug({
                    headingText: summary || `Manual Bug Report`,
                    bodyText: note || `Submitted manually from the navbar.`,
                    note,
                    forceGitHub,
                });
                if(res && res.destination === `worker`) {
                    status.textContent = res.discordSent
                        ? `Sent! Thanks for helping improve SabYTDL.`
                        : `Submitted to GitHub Issues!`;
                    sendBtn.textContent = `Sent!`;
                    setTimeout(close, 1200);
                } else {
                    status.textContent = `Opened GitHub Issues in your browser.`;
                    ghBtn.textContent = `Opened`;
                    setTimeout(close, 1200);
                }
            } catch(e) {
                sendBtn.disabled = false;
                ghBtn.disabled = false;
                status.textContent = `Could not send right now — try Open GitHub.`;
            }
        };

        closeBtn.addEventListener(`click`, close);
        cancelBtn.addEventListener(`click`, close);
        backdrop.addEventListener(`click`, (e) => {
            if(e.target === backdrop) close();
        });
        document.addEventListener(`keydown`, onKeyDown);
        sendBtn.addEventListener(`click`, () => submit(false));
        ghBtn.addEventListener(`click`, () => submit(true));

        summaryInput.focus();
    };

    const bind = () => {
        const btn = document.getElementById(`reportBugButton`);
        if(!btn || btn.dataset.sabBound === `true`) return;
        btn.dataset.sabBound = `true`;
        btn.addEventListener(`click`, openBugReportModal);
    };

    if(document.readyState === `loading`) {
        document.addEventListener(`DOMContentLoaded`, bind);
    } else {
        bind();
    }
})();
