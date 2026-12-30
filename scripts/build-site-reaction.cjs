// Run after npm ci. This static exhibit needs neither the desktop shell nor an API.
const {buildSync}=require('esbuild')
const fs=require('node:fs')
const path=require('node:path')
const notice=fs.readFileSync(path.join(path.dirname(require.resolve('zod/package.json')),'LICENSE'),'utf8')
const {metafile,outputFiles}=buildSync({
 entryPoints:['scripts/site-reaction.ts'],bundle:true,minify:true,supported:{"template-literal":false},charset:'utf8',
 nodePaths:[path.dirname(path.dirname(require.resolve('zod/package.json')))],
 globalName:'MicrochemReaction',metafile:true,write:false,
 banner:{js:'/*! Microchem — see license.txt. Includes Zod:\n'+notice+'\n*/'}
})
for(const file of Object.keys(metafile.inputs)){
 if(!file.startsWith('src/')&&!file.startsWith('scripts/')&&!file.includes('node_modules/zod/'))
  throw Error('Review dependency before publishing: '+file)
}
fs.writeFileSync('docs/reaction.js',outputFiles[0].contents)
