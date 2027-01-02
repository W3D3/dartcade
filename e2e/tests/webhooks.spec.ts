import { expect } from '@playwright/test'
import { test } from '../fixtures/auth.js'
import { E2E_ORIGIN } from '../fixtures/origin.js'

// A webhook made in Settings › Webhooks and its Send test, end to end through the server's real
// sender. The e2e backend sets WEBHOOKS_ALLOW_PRIVATE=1 so the webhook may call the backend's own
// /health on the stack's network, the stub that needs no extra service.
test('creates a webhook, sends a test through the server and logs it', async ({ adminPage: page }) => {
  const headers = { Origin: E2E_ORIGIN }
  // A clean list for this worker's admin, whatever an earlier run left
  const old = await page.request.get(`${E2E_ORIGIN}/api/webhooks`, { headers })
  for (const w of ((await old.json()) as { webhooks: { id: string }[] }).webhooks)
    await page.request.delete(`${E2E_ORIGIN}/api/webhooks/${w.id}`, { headers })

  await page.goto('/#/settings/webhooks')
  await page.getByRole('button', { name: 'New webhook' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name', { exact: true }).fill('Health check')
  await dialog.getByRole('tab', { name: 'Request' }).click()
  await dialog.getByRole('button', { name: 'Method' }).click()
  await page.getByRole('option', { name: 'GET', exact: true }).click()
  await dialog.getByRole('button', { name: 'Body type' }).click()
  await page.getByRole('option', { name: 'No body' }).click()
  await dialog.getByLabel('Address').fill('http://backend:3000/health')

  await dialog.getByRole('button', { name: 'Send test' }).click()
  await expect(dialog.getByTestId('webhook-test-result')).toContainText('Sent · 200')

  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Health check')).toBeVisible()
  await expect(page.getByTestId('webhook-state')).toContainText('Not sent yet')

  // The test is in the log once the webhook is saved and tested again from its editor
  await page.getByText('Health check').click()
  await dialog.getByRole('tab', { name: 'Request' }).click()
  await dialog.getByRole('button', { name: 'Send test' }).click()
  await expect(dialog.getByTestId('webhook-test-result')).toContainText('Sent · 200')
  await dialog.getByRole('tab', { name: 'Log' }).click()
  await expect(dialog.getByTestId('webhook-log')).toContainText('200')
  await expect(dialog.getByTestId('webhook-log')).toContainText('test')
})
