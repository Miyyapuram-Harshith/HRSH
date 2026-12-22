const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.HRSH_URL || 'http://localhost:8787';
(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const pages = [], errors = [];
    try {
        const room = await fetch(base + '/api/create-room', { method: 'POST', body: JSON.stringify({ gameId: 'typing', countdownSeconds: 1, maxPlayers: 2 }) }).then(r => r.json());
        const btn = (p, name) => p.getByRole('button', { name, exact: true });
        let updates = 0;
        for (const mobile of [false, true]) {
            const p = await browser.newPage({ viewport: mobile ? { width: 375, height: 740 } : { width: 1280, height: 850 }, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
            pages.push(p);
            p.setDefaultTimeout(5000);
            await p.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
            p.on('pageerror', e => errors.push(e.message));
            p.on('websocket', socket => socket.on('framereceived', ({payload}) => {
                if (!mobile && JSON.parse(payload).type === 'MATCH_PROGRESS_UPDATE') updates++;
            }));
            await p.goto(base + room.roomUrl);
            await p.locator('#player-name').fill(mobile ? 'GuestTest' : 'HostTest');
            await p.locator('button[type=submit]').click();
            await btn(p, 'CLICK TO READY').waitFor();
            if (!mobile)
                assert(await btn(p, 'Start match').isDisabled());
        }
        const [a, b] = pages;
        await btn(b,'CLICK TO READY').tap();
        await btn(a,'Start match').click();
        const input = p => p.getByLabel('Type the passage');
        await Promise.all(pages.map(p => input(p).waitFor()));
        const passage = (await a.locator('.passage').textContent()).replace('·',' ');
        const marker = (p, name, position) =>
            p.locator(`.race-cursors i[data-name="${name}"][data-position="${position}"]`);
        async function aligned(p, name, position) {
            const caret = marker(p, name, position);
            await caret.waitFor();
            const [box, glyph] = await Promise.all([caret.boundingBox(), p.locator('.passage span').nth(position).boundingBox()]);
            assert(Math.abs(box.x - glyph.x) < 2 && Math.abs(box.y - glyph.y) < 2, JSON.stringify({box,glyph}));
        }
        await aligned(b,'HostTest',0);
        await a.waitForTimeout(750);
        assert.equal(updates,0);
        await input(b).tap();
        const t = Date.now();
        await b.keyboard.type(passage[0]);
        await aligned(a,'GuestTest',1);
        assert(updates>0);
        console.log('First remote cursor visible in',Date.now()-t,'ms');
        await b.keyboard.type(passage.slice(1,8));
        await aligned(a,'GuestTest',8);
        await b.keyboard.press('Backspace');
        await aligned(a,'GuestTest',7);
        await input(a).click();
        await a.keyboard.type(passage.slice(0,12));
        await aligned(b,'HostTest',12);
        await b.getByText('5 ahead',{exact:true}).waitFor();
        await b.setViewportSize({width:320,height:720});
        await b.waitForTimeout(150);
        await aligned(b,'HostTest',12);
        assert(await b.evaluate(()=>document.body.scrollWidth <= window.innerWidth));
        await b.reload();
        await input(b).waitFor();
        assert.equal(await input(b).inputValue(),passage.slice(0,7));
        const watcher = await browser.newPage({serviceWorkers:'block'});
        watcher.setDefaultTimeout(6000);
        await watcher.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
        await watcher.goto(base + room.roomUrl);
        await watcher.locator('#player-name').fill('Watcher');
        await watcher.locator('button[type=submit]').click();
        await aligned(watcher,'HostTest',12);
        await aligned(watcher,'GuestTest',7);
        assert.equal(await input(watcher).count(),0);
        await watcher.getByLabel('Follow racer').selectOption({label:'GuestTest'});
        await a.keyboard.type(passage.slice(12,110));
        await b.getByText('103 ahead',{exact:true}).waitFor();
        await aligned(watcher,'GuestTest',7);
        await watcher.getByLabel('Follow racer').selectOption({label:'Leader'});
        await watcher.locator('.race-cursors i[data-name="HostTest"][data-position="110"]').waitFor();
        assert.deepEqual(errors,[]);
        console.log('Idle, two-way positions, backspace, resize, reconnect, spectator and distant racer passed');
    } finally {
        await browser.close();
    }
})();
