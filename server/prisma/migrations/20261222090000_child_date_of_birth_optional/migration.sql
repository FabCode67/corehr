-- Step 4 (Family Information) no longer collects children's dates of birth.
-- Existing dates are kept; new children are saved without one.
ALTER TABLE "employee_children" ALTER COLUMN "dateOfBirth" DROP NOT NULL;
