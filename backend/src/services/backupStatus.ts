import fs from 'fs/promises';
import path from 'path';

export interface BackupStatus {
  state: 'ok' | 'late' | 'none' | 'unknown';
  lastAt?: Date;
  sizeBytes?: number;
  copies: number;
}

/** What is really in the backup folder. `unknown`: this server cannot see the folder. */
export const readBackupStatus = async (folder = process.env.BACKUP_DIR || '/backups'): Promise<BackupStatus> => {
  let names: string[];
  try {
    names = (await fs.readdir(folder)).filter((name) => /^acs-.*\.archive\.gz$/.test(name));
  } catch {
    return { state: 'unknown', copies: 0 };
  }
  if (!names.length) return { state: 'none', copies: 0 };
  const files = await Promise.all(names.map((name) => fs.stat(path.join(folder, name))));
  const newest = files.reduce((a, b) => (b.mtimeMs > a.mtimeMs ? b : a));
  const late = Date.now() - newest.mtimeMs > 26 * 3600_000;
  return { state: late ? 'late' : 'ok', lastAt: newest.mtime, sizeBytes: newest.size, copies: files.length };
};
