-- FastForward-style fixture rows for the hermetic H2/Spring integration harness (#9507 pilot).
--
-- Seeds deterministic baseline data so restored archived classes exercise reads
-- against pre-existing rows (counts, updates, deletes) without a live CMS database.
-- Extend with the FastForward sample content/site/workflow rows as #9451 restores
-- the remaining archived Batch-3 classes.

-- Seeded shared property (baseline row for PSSharedPropertyTest#testCRUD).
INSERT INTO PSX_SHARED_PROPERTIES (ID, VERSION, NAME, VALUE)
VALUES (1, 1, 'fastforward.pilot.seed', 'fastforward-seed');
