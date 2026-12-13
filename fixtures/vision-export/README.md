# Vision export fixture

A synthetic round trip of camera boards' training data (`docs/vision-dataset.md`), checked from both
ends:

1. `parts.json`: three darts as the bridge sends them (`vision.sample`), written by
   `bridge/cmd/bridge/samples_export_test.go` from the bridge's own `sampleOf`.
2. `dataset/`: those parts paired with their game darts and exported, written by
   `backend/src/detection/visionDataset.test.ts`.
3. The bridge test opens `dataset/vision-b1` with dartcade-vision's reader (`station.OpenDataset`).

When the format changes, rewrite them in that order:

```sh
(cd bridge && UPDATE_VISION_FIXTURE=1 go test ./cmd/bridge -run TestTheSamplePartsFixture)
(cd backend && UPDATE_VISION_FIXTURE=1 npx vitest run src/detection/visionDataset.test.ts)
(cd bridge && go test ./cmd/bridge -run TestTheExport)
```
