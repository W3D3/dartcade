import { hrefs } from '$lib/routes'
import { isBigScreenRoute } from '$lib/publicRoutes'
import createClient from 'openapi-fetch'
import type { paths } from './schema'

type ApiOptions = {
  baseUrl?: string
  fetch?: (request: Request) => Promise<Response>
  /** Called on any 401; defaults to the login page, except on the big screen, whose kiosk has no session to sign in to. */
  onUnauthorized?: () => void
}

/** Typed client for schema/api-v1.yaml. Paths, params, bodies and responses are checked at compile time. */
export function createApi({ baseUrl = '', fetch, onUnauthorized }: ApiOptions = {}) {
  const client = createClient<paths>({ baseUrl, ...(fetch && { fetch }) })
  const goToLogin =
    onUnauthorized ??
    (() => {
      if (!isBigScreenRoute(window.location.hash)) window.location.hash = hrefs.login()
    })
  client.use({
    onResponse({ response }) {
      if (response.status === 401) goToLogin()
    },
  })
  return client
}

export const api = createApi()

/** For callers that handle a 401 themselves ("signed out" is an answer there, not a reason to open the sign-in page). */
export const quietApi = createApi({ onUnauthorized: () => undefined })

/** A read that failed, with the server's request id when it answered (to find its log line). */
export type LoadFailure = { requestId: string | null }
export const loadFailure = (response: Response | undefined): LoadFailure => ({ requestId: response?.headers.get('x-request-id') ?? null })
