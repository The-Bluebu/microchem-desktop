import { readFile, readdir, mkdir, copyFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
const root = process.cwd()
const output = process.env.MICROCHEM_DESKTOP_OUTPUT_ROOT
  ? path.join(path.resolve(process.env.MICROCHEM_DESKTOP_OUTPUT_ROOT),'licenses')
  : path.join(root,'.desktop-build','licenses')
await mkdir(output,{recursive:true})
const lock = JSON.parse(await readFile('package-lock.json','utf8'))
const records=[]
for(const [relative,details] of Object.entries(lock.packages)) {
  if(!relative || details.dev || !relative.includes('node_modules/')) continue
  const directory=path.join(root,relative)
  let pkg,files
  try { pkg=JSON.parse(await readFile(path.join(directory,'package.json'),'utf8'));files=await readdir(directory,{withFileTypes:true}) } catch { continue }
  const folder=`${pkg.name.replace(/[^a-zA-Z0-9._-]/g,'_')}-${pkg.version}`
  const licenses=files.filter(file=>file.isFile() && /^(licen[cs]e|copying|notice|copyright)(\.|$)/i.test(file.name))
  if(licenses.length) {
    await mkdir(path.join(output,folder),{recursive:true})
    for(const file of licenses) await copyFile(path.join(directory,file.name),path.join(output,folder,file.name))
  }
  records.push({name:pkg.name,version:pkg.version,license:pkg.license ?? details.license ?? 'See upstream',includedLicenseFiles:licenses.map(f=>f.name),repository:pkg.repository ?? null})
}
await writeFile(path.join(output,'frontend-dependency-notices.json'),JSON.stringify(records,null,2))
await writeFile(path.join(output,'README.md'),'# 随包前端依赖许可\n\n从锁文件生产依赖收集包内 LICENSE/COPYING/NOTICE 文本；清单保留名称、版本和许可声明。部分上游 npm 包未提供独立许可文件，请依清单查阅其源仓库条款。此集合不是法律合规审查。Electron/Chromium 许可位于应用根目录，Python/RDKit 许可位于后端和 notices。\n')
console.log(`Collected notices for ${records.length} frontend production packages`)
