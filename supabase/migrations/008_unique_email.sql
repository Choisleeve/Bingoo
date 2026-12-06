CREATE UNIQUE INDEX users_email_normalized ON coborder.users (lower(btrim(email))) WHERE email IS NOT NULL;
UPDATE coborder.users SET email=lower(btrim(email)) WHERE email<>lower(btrim(email));
