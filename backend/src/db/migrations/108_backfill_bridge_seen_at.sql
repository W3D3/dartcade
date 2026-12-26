-- bridge_seen_at (099) was only written from the next hello or disconnect on, so a board that last connected
-- before 099 looked like it never had. The event log knows when its bridge last sent anything.
UPDATE boards b
SET bridge_seen_at = e.last
FROM (SELECT board_id, max(inserted_at) AS last FROM bridge_events GROUP BY board_id) e
WHERE e.board_id = b.id AND b.bridge_seen_at IS NULL;
