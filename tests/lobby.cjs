const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.HRSH_URL || 'http://localhost:8787';
(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const pages = [];
    try {
        const room = await fetch(base + '/api/create-room', { method: 'POST', body: JSON.stringify({ gameId: 'tic-tac-toe', countdownSeconds: 1, maxPlayers: 2 }) }).then(r => r.json());
        const btn = (p, name) => p.getByRole('button', { name, exact: true });
        for (const mobile of [false, true]) {
            const p = await browser.newPage({ viewport: mobile ? { width: 375, height: 740 } : { width: 1280, height: 850 }, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
            pages.push(p);
            p.setDefaultTimeout(5000);
            await p.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
            p.on('pageerror', e => console.log('ERROR', e.message));
            await p.goto(base + room.roomUrl);
            await p.locator('#player-name').fill(mobile ? 'GuestTest' : 'HostTest');
            await p.locator('button[type=submit]').click();
            await btn(p, 'CLICK TO READY').waitFor();
            if (!mobile)
                assert(await btn(p, 'Start match').isDisabled());
        }
        const [a, b] = pages;
        await a.getByText('GuestTest', { exact: false }).first().waitFor();
        await btn(b, 'CLICK TO READY').tap();
        await a.getByText('Ready ✓', { exact: true }).first().waitFor();
        console.log('Guest ready received');
        await a.waitForTimeout(12500);
        await btn(a, 'CLICK TO READY').click();
        await btn(a, 'READY ✓').waitFor();
        await b.getByText('2 of 2 ready', { exact: false }).waitFor();
        console.log('Ready sync after idle');
        await btn(a, 'Start match').click();
        await Promise.all(pages.map(p => p.getByLabel('Square 1 empty').waitFor()));
        await a.getByLabel('Square 1 empty').click();
        await b.getByLabel('Square 1 empty').waitFor({ state: 'hidden' });
        // Idle again during a turn, including across a heartbeat.
        await b.waitForTimeout(17000);
        await b.getByLabel('Square 2 empty').tap();
        await a.getByLabel('Square 2 empty').waitFor({ state: 'hidden' });
        for (const [page, square] of [[a, 4], [b, 3], [a, 7]]) {
            const cell = page.getByLabel('Square ' + square + ' empty');
            if (page === b)
                await cell.tap();
            else
                await cell.click();
        }
        await btn(a, 'Play Again').click();
        await btn(b, 'CLICK TO READY').waitFor();
        await btn(a, 'Leave Room').click();
        await btn(b, 'Start match').waitFor();
        assert(await btn(b, 'Start match').isDisabled());
        console.log('Idle turn, moves, results, rematch and host handoff passed');
    }
    catch (e) {
        for (const p of pages)
            console.log((await p.locator('body').innerText()).slice(0, 410));
        throw e;
    }
    finally {
        await browser.close();
    }
})();
