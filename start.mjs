// 知见罗盘统一启动入口：复用已有凭证、健康检查、稳定地址、自动开浏览器。
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import net from 'node:net'

const projectId = createHash('sha256').update(import.meta.url).digest('hex').slice(0, 20)
const stateFile = join(tmpdir(), 'zhijian-compass-' + projectId + '.json')

function configSecret() {
  try {
    const text = readFileSync(join(homedir(), '.codex', 'config.toml'), 'utf8')
    const section = text.match(/\[mcp_servers\.zhihu\][\s\S]*?(?=\r?\n\[|$)/i)?.[0] || ''
    const match = section.match(/Authorization\s*=\s*["']Bearer\s+([^"'\s]+)["']/i)
    return match?.[1] || ''
  } catch { return '' }
}

const secret = process.env.ZHIHU_ACCESS_SECRET || configSecret()
if (secret) process.env.ZHIHU_ACCESS_SECRET = secret
process.env.ZHIJIAN_INSTANCE_ID = projectId
process.env.OPEN_SEARCH_PAGE = '0'

const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/SECRET|TOKEN|API_KEY/i.test(key)))

function openBrowser(address) {
  console.log('网页地址：' + address)
  if (process.env.ZHIJIAN_OPEN_BROWSER === '0') return
  try {
    const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', address], {
      windowsHide: true, env: cleanEnv,
    })
    child.on('error', () => console.log('自动打开浏览器失败，请手动复制上方地址。'))
  } catch { console.log('自动打开浏览器失败，请手动复制上方地址。') }
}

async function healthy(address) {
  try {
    const response = await fetch(address + 'api/health', { signal: AbortSignal.timeout(2500) })
    const data = await response.json()
    if (!response.ok || data.instanceId !== projectId) return false
    const page = await fetch(address, { signal: AbortSignal.timeout(2500) })
    return page.ok && (await page.text()).includes('id="home"')
  } catch { return false }
}

async function savedAddress() {
  try { return JSON.parse(readFileSync(stateFile, 'utf8')).address } catch { return '' }
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port
      probe.close(() => resolve(port))
    })
  })
}

const previous = await savedAddress()
if (previous && await healthy(previous)) {
  console.log('已找到运行中的知见罗盘，复用当前服务。')
  console.log('凭证状态：' + (Boolean(secret) ? '已载入' : '未载入（仅演示模式）'))
  openBrowser(previous)
  process.exit(0)
}

process.env.PORT = String(process.env.PORT || 61404)
const { server } = await import('./search-server.mjs')
server.once('listening', async () => {
  const address = 'http://127.0.0.1:' + server.address().port + '/'
  try {
    if (!await healthy(address)) throw new Error('启动后健康检查未通过')
    writeFileSync(stateFile, JSON.stringify({ address, pid: process.pid }))
    console.log('服务已通过 HTTP 与首页检查。')
    console.log('凭证状态：' + (Boolean(secret) ? '已载入 Codex 中现有知乎授权' : '未载入（仅演示模式）'))
    console.log('保持此窗口打开。关闭窗口即停止服务。')
    openBrowser(address)
  } catch (error) {
    console.error('启动验证失败：' + error.message)
    server.close()
    process.exitCode = 1
  }
})
server.on('error', error => {
  if (error.code !== 'EADDRINUSE') {
    console.error('服务错误：' + error.code)
    process.exitCode = 1
  }
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  server.close()
  try { if (existsSync(stateFile)) unlinkSync(stateFile) } catch {}
  process.exit(0)
})
