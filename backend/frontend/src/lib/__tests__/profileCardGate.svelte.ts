// Props for ProfileCardGate whose `loading` can change after mount (a rune, so the gate sees it).
export function gateProps() {
  const props = $state({ loading: true })
  return props
}
