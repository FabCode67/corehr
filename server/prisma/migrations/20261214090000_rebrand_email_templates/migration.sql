-- Rename the product in already-stored email templates (NCBA Rwanda PeopleSuite -> NEXA by NCBA).
UPDATE "email_templates"
SET
  "subject"  = REPLACE(REPLACE("subject",  'NCBA Rwanda PeopleSuite', 'NEXA by NCBA'), 'PeopleSuite', 'NEXA'),
  "bodyHtml" = REPLACE(REPLACE("bodyHtml", 'NCBA Rwanda PeopleSuite', 'NEXA by NCBA'), 'PeopleSuite', 'NEXA')
WHERE "subject" LIKE '%PeopleSuite%' OR "bodyHtml" LIKE '%PeopleSuite%';
