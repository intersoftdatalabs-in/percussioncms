-- FastForward-style fixture rows for the hermetic H2/Spring integration harness (#9507 pilot).
--
-- Seeds deterministic baseline data so restored archived classes exercise reads
-- against pre-existing rows (counts, updates, deletes) without a live CMS database.
-- Extend with the FastForward sample content/site/workflow rows as #9451 restores
-- the remaining archived Batch-3 classes.

-- Seeded shared property (baseline row for PSSharedPropertyTest#testCRUD).
INSERT INTO PSX_SHARED_PROPERTIES (ID, VERSION, NAME, VALUE)
VALUES (1, 1, 'fastforward.pilot.seed', 'fastforward-seed');

-- Seeded content status history for content 471 (#9451, archived PSSystemServiceLocalTest).
INSERT INTO CONTENTSTATUSHISTORY (
  CONTENTSTATUSHISTORYID, CONTENTID, REVISIONID, SESSIONID, ACTOR, VALID, STATEID,
  TRANSITIONID, ROLENAME, STATENAME, TRANSITIONLABEL, CHECKOUTUSERNAME, LASTMODIFIERNAME,
  LASTMODIFIEDDATE, EVENTTIME, WORKFLOWAPPID, TITLE, TRANSITIONCOMMENT)
VALUES (
  1, 471, 1, 'seed-session', 'admin1', 'Y', 2, 0, 'Admin', 'Draft', 'Create',
  'admin1', 'admin1', TIMESTAMP '2026-01-02 03:04:05', TIMESTAMP '2026-01-02 03:04:05',
  1, 'FastForward seeded content', 'fastforward seed');

INSERT INTO CONTENTSTATUSHISTORY (
  CONTENTSTATUSHISTORYID, CONTENTID, REVISIONID, SESSIONID, ACTOR, VALID, STATEID,
  TRANSITIONID, ROLENAME, STATENAME, TRANSITIONLABEL, CHECKOUTUSERNAME, LASTMODIFIERNAME,
  LASTMODIFIEDDATE, EVENTTIME, WORKFLOWAPPID, TITLE, TRANSITIONCOMMENT)
VALUES (
  2, 471, 1, 'seed-session', 'admin1', 'Y', 3, 1, 'Admin', 'Review', 'Submit',
  'admin1', 'admin1', TIMESTAMP '2026-01-02 04:05:06', TIMESTAMP '2026-01-02 04:05:06',
  1, 'FastForward seeded content', 'fastforward seed review');

-- Seeded UI component cmp_banner with a wfrole property (#9451, archived
-- PSSystemServiceLocalTest).
INSERT INTO RXSYSCOMPONENT (COMPONENTID, NAME, DISPLAYNAME, DESCRIPTION, URL, TYPE, STATE)
VALUES (1, 'cmp_banner', 'Banner', 'FastForward banner component', '/cmp_banner', 1, 1);

INSERT INTO RXSYSCOMPONENTPROPERTY (PROPERTYID, COMPONENTID, PROPNAME, PROPVALUE, PROPDESC)
VALUES (1, 1, 'wfrole', 'Admin', 'Workflow role visibility property');
