const storageKey = 'microchem:ui2:public-chemistry-source:v1'

export function readExternalChemistryConsent(storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): boolean {
  if (!storage) return false
  try { return storage.getItem(storageKey) === 'enabled' } catch { return false }
}

export function writeExternalChemistryConsent(enabled: boolean, storage: Pick<Storage, 'setItem' | 'removeItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): boolean {
  if (!storage) return false
  try {
    if (enabled) storage.setItem(storageKey, 'enabled')
    else storage.removeItem(storageKey)
    return true
  } catch { return false }
}

export const externalChemistryConsentNotice = '启用后，Microchem 只会把你明确要求查找的公开化学名称、CID 或 InChIKey 发送给固定 PubChem 接口，不会发送工程文件、结构坐标、对话或密钥。'
