import { describe, expect, it } from 'vitest'
import { createDb, poolOf } from './index.js'

describe('createDb', () => {
  it('survives an idle connection dropping (a Postgres restart) instead of exiting Node', () => {
    const pool = poolOf(createDb('postgres://nobody@127.0.0.1:1/none'))
    expect(() => pool?.emit('error', new Error('terminating connection due to administrator command'))).not.toThrow()
  })
})
