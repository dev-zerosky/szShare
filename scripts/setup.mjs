import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createReadStream, existsSync, writeFileSync} from 'node:fs'
import {resolve} from 'node:path'

export async function buildSetup(version, icon) {
  const compiler = ['Framework64', 'Framework']
    .map(dir => resolve(process.env.SystemRoot, 'Microsoft.NET', dir, 'v4.0.30319', 'csc.exe'))
    .find(existsSync)
  if (!compiler) throw Error('Windows .NET Framework C# compiler missing')
  const output = resolve('Releases', version, 'szShare-Setup.exe')
  const metadata = resolve('.build', 'SetupInfo.cs')
  const resources = []
  const hashes = {}
  for (const arch of ['x64', 'arm64']) {
    const file = resolve('Releases', version, 'win-' + arch, 'szShare-win-' + arch + '-Setup.exe')
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    hashes[arch] = hash.digest('base64')
    resources.push('/resource:' + file + ',' + arch)
  }
  const numeric = /^\d+\.\d+\.\d+/.exec(version)[0]
  writeFileSync(metadata, `[assembly: System.Reflection.AssemblyVersion("${numeric}.0")]
internal static class Payload {
    internal const string X64 = "${hashes.x64}";
    internal const string Arm64 = "${hashes.arm64}";
}`)
  execFileSync(compiler, [
    '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/codepage:65001',
    '/win32icon:' + icon, '/out:' + output, ...resources, metadata, resolve('scripts/Setup.cs')
  ], {stdio: 'inherit', windowsHide: true})
  console.log('Created', output)
}
