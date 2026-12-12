function openTvEpisodePicker({ catalog, current, loadSeason, select, dismiss }) {
    const lifecycle = new AbortController();
    const events = { signal: lifecycle.signal };
    let selectedSeason;
    let pending;
    let listed = [];
    let picked = false;

    function element(tag, part, text) {
        const node = document.createElement(tag);
        node.className = 'rido-tv-episodes-' + part;
        node.dataset.testSkedpal = node.className;
        if (text) node.textContent = text;
        return node;
    }

    const dialog = element('dialog', 'dialog');
    dialog.setAttribute('aria-label', 'Episodes');
    const header = element('header', 'header');
    const close = element('button', 'close', 'Close');
    close.type = 'button';
    header.append(element('h2', 'heading', 'Episodes'), close);
    const columns = element('div', 'columns');
    const seasons = element('div', 'seasons');
    seasons.setAttribute('role', 'group');
    seasons.setAttribute('aria-label', 'Seasons');
    const episodes = element('div', 'list');
    episodes.setAttribute('role', 'group');
    episodes.setAttribute('aria-label', 'Episodes in selected season');
    const status = element('p', 'status');
    status.setAttribute('role', 'status');
    const retry = element('button', 'retry', 'Retry');
    retry.type = 'button';
    const rows = element('div', 'rows');
    episodes.append(status, retry, rows);
    columns.append(seasons, episodes);
    dialog.append(header, columns);

    const seasonButtons = catalog.seasons.map(number => {
        const button = element('button', 'season', number === 0 ? 'Specials' : 'Season ' + number);
        button.type = 'button';
        button.dataset.ridoTvSeason = number;
        seasons.append(button);
        return button;
    });

    async function showSeason(number, focusEpisode = false) {
        selectedSeason = number;
        pending?.abort();
        const request = new AbortController();
        pending = request;
        listed = [];
        rows.replaceChildren();
        for (const button of seasonButtons) button.setAttribute('aria-pressed', String(Number(button.dataset.ridoTvSeason) === number));
        retry.hidden = true;
        const cached = catalog.episodes.get(number);
        status.textContent = cached ? '' : 'Loading episodes…';
        const entries = cached || await loadSeason(number, request.signal);
        if (request.signal.aborted) return;
        listed = entries;
        if (!entries.length) {
            status.textContent = 'Episodes couldn’t load.';
            retry.hidden = false;
            return;
        }
        catalog.episodes.set(number, entries);
        status.textContent = '';
        rows.append(...entries.map((entry, index) => {
            const button = element('button', 'episode');
            button.type = 'button';
            button.dataset.ridoTvEpisode = index;
            const active = number === current.season && entry.number === current.episode;
            if (active) button.setAttribute('aria-current', 'true');
            button.append(element('span', 'number', String(entry.number)),
                element('span', 'title', entry.name || 'Episode ' + entry.number));
            if (active) button.append(element('span', 'current', 'Now playing'));
            return button;
        }));
        episodes.scrollTop = 0;
        if (focusEpisode) (rows.querySelector('[aria-current="true"]') || rows.querySelector('button'))?.focus();
    }

    function chooseSeason(event) {
        const button = event.target.closest('[data-rido-tv-season]');
        const number = Number(button?.dataset.ridoTvSeason);
        if (catalog.seasons.includes(number) && number !== selectedSeason) showSeason(number);
    }

    function chooseEpisode(event) {
        const button = event.target.closest('[data-rido-tv-episode]');
        const entry = button && listed[Number(button.dataset.ridoTvEpisode)];
        if (!entry) return;
        if (button.hasAttribute('aria-current')) dialog.close();
        else if (select(entry)) {
            picked = true;
            dialog.close();
        }
    }

    function closePicker() { dialog.close(); }
    function retrySeason() { showSeason(selectedSeason); }
    function cleanup() {
        pending?.abort();
        lifecycle.abort();
        dialog.remove();
        dismiss(picked);
    }

    close.addEventListener('click', closePicker, events);
    retry.addEventListener('click', retrySeason, events);
    seasons.addEventListener('click', chooseSeason, events);
    rows.addEventListener('click', chooseEpisode, events);
    dialog.addEventListener('close', cleanup, { ...events, once: true });
    document.body.append(dialog);
    dialog.showModal();
    showSeason(current.season, true);
    return closePicker;
}
