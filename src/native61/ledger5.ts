export function ledger5(rows: readonly { residuals: Record<string, number> }[]): boolean {
  if (rows.length < 3) return false;

  const expectedKeys = Object.keys(rows[0]!.residuals).sort();
  if (expectedKeys.length === 0) return false;

  for (const row of rows) {
    const keys = Object.keys(row.residuals);
    if (keys.length !== expectedKeys.length) return false;

    keys.sort();
    for (let i = 0; i < keys.length; i++) {
      if (keys[i] !== expectedKeys[i]) return false;
    }

    for (const key of expectedKeys) {
      const value = row.residuals[key]!;
      if (!Number.isFinite(value) || Math.abs(value) > 1e-9) return false;
    }
  }

  return true;
}
