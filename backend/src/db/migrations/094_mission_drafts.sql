-- Mission drafts (Create page, P3): a draft is listed only for its author (an official one for
-- admins) and can't be played for times by anyone until it is saved as a mission.
ALTER TABLE missions ADD COLUMN status text NOT NULL DEFAULT 'saved' CHECK (status IN ('draft', 'saved'));
