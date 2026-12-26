import { describe, it, expect } from 'vitest'
import { render } from 'svelte/server'
import GameSettings from '../components/GameSettings.svelte'
import { minigolfModule } from '../../../../src/games/minigolf.js'

describe("GameSettings' Minigolf courses", () => {
  const props = {
    gameId: 'minigolf',
    config: minigolfModule.defaultConfig,
    defaults: minigolfModule.defaultConfig,
    meta: minigolfModule.configMeta ?? {},
  }

  const course = {
    label: 'Course',
    options: [
      { value: '01J9', label: 'Canal Street' },
      { value: 'test', label: 'Test' },
      { value: 'mixed', label: 'Mixed course' },
    ],
  }
  const show = (id: string) =>
    render(GameSettings, { props: { ...props, config: { ...props.config, course: id }, meta: { ...props.meta, course } } }).body

  it('shows the game’s course by the name the server lists, with Change course', () => {
    const body = show('01J9')
    expect(body).toContain('Canal Street')
    expect(body).toContain('Change course')
    expect(show('mixed')).toContain('9 random holes · different every round')
  })

  it("doesn't count a course's holes from the code's copy of it (an editor may have changed it)", () => {
    const body = show('test')
    expect(body).toContain('Test')
    expect(body).not.toContain('4 holes')
  })
})
