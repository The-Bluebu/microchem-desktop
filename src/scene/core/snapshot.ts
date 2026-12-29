export const MAX_MOLECULE_SNAPSHOT_BYTES = 200_000
const MAX_ATOMS = 1000
const MAX_BONDS = 4000

function integer(text = '') {
  return /^\d+$/.test(text) ? Number(text) : NaN
}

function coordinate(text = '') {
  return /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][-+]?\d+)?$/.test(text) && Number.isFinite(Number(text))
}

function validCounts(atoms: number, bonds: number) {
  return atoms > 0 && atoms <= MAX_ATOMS && bonds >= 0 && bonds <= MAX_BONDS
}

function validV2000(lines: string[], header: string) {
  const atoms = integer(header.slice(0, 3).trim())
  const bonds = integer(header.slice(3, 6).trim())
  if (!validCounts(atoms, bonds) || lines.length < 4 + atoms + bonds) return false
  for (const atom of lines.slice(4, 4 + atoms)) {
    if (![0, 10, 20].every((start) => coordinate(atom.slice(start, start + 10).trim())) ||
        atom.length < 34 || !atom.slice(31, 34).trim()) return false
  }
  for (const bond of lines.slice(4 + atoms, 4 + atoms + bonds)) {
    const first = integer(bond.slice(0, 3).trim())
    const second = integer(bond.slice(3, 6).trim())
    const order = integer(bond.slice(6, 9).trim())
    if (!(first > 0 && first <= atoms && second > 0 && second <= atoms && first !== second && order > 0)) return false
  }
  return true
}

function v3000Section(tokens: string[], section: string) {
  const begin = tokens.indexOf('BEGIN ' + section)
  const end = tokens.indexOf('END ' + section)
  return begin >= 0 && end > begin ? tokens.slice(begin + 1, end) : null
}

function validV3000(lines: string[]) {
  // Logical V3000 lines may be folded with a terminal hyphen and repeated M V30 prefixes.
  const statements: string[] = []
  let partial = ''
  for (const line of lines.slice(4)) {
    const statement = /^M\s+V30\s+(.+)$/.exec(line.trimEnd())?.[1]
    if (!statement) return false
    if (statement.endsWith('-')) partial += statement.slice(0, -1)
    else {
      statements.push((partial + statement).trim())
      partial = ''
    }
  }
  if (partial || statements[0] !== 'BEGIN CTAB' || statements.at(-1) !== 'END CTAB') return false
  const counts = /^COUNTS\s+(\d+)\s+(\d+)(?:\s|$)/.exec(statements[1] ?? '')
  const atoms = integer(counts?.[1])
  const bonds = integer(counts?.[2])
  if (!validCounts(atoms, bonds)) return false
  const atomLines = v3000Section(statements, 'ATOM')
  const bondLines = v3000Section(statements, 'BOND') ?? []
  if (atomLines?.length !== atoms || bondLines.length !== bonds) return false
  const atomIds = new Set<number>()
  for (const line of atomLines) {
    const [id, element, x, y, z] = line.split(/\s+/, 6)
    const index = integer(id)
    if (!(index > 0) || atomIds.has(index) || !element || ![x, y, z].every(coordinate)) return false
    atomIds.add(index)
  }
  return bondLines.every((line) => {
    const [, order, first, second] = line.split(/\s+/, 4)
    return integer(order) > 0 && first !== second && atomIds.has(integer(first)) && atomIds.has(integer(second))
  })
}

export function isMoleculeSnapshotSdf(value: string) {
  if (value.includes(String.fromCharCode(0)) || new TextEncoder().encode(value).length > MAX_MOLECULE_SNAPSHOT_BYTES) return false
  const lines = value.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  const header = lines[3]
  if (!header || lines.length > 6000) return false
  const delimiter = lines.findIndex((line) => line.trim() === '$$$$')
  if (delimiter !== -1 && lines.slice(delimiter + 1).some((line) => line.trim())) return false
  const structureEnd = lines.findIndex((line) => /^M\s+END\s*$/.test(line))
  if (structureEnd < 4 || delimiter !== -1 && structureEnd >= delimiter) return false
  const structure = lines.slice(0, structureEnd)
  if (/\bV2000\s*$/.test(header)) return validV2000(structure, header)
  if (/\bV3000\s*$/.test(header)) return validV3000(structure)
  return false
}
