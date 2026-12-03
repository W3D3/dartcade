// Writes tests/fixtures/board.json: segmentAt over a grid, for test_board.py.
// Run from detection-lab/: node tests/board_fixture.ts > tests/fixtures/board.json
import { segmentAt } from '../../backend/src/shared/board.ts'

const points: [number, number, string][] = []
for (let i = 0; i <= 60; i++)
  for (let j = 0; j <= 60; j++) {
    const x = -1.1 + (2.2 * i) / 60 + 0.0013
    const y = -1.1 + (2.2 * j) / 60 + 0.0007
    points.push([+x.toFixed(4), +y.toFixed(4), segmentAt(+x.toFixed(4), +y.toFixed(4)).name])
  }
console.log(JSON.stringify(points))
