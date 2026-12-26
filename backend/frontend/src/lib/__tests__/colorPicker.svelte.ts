// Props for ColorPicker whose bound `value` the test reads back (a rune, so the binding writes into it).
export function pickerProps(value: string, contrastWith?: string) {
  const props = $state({
    value,
    label: 'Custom colour',
    swatches: [
      { hex: '#9b7bff', name: 'Violet' },
      { hex: '#3fb6e8', name: 'Blue' },
    ],
    contrastWith,
  })
  return props
}
