// Email-OTP sign-in once per role, read the code from the mailbox API, save storageState.
import { test as setup, expect, request } from '@playwright/test';

setup('sign in as patient', async ({ page, baseURL }) => {
  await page.goto('/?latency=off#/login');
  await page.getByLabel('Email address').fill('patient@parimipractice.test');
  await page.getByLabel('Password', { exact: true }).fill('Patient@123');
  await page.getByTestId('login-submit').click();
  // Read the OTP from the mailbox API instead of the UI panel (API + UI hybrid)
  const api = await request.newContext({ baseURL });
  let code = '';
  await expect.poll(async () => {
    const r = await (await api.get('/api/dev/mailbox?email=patient@parimipractice.test')).json();
    code = r.messages[0]?.code ?? '';
    return code.length;
  }, { timeout: 15_000 }).toBe(6);
  const boxes = page.getByRole('group', { name: '6-digit code' }).getByRole('textbox');
  for (let i = 0; i < 6; i++) await boxes.nth(i).fill(code[i]);
  await expect(page.getByRole('heading', { name: /Good to see you/ })).toBeVisible();
  await page.context().storageState({ path: '.auth/patient.json' });
});
