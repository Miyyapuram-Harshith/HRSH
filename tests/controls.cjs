const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        for (const mobile of [false, true]) {
            const p = await browser.newPage({ viewport: mobile ? { width: 375, height: 740 } : { width: 1280, height: 850 }, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
            const base = process.env.HRSH_URL || 'http://localhost:8787';
            const button = name => p.getByRole('button', { name, exact: true });
            const hit = async (l) => mobile ? l.tap() : l.click();
            const wait = ms => new Promise(r => setTimeout(r, ms));
            p.setDefaultTimeout(6000);
            await p.route('**/*', async (r) => {
                if (!r.request().url().startsWith(base))
                    return r.abort();
                if (r.request().url().endsWith('/api/player/sync'))
                    await wait(2000);
                return r.continue().catch(() => { });
            });
            const errors = [];
            p.on('pageerror', e => errors.push(e.message));
            await p.goto(base + '/games/snake');
            await p.locator('#player-name').fill('OrbitTester');
            const t = Date.now();
            await hit(p.locator('button[type=submit]'));
            await p.getByText('Play Now', { exact: false }).first().waitFor();
            console.log('mobile', mobile, 'onboarding ms', Date.now() - t);
            await hit(p.getByText('Play Now', { exact: false }).first());
            const start = button('Start Game');
            await start.waitFor();
            if (!mobile)
                await start.press('Enter');
            else
                await hit(start);
            await wait(120);
            await button('Pause game').waitFor();
            await hit(button('Go back'));
            await p.getByText('Quit Game?', { exact: true }).waitFor();
            await hit(button('Cancel'));
            await hit(button('Pause game'));
            await hit(button('Restart'));
            await start.waitFor();
            await hit(button('Go back'));
            await hit(button('Add to favorites'));
            await button('Remove from favorites').waitFor();
            await p.goto(base + '/games/typing-race?play=1');
            await hit(button('Words'));
            await hit(button('10'));
            if (!mobile)
                assert.equal(await p.evaluate(() => document.activeElement.tagName), 'INPUT');
            const box = p.getByLabel('Type the passage');
            const first = (await p.locator('.passage').textContent())[0];
            await hit(button('Type ' + first));
            assert.equal(await box.inputValue(), first);
            await hit(button('Backspace'));
            assert.equal(await box.inputValue(), '');
            await hit(box);
            await p.keyboard.type((await p.locator('.passage').textContent()).replace('·', ' '));
            await button('Play Again').waitFor();
            assert.equal(await p.getByRole('link', {name:'Play friends'}).getAttribute('href'), '/room/create?game=typing');
            await hit(button('Play Again'));
            assert.equal(await button('Words').getAttribute('aria-pressed'), 'true');
            await p.goto(base + '/profile');
            await hit(button('Edit name'));
            const name = p.getByLabel('Nickname', {exact:true});
            await name.fill('OrbitTwo');
            await name.press('Enter');
            await p.getByRole('heading', {name:'OrbitTwo'}).waitFor();
            await hit(button('Edit name'));
            await name.fill('CancelMe');
            await hit(button('Cancel'));
            await p.getByRole('heading', {name:'OrbitTwo'}).waitFor();
            await p.goto(base + '/games/bloppy');
            await hit(p.getByText('Play Now', { exact: false }).first());
            await p.locator('.bp .home').waitFor();
            await wait(650);
            assert.equal(await p.locator('.bp .ov').count(), 0);
            await hit(p.locator('.bp .home button.green').first());
            await hit(button('Pause'));
            assert.equal(await p.getByText('Paused', { exact: true }).count(), 1);
            await hit(p.getByRole('button', { name: /Home/ }).first());
            await p.locator('.bp .home').waitFor();
            await p.goto(base + '/games/minesweeper');
            await hit(p.getByText('Play Now', { exact: false }).first());
            await hit(p.getByLabel('Cell 0,0', { exact: true }));
            await hit(p.getByRole('button', { name: /Flag/ }));
            await hit(p.locator('button[aria-label^="Cell"].bg-surface-hover').first());
            await p.locator('button[aria-label$="flagged"]').waitFor();
            await hit(button('New game'));
            await p.goto(base + '/games/sudoku');
            await hit(p.getByText('Play Now', { exact: false }).first());
            await hit(p.getByRole('button', { name: /^easy$/i }));
            await hit(button('Pause game'));
            const clock = p.locator('.tabular-nums').last();
            const frozen = await clock.textContent();
            await wait(1250);
            assert.equal(await clock.textContent(), frozen);
            await hit(button('Resume'));
            await wait(1300);
            assert.notEqual(await clock.textContent(), frozen);
            assert.deepEqual(errors, []);
            console.log('Navigation, keyboard, replay, flagging and pause passed');
            await p.close();
        }
    }
    finally {
        await browser.close();
    }
})();
