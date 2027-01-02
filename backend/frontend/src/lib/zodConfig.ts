import { z } from 'zod'

// zod compiles its object parsers with `new Function` when it may; the page's Content Security
// Policy allows no eval, so it parses without that, and doesn't try.
z.config({ jitless: true })
