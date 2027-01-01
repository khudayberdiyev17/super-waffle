-- Ids of the home page widgets an account chose, in order. NULL: the default set of the role.
ALTER TABLE "User" ADD COLUMN "homeWidgets" JSONB;
