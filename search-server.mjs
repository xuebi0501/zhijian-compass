import http from 'node:http'
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { checkUnderstanding, search, quota, startResearch, getJob, cancelJob } from './research.mjs'

// 云端沙箱没有本机知乎凭证。此时用本地真实研究产生的结果快照做演示，并明确标注，不冒充实时搜索。
let demoData = null
try { demoData = JSON.parse(readFileSync(new URL('./demo-data.json', import.meta.url), 'utf8')) } catch {}
const demoMode = () => !process.env.ZHIHU_ACCESS_SECRET && Boolean(demoData)
function demoJob(query) {
  const q = String(query || '')
  if (/MCP/i.test(q)) return demoData.jobs[1]
  if (/RAG|Agent/i.test(q)) return demoData.jobs[0]
  return null
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]))
function printableHtml(input) {
  const report = input.report || {}
  const sources = Array.isArray(input.sources) ? input.sources : []
  const link = (title, text) => '<a href="' + esc(title) + '" rel="noopener noreferrer">' + esc(text || title) + '</a>'
  const parts = [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>知见罗盘研究报告</title>',
    '<style>body{font-family:"Microsoft YaHei",sans-serif;color:#1b2b26;line-height:1.7;max-width:820px;margin:32px auto;padding:0 24px}',
    'h1{font-size:26px;border-bottom:2px solid #264e3d;padding-bottom:10px}h2{font-size:19px;margin-top:28px;color:#264e3d;break-after:avoid}',
    'h3{font-size:16px;margin-top:18px;break-after:avoid}a{color:#1d4f3b;word-break:break-all}li{margin:5px 0}',
    '.tag{color:#6b7c74;font-size:13px}.plain{background:#f1f7f3;border-left:3px solid #3c8a64;padding:8px 12px;margin:10px 0}',
    'hr{border:0;border-top:1px solid #d8e2da;margin:28px 0}@media print{body{margin:0}}</style></head><body>',
    '<h1>' + esc(input.query) + '</h1><p class="tag">知见罗盘 · 基于来源摘要的 AI 整理 · ' + new Date().toLocaleDateString('zh-CN') + '</p>',
    '<p class="tag">重要结论请打开原文核对；引用只代表报告关联，不代表已核实事实。</p>',
    '<h2>核心结论</h2><p>' + esc(report.conclusion) + '</p>',
    '<h2>简明解读</h2><p>' + esc(report.simpleConclusion || report.conclusion) + '</p>',
  ]
  parts.push('<h2>多观点对照</h2>')
  for (const claim of report.claims || []) {
    parts.push('<h3>' + esc(claim.title) + '</h3><p>' + esc(claim.detail) + '</p>')
    if (claim.simple) parts.push('<p class="plain">大白话：' + esc(claim.simple) + '</p>')
    parts.push('<p class="tag">类型：' + esc(claim.type) + ' · 关系：' + esc(claim.relation) + ' · 适用条件：' + esc(claim.condition) + '</p>')
    const quotes = Array.isArray(claim.quotes) ? claim.quotes : []
    if (quotes.length) {
      parts.push('<ul class="tag">')
      for (const quote of quotes) {
        const source = sources.find(item => item.id === quote.sourceId)
        parts.push('<li>' + esc(quote.text) + (source ? ' — ' + link(source.url, source.id + ' 原文') : '') + '</li>')
      }
      parts.push('</ul>')
    }
  }
  parts.push('<h2>真实来源链接</h2><ul>')
  for (const source of sources) parts.push('<li>' + esc(source.id) + ' ' + link(source.url, source.title) + ' — ' + esc(source.author || '作者未提供') + '</li>')
  parts.push('</ul><h2>信息不足</h2><ul>')
  for (const gap of report.gaps || []) parts.push('<li>' + esc(gap) + '</li>')
  parts.push('</ul><h2>下一步探索</h2><ul>')
  for (const next of report.next || []) parts.push('<li>' + esc(next) + '</li>')
  parts.push('</ul></body></html>')
  return parts.join('\n')
}
async function renderPdf(html) {
  const id = randomUUID()
  const htmlPath = join(tmpdir(), 'zhijian-' + id + '.html')
  const pdfPath = join(tmpdir(), 'zhijian-' + id + '.pdf')
  const profile = join(tmpdir(), 'zhijian-pdf-' + id)
  const browsers = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ]
  const bin = browsers.find(existsSync)
  if (!bin) throw new Error('本机未找到可用于导出 PDF 的浏览器')
  writeFileSync(htmlPath, html, 'utf8')
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(bin, [
        '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-pdf-header-footer',
        '--user-data-dir=' + profile, '--print-to-pdf=' + pdfPath,
        'file:///' + htmlPath.replace(/\\/g, '/'),
      ], { stdio: 'ignore', windowsHide: true })
      const timer = setTimeout(() => { child.kill(); reject(new Error('PDF 生成超时')) }, 45000)
      child.on('error', error => { clearTimeout(timer); reject(error) })
      child.on('close', code => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error('浏览器退出码 ' + code)) })
    })
    return readFileSync(pdfPath)
  } finally {
    for (const path of [htmlPath, pdfPath]) { try { unlinkSync(path) } catch {} }
  }
}

const assets = new Map(['search.html','app.css','app.js'].map(name => [name, new URL('./' + name, import.meta.url)]))
const json = (res, code, body) => { res.writeHead(code, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(JSON.stringify(body)) }
export const server = http.createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'")
  const url = new URL(req.url,'http://localhost')
  if (req.method === 'GET' && (url.pathname === '/' || ['/app.css','/app.js'].includes(url.pathname))) {
    const name = url.pathname === '/' ? 'search.html' : url.pathname.slice(1)
    res.setHeader('Content-Type',name.endsWith('.css')?'text/css':name.endsWith('.js')?'text/javascript':'text/html; charset=utf-8')
    res.setHeader('Cache-Control','no-store')
    return res.end(readFileSync(assets.get(name)))
  }
  if (req.method === 'GET' && url.pathname === '/api/health') return json(res,200,{instanceId:process.env.ZHIJIAN_INSTANCE_ID,credentialConfigured:Boolean(process.env.ZHIHU_ACCESS_SECRET),demoMode:demoMode(),model:'zhida-fast-1p5',modelVerified:true,engine:'bounded-research',maxSearchCalls:3})
  // 云端演示模式走公共反向代理，Host 与 Origin 不一致；跳过同源校验。本机带凭证时仍保留。
  if (req.headers.origin && !demoMode()) {
    const forwardedHost = req.headers['x-forwarded-host']
    const host = String(forwardedHost || req.headers.host || '')
    let originHost = ''
    try { originHost = new URL(req.headers.origin).host } catch {}
    if (originHost && originHost !== host && !host.startsWith(originHost.split(':')[0])) return json(res,403,{error:'仅允许同源访问'})
  }
  try {
    if (req.method === 'GET' && url.pathname === '/api/quota') {
      const api = url.searchParams.get('api') || 'zhihu_search'
      if (!['zhihu_search','global_search','zhida_openai'].includes(api)) return json(res,400,{error:'额度类型无效'})
      if (demoMode()) return json(res,200,{APIID:api,APIName:'演示模式',TotalQuota:0,TotalUsed:0,RemainingQuota:0})
      return json(res,200,await quota(api))
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/research/')) {
      const id = url.pathname.split('/').pop()
      const job = demoMode() ? Object.values(demoData.jobs).find(item => item.id === id) : getJob(id)
      return json(res,job?200:404,job || {error:'研究已过期，请重新开始'})
    }
    if (req.method !== 'POST') return json(res,404,{error:'页面不存在'})
    const maxBody = url.pathname === '/api/export-pdf' ? 262144 : 4096
    let bytes=0, chunks=[]
    for await (const chunk of req) { bytes+=chunk.length; if(bytes>maxBody) return json(res,413,{error:'请求过长'}); chunks.push(chunk) }
    let input
    try { input=JSON.parse(Buffer.concat(chunks).toString()) } catch { return json(res,400,{error:'请求格式错误'}) }
    if (url.pathname === '/api/export-pdf') {
      if (typeof input?.query !== 'string' || !input?.report || !Array.isArray(input.sources)) return json(res,400,{error:'报告数据不完整'})
      const pdf = await renderPdf(printableHtml(input))
      res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':"attachment; filename*=UTF-8''" + encodeURIComponent('知见罗盘研究报告.pdf'),'Cache-Control':'no-store'})
      return res.end(pdf)
    }
    if (url.pathname === '/api/understanding') {
      const answer = typeof input?.answer === 'string' ? input.answer.trim() : ''
      if (answer.length < 2 || answer.length > 400) return json(res,400,{error:'请输入2至400字的复述'})
      if (demoMode()) return json(res,200,{feedback:'演示模式不调用模型。本机运行启动器可使用 AI 反馈。'})
      const context = typeof input?.context === 'string' ? input.context : ''
      return json(res,200,await checkUnderstanding(answer, context))
    }
    if(url.pathname === '/api/cancel') return json(res,200,{cancelled:Boolean(cancelJob(input.id))})
    const query=typeof input.query==='string'?input.query.trim():''
    const source=input.source || 'zhihu'
    if(query.length<2 || query.length>100 || !['zhihu','web'].includes(source)) return json(res,400,{error:'请输入2至100字的问题并选择来源'})
    if(url.pathname === '/api/search') {
      if (demoMode()) {
        const job = demoJob(query)
        return json(res,200,{query,source,demo:true,items:job ? job.sources : [],notice:job ? undefined : '演示模式仅提供两个真实案例：RAG 与 AI Agent、MCP 与 API。'})
      }
      return json(res,200,{query,source,items:await search(query,source)})
    }
    if(url.pathname === '/api/research') {
      if (demoMode()) {
        const job = demoJob(query)
        if (!job) return json(res,400,{error:'演示模式仅提供两个真实案例：RAG 与 AI Agent、MCP 与 API。'})
        return json(res,202,{...job,demo:true})
      }
      return json(res,202,startResearch(query,source))
    }
    return json(res,404,{error:'接口不存在'})
  } catch(error) { return json(res,502,{error:error.message || '服务暂时不可用'}) }
})
let retriedPort = false
server.on('error', error => {
  if (error.code === 'EADDRINUSE' && !retriedPort) {
    retriedPort = true
    console.log('端口已占用，正在选择空闲端口。')
    server.listen(0, '0.0.0.0')
    return
  }
  console.error('服务启动失败：', error.code)
  process.exitCode = 1
})
server.listen(Number(process.env.PORT || 3080),'0.0.0.0',()=>{
  const address='http://127.0.0.1:'+server.address().port+'/'
  console.log('知见罗盘已启动',address)
  if(process.env.OPEN_SEARCH_PAGE==='1') spawn('rundll32.exe',['url.dll,FileProtocolHandler',address],{windowsHide:true,env:Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toUpperCase()!=='ZHIHU_ACCESS_SECRET'))}).on('error',()=>console.log('请打开上方本机地址'))
})

