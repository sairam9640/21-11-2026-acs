#!/bin/sh
# Copies the whole database once a day and keeps the last BACKUP_KEEP_DAYS days.
#   backup.sh        stays running, one copy a day
#   backup.sh once   one copy now
# BACKUP_SECOND_DIR: a folder on another disk or server (NAS, mounted cloud folder) that gets the same copies
set -eu
KEEP="${BACKUP_KEEP_DAYS:-14}"
umask 077

second() {
  [ -n "${BACKUP_SECOND_DIR:-}" ] || return 0
  # An unmounted disk leaves an ordinary folder behind; the marker file proves it is the real place
  if [ ! -e "$BACKUP_SECOND_DIR/.acs-backup" ]; then
    echo "Second backup NOT made: $BACKUP_SECOND_DIR/.acs-backup is missing (disk not connected?)" >&2
    return 0
  fi
  name="$(basename "$1")"
  if cp "$1" "$BACKUP_SECOND_DIR/$name.part" && cmp -s "$1" "$BACKUP_SECOND_DIR/$name.part"; then
    mv "$BACKUP_SECOND_DIR/$name.part" "$BACKUP_SECOND_DIR/$name"
    echo "Second copy saved: $BACKUP_SECOND_DIR/$name"
    find "$BACKUP_SECOND_DIR" -name 'acs-*.archive.gz' -mtime "+$KEEP" -delete
  else
    rm -f "$BACKUP_SECOND_DIR/$name.part"
    echo "Second backup FAILED at $(date -u)" >&2
  fi
}

copy() {
  file="/backups/acs-$(date -u +%Y%m%d-%H%M%S).archive.gz"
  if mongodump --uri="$MONGODB_URI" --archive="$file.part" --gzip --quiet && gzip -t "$file.part"; then
    mv "$file.part" "$file"
    echo "Backup saved: $file ($(du -h "$file" | cut -f1))"
    second "$file"
    # Old copies go only after a new one is safely there
    find /backups -name 'acs-*.archive.gz' -mtime "+$KEEP" -delete
  else
    rm -f "$file.part"
    echo "Backup FAILED at $(date -u)" >&2
    return 1
  fi
}

if [ "${1:-}" = "once" ]; then
  copy
  exit
fi

while true; do
  if [ -z "$(find /backups -name 'acs-*.archive.gz' -mmin -1410 | head -n 1)" ]; then
    copy || true
  fi
  sleep 900
done
