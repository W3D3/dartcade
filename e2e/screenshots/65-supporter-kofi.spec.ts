import { test, expect } from '@playwright/test'
import { VIEW, open, shot } from './helpers.js'

// Ko-fi reports a donation whose email is nobody's: admins see it masked, the donor claims it from Settings.
test('supporter donations', async ({ browser }) => {
  const admin = await open(browser, 'admin', VIEW.wide)
  for (const [i, email, type] of [
    [1, 'zoe.darts@gmail.com', 'Donation'],
    [2, 'phil.old@outlook.com', 'Subscription'],
    [3, null, 'Shop Order'],
  ] as const) {
    const data = JSON.stringify({
      verification_token: 'shots-kofi-token',
      message_id: `shot-m-${i}`,
      kofi_transaction_id: `shot-t-${i}`,
      type,
      email,
      amount: '5.00',
      currency: 'EUR',
    })
    const res = await admin.page.request.post('/api/webhooks/kofi', { form: { data } })
    expect(res.status(), `webhook ${i}`).toBe(204)
  }
  await admin.page.goto('/#/admin/donations')
  await expect(admin.page.getByText('z***@g***.com')).toBeVisible()
  await shot(admin.page, 'supporter/admin-donations-desktop.png')
  await admin.page.getByRole('button', { name: 'Give to…' }).first().click()
  await admin.page.getByRole('dialog').getByPlaceholder('Search by name or email').fill('phil')
  await expect(admin.page.getByRole('dialog').getByText('phil@dartcade.local')).toBeVisible()
  await shot(admin.page, 'supporter/admin-give-to-desktop.png')
  await admin.ctx.close()

  for (const [name, view] of [
    ['desktop', VIEW.wide],
    ['phone', VIEW.phone],
  ] as const) {
    const { ctx, page } = await open(browser, 'phil', view)
    await page.goto('/#/settings/profile')
    const card = page.getByRole('region', { name: 'Donated to Dartcade?' })
    await card.getByLabel('Email you donated with').fill('phil.old@outlook.com')
    await card.scrollIntoViewIfNeeded()
    await shot(page, `supporter/claim-${name}.png`)
    await card.getByRole('button', { name: 'Send link' }).click()
    await expect(card.getByRole('status')).toBeVisible()
    await shot(page, `supporter/claim-sent-${name}.png`)
    await ctx.close()
  }
})
