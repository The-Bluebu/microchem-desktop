export function bufferCheck4(
  rows: readonly {
    bufferPH: number;
    ammoniaMmol: number;
    ammoniumMmol: number;
    massResidualMmol: number;
    chargeResidualMmol: number;
  }[],
  total: number
): boolean {
  if (!Number.isFinite(total) || rows.length < 3) return false;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;

    if (
      !Number.isFinite(row.bufferPH) ||
      !Number.isFinite(row.ammoniaMmol) ||
      !Number.isFinite(row.ammoniumMmol) ||
      !Number.isFinite(row.massResidualMmol) ||
      !Number.isFinite(row.chargeResidualMmol)
    ) {
      return false;
    }

    if (row.bufferPH < 0 || row.bufferPH > 14) {
      return false;
    }

    if (row.ammoniaMmol < 0 || row.ammoniumMmol < 0) {
      return false;
    }

    const sum = row.ammoniaMmol + row.ammoniumMmol;
    if (Math.abs(sum - total) > 1e-8) {
      return false;
    }

    if (total <= 0) {
      return false;
    }

    if (Math.abs(row.massResidualMmol) > 1e-8) {
      return false;
    }

    if (Math.abs(row.chargeResidualMmol) > 1e-8) {
      return false;
    }
  }

  for (let i = 1; i < rows.length; i++) {
    if (rows[i]!.bufferPH >= rows[i - 1]!.bufferPH) {
      return false;
    }
  }

  return true;
}
