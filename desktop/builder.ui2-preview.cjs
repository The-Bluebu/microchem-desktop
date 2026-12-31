const path = require('node:path')

const root = path.resolve(__dirname, '..')
const stageRoot = path.resolve(process.env.MICROCHEM_UI2_P7_BUILD_ROOT || path.join(root, '.desktop-build', 'ui2-p7', 'manual-run'))
const version = process.env.MICROCHEM_UI2_P7_VERSION || '6.1.0-ui2.preview.1'

module.exports = {
  appId: 'org.microchem.workbench.v61.ui2preview',
  productName: 'Microchem 6.1 UI.2 Preview',
  asar: true,
  directories: { app: path.join(root, 'desktop'), output: path.join(stageRoot, 'release') },
  extraMetadata: {
    version,
    productName: 'Microchem 6.1 UI.2 Preview',
  },
  files: [
    'main.cjs', 'preload.cjs', 'backup.cjs', 'project-store.cjs', 'ui2-project-store.cjs', 'lesson-library.cjs', 'lesson-recovery.cjs',
    'ai-provider.cjs', 'teaching-request-budget.cjs', 'reaction-agent.cjs', 'research-provider.cjs', 'package.json',
    '!node_modules{,/**/*}',
  ],
  npmRebuild: false,
  extraResources: [
    { from: path.join(stageRoot, 'agent'), to: 'agent' },
    { from: path.join(stageRoot, 'frontend'), to: 'frontend' },
    { from: path.join(stageRoot, 'backend', 'chemistry-service'), to: 'backend' },
    { from: path.join(root, 'THIRD_PARTY_DATA_NOTICES.md'), to: 'notices/THIRD_PARTY_DATA_NOTICES.md' },
    { from: path.join(root, 'AUTHORITY_DATA_SOURCES.md'), to: 'notices/AUTHORITY_DATA_SOURCES.md' },
    { from: path.join(root, 'desktop', 'THIRD_PARTY_LICENSES.md'), to: 'notices/THIRD_PARTY_LICENSES.md' },
    { from: path.join(stageRoot, 'licenses'), to: 'notices/frontend-licenses' },
  ],
  win: {
    target: [
      { target: 'portable', arch: ['x64'] },
      ...(['6.1.0-ui2.preview.4','6.1.0-ui2.preview.5'].includes(version) ? [] : [{ target: 'nsis', arch: ['x64'] }]),
      { target: 'zip', arch: ['x64'] },
    ],
    signExecutable: false,
  },
  portable: {
    artifactName: 'Microchem-6.1-UI2-Preview-Portable-${version}-${arch}.${ext}',
  },
  nsis: {
    artifactName: 'Microchem-6.1-UI2-Preview-Setup-${version}-${arch}.${ext}',
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: false,
    createStartMenuShortcut: false,
    deleteAppDataOnUninstall: false,
    installerLanguages: ['zh_CN'],
    language: '2052',
  },
  artifactName: 'Microchem-6.1-UI2-Preview-${version}-${arch}.${ext}',
}
