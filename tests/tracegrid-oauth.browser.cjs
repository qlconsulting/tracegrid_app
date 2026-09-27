const assert = require('node:assert/strict');
const { chromium } = require('/usr/local/lib/node_modules/playwright');
const origin = process.env.PREVIEW_URL || 'http://127.0.0.1:3000';
const email = 'quintin@tracegrid.ai';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${origin}/login?error=oauth_account_mismatch`);
    const accountError = page.getByRole('alert').filter({ hasText: 'The selected Google account' });
    assert.match(await accountError.innerText(), /Google Workspace alias/);
    assert.match(await accountError.innerText(), /enabled account/);
    assert(await page.getByRole('button', { name: 'Send verification code', exact: true }).isEnabled());
    console.log('PASS: rejected-account feedback explains enabled accounts and alias fallback.');
    await context.route('**/login*', route => route.request().method() === 'POST' ? route.abort('failed') : route.continue());
    await page.goto(`${origin}/login`);
    await page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Could not start sign-in' }).waitFor();
    assert(await page.getByRole('button', { name: 'Continue with Google', exact: true }).isEnabled());
    assert(await page.getByRole('button', { name: 'Send verification code', exact: true }).isEnabled());
    console.log('PASS: a failed standalone request releases the spinner and supports retry.');
    await context.close();

    const embedded = await browser.newContext();
    await embedded.route('**/__oauth-frame', route => route.fulfill({ contentType: 'text/html', body: '<iframe src="/login" style="width:100%;height:900px"></iframe>' }));
    await embedded.route('https://accounts.google.com/**', route => route.fulfill({ contentType: 'text/html', body: '<p>Controlled provider page; no account sign-in.</p>' }));
    await embedded.route('**/login*', async route => {
      const request = route.request();
      if (request.method() === 'POST') {
        let args; try { args = request.postDataJSON(); } catch {}
        if (Array.isArray(args) && typeof args[0] === 'string' && /^[a-f0-9]{16}$/.test(args[0])) return route.abort('failed');
      }
      return route.continue();
    });
    const parent = await embedded.newPage();
    await parent.goto(`${origin}/__oauth-frame`);
    const frame = parent.frameLocator('iframe');
    await frame.getByLabel('Authorized email').fill('casey@example.com');
    const popupPromise = parent.waitForEvent('popup');
    await frame.getByRole('button', { name: 'Continue with Google', exact: true }).click();
    const popup = await popupPromise;
    await popup.waitForURL(url => url.hostname === 'accounts.google.com');
    assert.equal(new URL(popup.url()).searchParams.get('login_hint'), 'casey@example.com');
    await frame.getByRole('alert').filter({ hasText: 'connection was interrupted' }).waitFor();
    assert(await frame.getByRole('button', { name: 'Continue with Google', exact: true }).isEnabled());
    assert.equal(await frame.getByRole('button', { name: /Waiting for sign-in/ }).count(), 0);
    console.log('PASS: embedded Google gets the account hint; a failed relay request stops waiting and restores controls.');
    await embedded.close();

    const real = await browser.newContext();
    const liveGoogle = await real.newPage();
    await liveGoogle.goto(`${origin}/login`);
    await liveGoogle.getByRole('button', { name: 'Continue with Google', exact: true }).click();
    await liveGoogle.waitForURL(url => url.hostname === 'accounts.google.com' && !url.pathname.startsWith('/o/oauth2/'), { timeout: 30000 });
    const destination = new URL(liveGoogle.url());
    assert.equal(destination.searchParams.get('login_hint'), email);
    assert.equal(destination.searchParams.get('redirect_uri'), 'https://app.teable.ai/api/app-auth/google/callback');
    assert.equal(destination.searchParams.get('prompt'), 'select_account');
    assert(!destination.pathname.includes('/oauth/error'));
    console.log('PASS: the real provider reaches Google sign-in with the intended account and unchanged native callback. No credentials or verification codes submitted.');
    await real.close();
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
