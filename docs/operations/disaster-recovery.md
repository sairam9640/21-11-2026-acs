# Getting the database back

`mongodb-backup` copies the whole database into `./backups` once a day and keeps 14 days
(`BACKUP_KEEP_DAYS`). Super admin → System health shows when the last copy was made.

Two things a backup does **not** contain, so keep them somewhere outside the server:

1. The `.env` file. Without `DATA_ENCRYPTION_KEY` (or `JWT_SECRET`, if that key is not set) the router,
   OLT, PPPoE and Wi-Fi passwords in a backup cannot be read.
2. A copy of `./backups` itself. If the server's disk fails, copies on that disk go with it.

## Keep the copies in a second place

- **Cloud or another server:** Super admin → System health → "Copy to a cloud or another server". Works with any
  S3 store (Backblaze B2, Wasabi, AWS S3, Cloudflare R2, MinIO). The newest daily copy is sent within half an hour.
- **Another disk or a mounted folder:** set `BACKUP_SECOND_PATH` in `.env`, create an empty file `.acs-backup` in
  that folder (it proves that the disk is really connected), then `docker compose up -d mongodb-backup`.

To use a copy from the cloud, download it from the store's website into `./backups` and follow "Put a copy back".

## Make a copy now

    docker compose run --rm --no-deps mongodb-backup once

## Look inside a copy without touching the live data

    docker compose exec -T mongodb mongorestore --archive --gzip \
      --nsFrom='ai_isp_os_db.*' --nsTo='restore_check.*' < backups/acs-YYYYMMDD-HHMMSS.archive.gz

## Put a copy back

This replaces the live data with the copy. Everything saved after the copy was made is lost.

    docker compose stop backend mongodb-backup
    docker compose run --rm --no-deps mongodb-backup once        # keep the present state too
    docker compose exec -T mongodb mongorestore --archive --gzip --drop < backups/acs-YYYYMMDD-HHMMSS.archive.gz
    docker compose up -d backend mongodb-backup

## Go back to a version without password encryption

    docker compose stop backend
    docker compose run --rm backend node dist/tools/secrets.js decrypt

Then start the older version. Skipping this step would make it send encrypted text to routers as passwords.
