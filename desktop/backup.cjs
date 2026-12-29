const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
function validateBackup(value) {
  if (!value || value.format !== 'microchem-desktop-backup' || value.version !== 1 ||
      !value.entries || typeof value.entries !== 'object' || Array.isArray(value.entries)) throw new Error('不是有效的微观化学桌面版备份。');
  const entries = Object.entries(value.entries);
  if (entries.length > 10000 || Buffer.byteLength(JSON.stringify(value)) > MAX_BACKUP_BYTES ||
      entries.some(([key, item]) => !key.startsWith('microchem:') || typeof item !== 'string')) throw new Error('备份包含非法键值或超过 20 MB 限制。');
  return entries;
}
module.exports = { validateBackup, MAX_BACKUP_BYTES };
