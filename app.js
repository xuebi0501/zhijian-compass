const $ = selector => document.querySelector(selector)
const state = { sources: [], report: null, job: null, mode: 'simple', query: '', busy: false, history: [] }
function el(tag, text, className) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}
async function api(path, body) {
  if (location.protocol === "file:") throw new Error("本地文件模式可阅读演示。实时研究请通过本机启动入口打开。")
  const response = await fetch(path, body === undefined ? {} : { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || '请求失败')
  return data
}
function status(text, error = false) { $('#status').textContent = text; $('#status').className = error ? 'error' : '' }
function route() {
  if(location.hash==='#main-content')return; if(location.hash==='#question'){location.hash='work';requestAnimationFrame(()=>$('#question').focus());return}
  const page = ['home','work','views','map','report','explore','lesson'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home'
  for (const section of document.querySelectorAll('.page')) section.hidden = section.id !== page
  // 探索层用深色，长时间阅读层切换到浅色纸张，避免玻璃与强光影响阅读
  document.body.dataset.surface = ['lesson','views','report'].includes(page) ? 'light' : 'dark'
  $('#context-bar').hidden=['home','lesson'].includes(page); $('#mode-tabs').hidden=['home','lesson'].includes(page)
  if(page==='map') requestAnimationFrame(mapView)
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + page) link.setAttribute('aria-current','page')
    else link.removeAttribute('aria-current')
  }
}
window.addEventListener('hashchange',route)
function sourceLink(source, text = source.title || source.url) {
  const link = el('a',text)
  link.href = source.url; link.target = '_blank'; link.rel = 'noopener noreferrer'
  return link
}
function sourcesView() {
  const root = $('#sources'); root.replaceChildren()
  $('#source-count').textContent = state.sources.length + ' 条'
  if (!state.sources.length) root.append(el('p','还没有来源。','empty'))
  for (const source of state.sources) {
    const article = el('article',undefined,'source')
    article.id = source.id
    const heading = el('h3'); heading.append(sourceLink(source))
    const details = el('details'); details.append(el('summary','查看来源摘要'),el('p',source.summary || '接口未提供摘要'))
    article.append(heading,el('div',[source.id,source.author || '作者未提供',new URL(source.url).hostname].join(' · '),'meta'),details)
    const linked = state.report?.claims.filter(claim => claim.evidence.includes(source.id)) || []
    article.append(el('p',linked.length ? '关联观点：'+linked.map(claim=>claim.title).join('、') : '检索关联：由当前问题或子任务找到，支持程度待核对。','meta'))
    details.append(el('p','证据类型：搜索摘要。请打开原文核对上下文。'))
    root.append(article)
  }
}
function evidence(claim) {
  const node = el('div',undefined,'evidence-links')
  for (const quote of claim.quotes || []) {
    const source = state.sources.find(s => s.id === quote.sourceId)
    if (!source) continue
    const box = el('details',undefined,'quote-box')
    box.append(el('summary','核对依据 · '+(source.author || '作者未提供')))
    box.append(el('blockquote',quote.text),sourceLink(source,'打开 '+source.id+' 原文 ↗'))
    node.append(box)
  }
  if (!(claim.quotes || []).length) node.append(el('span','待验证 · 尚无逐字匹配的依据','warning'))
  return node
}
function viewsView() {
  const root = $('#views-content')
  if (!state.report) { root.className='empty-state'; root.textContent='从一个具体问题开始，比较真实作者的说法与适用条件。'; return }
  root.className=''; root.replaceChildren()
  root.append(el('div',state.mode === 'simple' ? state.report.simpleConclusion || state.report.conclusion : state.report.conclusion,'conclusion'))
  const toolbar=el('div',undefined,'analysis-toolbar')
  const label=el('label','选择来源 ')
  const filter=el('select'); filter.setAttribute('aria-label','按来源筛选观点')
  const all=el('option','全部来源');all.value='all';filter.append(all)
  for(const source of state.sources){const option=el('option',source.id+' · '+(source.author || source.title));option.value=source.id;filter.append(option)}
  label.append(filter);toolbar.append(label,el('p','摘录可追踪，真实性仍需核对。','hint'));root.append(toolbar)
  const grid=el('div',undefined,'evidence-board');root.append(grid)
  function draw(){
    grid.replaceChildren()
    const claims=state.report.claims.filter(c=>filter.value==='all'||c.evidence.includes(filter.value))
    if(!claims.length)grid.append(el('p','这条来源尚未关联观点。','empty'))
    for(const claim of claims){
      const card=el('article',undefined,'evidence-card')
      const head=el('div',undefined,'evidence-card-head')
      head.append(el('span',claim.type==='来源陈述'?claim.type:'AI 分类 · '+claim.type,'tag'),el('span',claim.type==='来源陈述'?claim.relation:'AI 关系判断 · '+claim.relation,'relation-label'))
      card.append(head,el('h3',claim.title))
      if(claim.type!=='来源陈述'){
        if(state.mode==='simple' && claim.simple){
          const plain=el('div',undefined,'plain-box')
          plain.append(el('b','大白话'),document.createTextNode(claim.simple))
          card.append(plain)
        } else card.append(el('p',claim.detail))
      } else card.append(el('blockquote',claim.detail))
      card.append(el('div',claim.condition || '适用条件尚未明确','condition'))
      card.append(evidence(claim),el('p',claim.verification || 'AI 整理，等待核对','hint'))
      grid.append(card)
    }
  }
  filter.onchange=draw;draw()
  const gaps=el('section',undefined,'uncertainty')
  gaps.append(el('h2','还不能下结论的地方'))
  for(const gap of state.report.gaps)gaps.append(el('p',gap))
  root.append(gaps)
  if(state.report.aiDraft){
    const draft=el('details',undefined,'ai-draft')
    draft.append(el('summary','查看 AI 解释草稿 · 未完成逐项核实'),el('p',state.report.aiDraft))
    root.append(draft)
  }
}
const GRAPH_NAMES = {
  compare:'视觉对照图', flow:'流程图', timeline:'时间轴',
  tree:'树状结构图', causal:'因果关系图', network:'知识关系图'
}
const GRAPH_NOTES = {
  compare:'按报告中 AI 标出的“共同 / 不同 / 矛盾”关系分组，节点只显示关键词。',
  flow:'按报告陈述顺序呈现证据线索。箭头表示阅读顺序，不代表时间或因果。',
  timeline:'按来源自带的发布时间排列。没有时间信息的来源不会编造日期。',
  tree:'按报告标注的观点类型分层：问题 → 类型 → 说法 → 来源。',
  causal:'只显示摘要中出现原因、导致、影响等表述的说法，其余不强行连线。',
  network:'核心问题 → 观点 → 来源。连线只表示报告引用，不证明观点正确。'
}
function shortText(value, max = 14) {
  const text = String(value || '').replace(/\s+/g,' ').trim()
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}
function graphKind(query, report) {
  const q = String(query || '').toLowerCase()
  if (/区别|差异|不同|对比|比较|\bvs\b|versus/.test(q)) return 'compare'
  if (/如何|怎么|原理|流程|步骤|工作/.test(q)) return 'flow'
  if (/历史|发展|演变|时间|历程|年表/.test(q)) return 'timeline'
  if (/分类|类型|种类|类别|有哪些/.test(q)) return 'tree'
  if (/为什么|原因|导致|影响|因果/.test(q)) return 'causal'
  return 'network'
}
function isCausal(claim) {
  return /因为|原因|导致|影响|使得|所以|取决于/.test([claim.title,claim.detail,claim.simple].join(' '))
}
function sourceDate(source) {
  if (!source.time) return '时间未提供'
  return new Date(source.time * 1000).toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit'})
}

function mapView() {
  const root = $('#map-content')
  root.replaceChildren()
  if (!state.report) {
    root.className = 'empty-state'
    root.textContent = state.job?.error || (state.query ? (document.getElementById('status').textContent || '等待本次研究的来源。') : '输入问题并取得来源后，这里可以沿着观点查看证据。')
    return
  }
  root.className = 'graph-shell'
  const claims = state.report.claims || []
  const sources = state.sources || []
  let kind = graphKind(state.query, state.report)
  if (kind === 'timeline' && !sources.some(s => s.time)) kind = 'network'
  if (kind === 'causal' && !claims.some(isCausal)) kind = 'network'
  const edges = []
  let viewMode = 'star'

  const toolbar = el('div',undefined,'graph-toolbar')
  const badge = el('span',GRAPH_NAMES[kind],'graph-type')
  badge.setAttribute('aria-label','当前图形结构：' + GRAPH_NAMES[kind])
  const note = el('p',GRAPH_NOTES[kind],'graph-note')
  const stageWrap = el('div',undefined,'graph-stage-wrap')
  const stage = el('div',undefined,'graph-stage')
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.classList.add('graph-lines'); svg.setAttribute('aria-hidden','true')
  stage.append(svg)
  stageWrap.append(stage)
  const detail = el('aside',undefined,'graph-detail')
  stageWrap.tabIndex = 0
  stageWrap.setAttribute('aria-label','知识图形，可滚动查看全部节点')

  function showDetail(button, title, text, related = [], source = null, claim = null) {
    for (const node of stage.querySelectorAll('.graph-node')) node.classList.remove('active')
    button.classList.add('active')
    detail.replaceChildren(el('h2',title))
    if (claim && state.mode === 'simple' && claim.simple) {
      const plain = el('div',undefined,'plain-box')
      plain.append(el('b','大白话'),document.createTextNode(claim.simple))
      detail.append(plain)
    }
    detail.append(el('p',text || '本次资料没有提供进一步解释。'))
    if (claim?.condition) {
      const box = el('div',undefined,'plain-box')
      box.append(el('b','适用条件'),document.createTextNode(claim.condition))
      detail.append(box)
    }
    if (claim?.verification) detail.append(el('p',claim.verification))
    if (related.length) {
      detail.append(el('h3','关联证据'))
      for (const id of related) {
        const s = sources.find(item => item.id === id)
        if (s) detail.append(sourceLink(s),el('br'))
      }
    }
    if (source) { detail.append(el('h3','打开原文')); detail.append(sourceLink(source,'查看完整原文 ↗')) }
  }
  function addNode(container, label, id, nodeKind, onClick) {
    const button = el('button',shortText(label),'graph-node')
    button.dataset.kind = nodeKind; button.dataset.node = id
    button.onclick = () => onClick(button)
    container.append(button)
    return button
  }
  function claimNode(container, claim, id) {
    return addNode(container,claim.title,id,'claim',button => showDetail(button,claim.title,claim.detail,claim.evidence,null,claim))
  }
  function sourceNode(container, source) {
    return addNode(container,source.id + ' · ' + source.title,source.id,'source',button => showDetail(button,source.title,source.summary,[],source))
  }
  function edge(from,to,edgeKind) { edges.push({from,to,kind:edgeKind}) }

  function drawEdges() {
    if (!stage.isConnected) return
    svg.replaceChildren()
    svg.setAttribute('width',String(stage.scrollWidth)); svg.setAttribute('height',String(stage.scrollHeight))
    const frame = stage.getBoundingClientRect()
    for (const item of edges) {
      const from = stage.querySelector('[data-node="' + item.from + '"]')
      const to = stage.querySelector('[data-node="' + item.to + '"]')
      if (!from || !to) continue
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect()
      const x1 = a.left + a.width / 2 - frame.left, y1 = a.top + a.height / 2 - frame.top
      const x2 = b.left + b.width / 2 - frame.left, y2 = b.top + b.height / 2 - frame.top
      const path = document.createElementNS('http://www.w3.org/2000/svg','path')
      path.setAttribute('d','M ' + x1 + ' ' + y1 + ' C ' + (x1 + (x2 - x1) * .4) + ' ' + y1 + ', ' + (x2 - (x2 - x1) * .4) + ' ' + y2 + ', ' + x2 + ' ' + y2)
      if (item.kind) path.dataset.kind = item.kind
      svg.append(path)
    }
  }
  function coreNode(container) {
    return addNode(container,state.query,'root','core',button => showDetail(button,state.query,state.report.conclusion))
  }
  function appendExtras(column) {
    for (const [label, entries] of [['关键知识',state.report.knowledge],['延伸问题',state.report.next]]) {
      ;(entries || []).slice(0,3).forEach((value,index) => {
        addNode(column,value,label === '关键知识' ? 'k' + index : 'n' + index,'group',button => showDetail(button,label,value + '（报告整理，尚无逐项引证）'))
      })
    }
  }
  function buildNetwork() {
    const cols = el('div',undefined,'graph-columns')
    const a = el('div',undefined,'graph-column'), b = el('div',undefined,'graph-column'), c = el('div',undefined,'graph-column')
    a.append(el('div','核心问题','graph-column-title'))
    b.append(el('div','观点 / 说法','graph-column-title'))
    c.append(el('div','证据来源','graph-column-title'))
    coreNode(a)
    claims.forEach((claim,index) => { const id = 'c' + (index + 1); claimNode(b,claim,id); edge('root',id) })
    sources.forEach(source => sourceNode(c,source))
    claims.forEach((claim,index) => claim.evidence.forEach(id => edge('c' + (index + 1),id,'evidence')))
    appendExtras(a); cols.append(a,b,c); stage.append(cols)
  }
  function buildCompare() {
    const groups = new Map()
    claims.forEach(claim => { const key = claim.relation || '关系待核对'; if (!groups.has(key)) groups.set(key,[]); groups.get(key).push(claim) })
    const wrap = el('div',undefined,'graph-compare')
    coreNode(wrap)
    let index = 0
    for (const [relation,list] of groups) {
      const col = el('div',undefined,'graph-column')
      col.append(el('div',relation,'graph-column-title'))
      list.forEach(claim => { const id = 'c' + (++index); claimNode(col,claim,id); edge('root',id) })
      wrap.append(col)
    }
    const sourceCol = el('div',undefined,'graph-column')
    sourceCol.append(el('div','证据来源','graph-column-title'))
    sources.forEach(source => sourceNode(sourceCol,source))
    claims.forEach((claim,ci) => claim.evidence.forEach(id => edge('c' + (ci + 1),id,'evidence')))
    wrap.append(sourceCol); stage.append(wrap)
  }
  function buildFlow() {
    coreNode(stage)
    const wrap = el('div',undefined,'graph-flow')
    claims.forEach((claim,index) => {
      const item = el('div',undefined,'graph-flow-item')
      const id = 'c' + (index + 1)
      claimNode(item,claim,id)
      if (index) edge('c' + index,id,'flow')
      for (const sid of claim.evidence) {
        const source = sources.find(s => s.id === sid)
        if (source) { sourceNode(item,source); edge(id,sid,'evidence') }
      }
      wrap.append(item)
    })
    stage.append(wrap)
  }
  function buildTimeline() {
    coreNode(stage)
    const timed = sources.filter(s => s.time).sort((a,b) => a.time - b.time)
    const wrap = el('div',undefined,'graph-timeline')
    timed.forEach((source,index) => {
      const item = el('div',undefined,'graph-time-item')
      item.append(el('div',sourceDate(source),'graph-column-title'))
      sourceNode(item,source)
      if (index) edge(timed[index - 1].id,source.id,'flow')
      wrap.append(item)
    })
    stage.append(wrap)
  }
  function buildTree() {
    const groups = new Map()
    claims.forEach(claim => { const key = claim.type || 'AI推断'; if (!groups.has(key)) groups.set(key,[]); groups.get(key).push(claim) })
    const wrap = el('div',undefined,'graph-tree')
    const a = el('div',undefined,'graph-column'), b = el('div',undefined,'graph-column'), c = el('div',undefined,'graph-column')
    a.append(el('div','核心问题','graph-column-title')); b.append(el('div','观点类型','graph-column-title')); c.append(el('div','说法与来源','graph-column-title'))
    coreNode(a)
    let gi = 0, ci = 0
    for (const [type,list] of groups) {
      const gid = 'g' + (++gi)
      addNode(b,type,gid,'group',button => showDetail(button,type,'这一组是报告标注的「' + type + '」类型观点。'))
      edge('root',gid)
      list.forEach(claim => {
        const id = 'c' + (++ci)
        claimNode(c,claim,id); edge(gid,id)
        claim.evidence.forEach(sid => edge(id,sid,'evidence'))
      })
    }
    sources.forEach(source => sourceNode(c,source))
    wrap.append(a,b,c); stage.append(wrap)
  }
  function buildCausal() {
    const cols = el('div',undefined,'graph-columns')
    const a = el('div',undefined,'graph-column'), b = el('div',undefined,'graph-column'), c = el('div',undefined,'graph-column')
    a.append(el('div','核心问题','graph-column-title')); b.append(el('div','因果线索','graph-column-title')); c.append(el('div','证据来源','graph-column-title'))
    coreNode(a)
    claims.filter(isCausal).forEach((claim,index) => {
      const id = 'c' + (index + 1)
      claimNode(b,claim,id); edge('root',id)
      claim.evidence.forEach(sid => edge(id,sid,'evidence'))
    })
    sources.forEach(source => sourceNode(c,source))
    cols.append(a,b,c); stage.append(cols)
  }

  function buildStar() {
    const W = 980, H = 600
    const cx = W / 2, cy = H / 2
    stage.style.minWidth = W + 'px'
    stage.style.height = H + 'px'
    stage.classList.add('is-star')
    const place = (button, x, y) => { button.style.left = x + 'px'; button.style.top = y + 'px' }
    const rootButton = coreNode(stage)
    place(rootButton, cx, cy)
    const nClaims = Math.max(claims.length, 1)
    claims.forEach((claim, index) => {
      const angle = -Math.PI / 2 + index * 2 * Math.PI / nClaims
      const id = 'c' + (index + 1)
      const button = claimNode(stage, claim, id)
      place(button, cx + 205 * Math.cos(angle), cy + 205 * Math.sin(angle))
      edge('root', id)
    })
    const nSources = Math.max(sources.length, 1)
    sources.forEach((source, index) => {
      const angle = -Math.PI / 2 + index * 2 * Math.PI / nSources + Math.PI / nSources
      const button = sourceNode(stage, source)
      place(button, cx + 305 * Math.cos(angle), cy + 305 * Math.sin(angle))
    })
    claims.forEach((claim, index) => claim.evidence.forEach(sid => edge('c' + (index + 1), sid, 'evidence')))
  }

  function rebuild() {
    edges.length = 0
    stage.classList.remove('is-star')
    stage.style.height = ''
    for (const child of [...stage.children]) if (child !== svg) child.remove()
    if (viewMode === 'star') buildStar()
    else ({network:buildNetwork,compare:buildCompare,flow:buildFlow,timeline:buildTimeline,tree:buildTree,causal:buildCausal})[kind]()
    requestAnimationFrame(() => { drawEdges(); stage.querySelector('.graph-node')?.click() })
  }

  for (const [label,mode] of [['星图视图','star'],['结构视图','structure']]) {
    const button = el('button',label,'quiet')
    button.onclick = () => {
      viewMode = mode
      root.querySelectorAll('.view-toggle').forEach(item => item.classList.toggle('active', item === button))
      rebuild()
    }
    button.classList.add('view-toggle')
    if (mode === viewMode) button.classList.add('active')
    toolbar.append(button)
  }
  for (const [label,action] of [
    ['紧凑',() => { if (viewMode !== 'structure') return; stage.style.minWidth = 'min(100%,620px)'; requestAnimationFrame(drawEdges) }],
    ['展开',() => { if (viewMode !== 'structure') return; stage.style.minWidth = '980px'; requestAnimationFrame(drawEdges) }],
    ['复位',() => { if (viewMode !== 'structure') return; stage.style.minWidth = ''; stageWrap.scrollTo(0,0); requestAnimationFrame(drawEdges) }]
  ]) {
    const button = el('button',label,'quiet'); button.onclick = action; toolbar.append(button)
  }
  toolbar.prepend(note, badge)
  const body = el('div',undefined,'graph-body')
  body.append(stageWrap, detail)
  const legend = el('div',undefined,'graph-legend')
  legend.append(el('span','核心问题'),el('span','观点 / 说法'),el('span','证据来源'))
  root.append(toolbar, body, legend)

  rebuild()

  let drag
  stageWrap.onpointerdown = event => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.target.closest('button')) return
    drag = [event.clientX,event.clientY,stageWrap.scrollLeft,stageWrap.scrollTop]
    stageWrap.setPointerCapture(event.pointerId)
  }
  stageWrap.onpointermove = event => {
    if (drag) stageWrap.scrollTo(drag[2] + drag[0] - event.clientX, drag[3] + drag[1] - event.clientY)
  }
  stageWrap.onlostpointercapture = () => { drag = null }
  if (window.ResizeObserver) new ResizeObserver(() => drawEdges()).observe(stage)
}
function reportText() {
  const r=state.report
  if(!r) return ''
  return ['知见罗盘研究报告',state.query,'\n核心结论',r.conclusion,'\n关键知识',...r.knowledge.map(v=>'• '+v),'\n多观点对照',...r.claims.map(c=>c.title+' ['+c.type+' / '+c.relation+']\n'+c.detail+'\n来源 '+(c.evidence.join('、') || '待验证')),'\n证据与来源',...state.sources.map(s=>s.id+' '+s.title+'\n'+s.url),'\n信息不足',...r.gaps,'\n下一步探索',...r.next,'\n基于来源摘要的 AI 整理，引用未经逐项人工核实。'].join('\n')
}
function reportView() {
  const root=$('#report-content');root.replaceChildren()
  if(!state.report) { root.append(el('p','完成研究后生成报告。','empty'));return }
  const r=state.report
  root.append(el('h1',state.query),el('p','Knowledge Compass · '+new Date().toLocaleDateString('zh-CN')),el('p','基于来源摘要的 AI 整理，重要结论请核对原文。','warning'),el('h2','核心结论'),el('p',r.conclusion))
  if (r.simpleConclusion && r.simpleConclusion !== r.conclusion) {
    const plain = el('div',undefined,'plain-box')
    plain.append(el('b','大白话'),document.createTextNode(r.simpleConclusion))
    root.append(plain)
  }
  function list(title,values) {root.append(el('h2',title));const ul=el('ul'); for(const value of values)ul.append(el('li',value));root.append(ul)}
  list('关键知识',r.knowledge)
  root.append(el('h2','多观点对照'))
  if(r.aiDraft){const draft=el('details');draft.append(el('summary','AI 解释草稿 · 待核实'),el('p',r.aiDraft));root.append(draft)}
  for(const c of r.claims) root.append(el('h3',c.title),el('span',c.type+' · '+c.relation,'tag'),el('p',c.detail),el('p',c.condition || '条件待核对'),evidence(c))
  root.append(el('h2','证据与来源'))
  for(const s of state.sources) root.append(el('p',s.id+' · '+(s.author || '作者未提供')),sourceLink(s),el('br'))
  list('信息不足之处',r.gaps);list('下一步探索',r.next)
}
function render() {sourcesView();viewsView();mapView();reportView();quickView();exploreView();$('#context-title').textContent=state.query || '尚未开始探索';$('#copy').disabled=!state.report;$('#print').disabled=!state.report;$('#download').disabled=!state.report}
function busy(value) {
  state.busy=value
  for(const button of $('#research-form').querySelectorAll('button:not(#cancel)'))button.disabled=value
  $('#cancel').hidden=!value || !state.job
}
function timeline(job) {
  $('#timeline').replaceChildren(...job.events.map(e=>{
    const li=el('li');li.append(el('strong',e.stage),el('div',e.message),el('time',new Date(e.time).toLocaleTimeString('zh-CN')));return li
  }))
  $('#tasks').replaceChildren(...job.tasks.map(t=>el('li',t)))
}
async function run(research) {
  const form=$('#research-form')
  if(!form.reportValidity() || state.busy)return
  const body=Object.fromEntries(new FormData(form))
  const previous=state.history.findLast(e=>e.query===body.query.trim() && e.source===body.source && e.research===research)
  if(previous){state.query=previous.query;state.sources=previous.sources;state.report=previous.report;render();status('已复用本次会话资料 · 未发起新的接口调用');return}
  state.query=body.query.trim();state.sources=[];state.report=null;state.job=null
  $('#cancel').disabled=false
  $('#timeline').replaceChildren(el('li','等待任务执行','empty'))
  $('#tasks').replaceChildren()
  render();busy(true);status(research?'正在创建研究任务…':'正在检查免费额度并检索…')
  try {
    if(!research) {
      const data=await api('/api/search',body)
      state.sources=data.items.map((s,i)=>({...s,id:'s'+(i+1)}))
      state.report=state.sources.length ? localReport(state.sources,state.query) : null
      $('#timeline').replaceChildren(el('li','免费额度检查与来源搜索已完成；未调用模型。'))
      status(state.sources.length ? '找到 '+state.sources.length+' 条真实来源 · 摘要尚需核对原文' : '未找到来源，请换一个更具体的问题')
    } else {
      state.job=await api('/api/research',body);busy(true)
      while(true) {
        const job=await api('/api/research/'+state.job.id)
        state.job=job;state.sources=job.sources;state.report=job.report
        timeline(job);render()
        if(job.state!=='running') {
          if(job.state==='complete')status('研究完成 · '+job.searchCalls+' 次搜索 · 请核对原文')
          else if(job.state==='partial')status(job.error || '来源摘录已整理 · 语义共识与分歧仍待核实')
          else status(job.error || '研究已停止',true)
          break
        }
        status('研究进行中 · '+(job.events.at(-1)?.stage || '准备'))
        await new Promise(resolve=>setTimeout(resolve,1200))
      }
    }
  } catch(error) {status(error.message,true)}
  finally {busy(false); if(state.sources.length){state.history.push({query:state.query,sources:state.sources,report:state.report,source:body.source,research}); if(state.history.length>12)state.history.shift()} render()}
}
$('#research-form').onsubmit=event=>{event.preventDefault();void run(true)}
$('#search-only').onclick=()=>void run(false)
$('#cancel').onclick=async()=>{if(state.job){await api('/api/cancel',{id:state.job.id});status('停止请求已提交，正在结束当前调用');$('#cancel').disabled=true}}
$('#check-quota').onclick=async()=>{
  const button=$('#check-quota');button.disabled=true
  try {
    const q=await api('/api/quota?api=zhihu_search')
    const m=await api('/api/quota?api=zhida_openai')
    status('免费额度 · 知乎搜索 '+q.RemainingQuota+' 次 · 模型直答 '+m.RemainingQuota+' 次')
  } catch(error){status(error.message,true)}finally{button.disabled=false}
}
for(const select of document.querySelectorAll('.reading-mode')){select.value=state.mode;select.onchange=()=>{state.mode=select.value;if(state.mode==='visual')location.hash='map';$('#language').value=state.mode;render()}}
$('#copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(reportText());$('#copy').textContent='已复制'}
  catch{$('#copy').textContent='复制受限，请使用打印'}
}
$('#print').onclick=()=>window.print()
$('#download').onclick=async()=>{
  const button=$('#download');button.disabled=true;button.textContent='正在生成…'
  try{
    const response=await fetch('/api/export-pdf',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:state.query,report:state.report,sources:state.sources})})
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'导出失败')}
    const blob=await response.blob();const blobUrl=URL.createObjectURL(blob)
    const link=el('a');link.href=blobUrl;link.download='知见罗盘研究报告.pdf';document.body.append(link);link.click();link.remove()
    setTimeout(()=>URL.revokeObjectURL(blobUrl),2000)
    status('PDF 已生成并开始下载')
  }catch(error){status('PDF 导出失败：'+error.message,true)}
  finally{button.textContent='下载 PDF';button.disabled=!state.report}
}
api('/api/health').then(health=>{
  $('#connection').textContent=health.demoMode?'云端演示 · 真实结果快照':(health.credentialConfigured?'本机服务 · 凭证已载入':'◇ 演示可用 · 实时搜索需在 start-local.cmd 输入密钥')
  if(health.demoMode){
    const banner=el('div','云端演示模式：以下为本地真实研究生成的结果快照，不是实时搜索。实时调用知乎官方接口请在本机运行 start-local.cmd。','demo-banner')
    banner.setAttribute('role','note')
    document.body.prepend(banner)
  }
}).catch(()=>{$('#connection').textContent=location.protocol==='file:'?'离线演示':'本机服务未连接'})
render()

for(const button of document.querySelectorAll('[data-question]'))button.onclick=()=>{$('#question').value=button.dataset.question;$('#question').focus()}

function localReport(sources,query){
  return {conclusion:'找到 '+sources.length+' 条与「'+query+'」相关的来源。以下为接口摘要摘录，不代表已核实的共同结论。',simpleConclusion:'先看这些作者怎么说，再打开原文核对。',knowledge:[],claims:sources.filter(s=>s.summary).map((s,i)=>({id:'c'+(i+1),title:s.title,detail:s.summary,simple:s.summary,type:'来源陈述',relation:'尚未判断共识或分歧',condition:'适用条件需要结合原文判断',verification:'来自搜索摘要 · 未读取完整原文',evidence:[s.id],quotes:[{sourceId:s.id,text:s.summary}]})),gaps:['搜索摘要可能省略上下文，不能据此判定事实真伪或作者之间存在矛盾。'],next:['哪些条件会改变这些说法？','有没有不同立场的证据？']}
}
function quickView(){
  const root=$('#quick-content');root.replaceChildren();if(!state.report)return
  root.append(el('h2','这一问，先看重点'),el('p',state.mode==='simple'?state.report.simpleConclusion || state.report.conclusion:state.report.conclusion,'conclusion'))
  const list=el('ol',undefined,'quick-list')
  for(const c of state.report.claims.slice(0,3)){
    const item=el('li');const d=el('details');d.append(el('summary',c.title),el('p',state.mode==='simple'?c.simple || c.detail:c.detail),evidence(c));item.append(d);list.append(item)
  }
  root.append(list,el('p','点击标题展开依据。完整来源在下方，关系图与深度对照共享这些资料。','hint'))
}
function exploreView(){
  const path=$('#exploration-path');path.replaceChildren()
  for(const entry of state.history){const li=el('li'),b=el('button',entry.query,'quiet');b.disabled=state.busy;b.onclick=()=>{state.query=entry.query;state.sources=entry.sources;state.report=entry.report;$('#question').value=entry.query;render()};li.append(b);path.append(li)}
  const next=$('#next-questions');next.replaceChildren(el('h2','继续探索的方向'))
  if(!state.report)next.append(el('p','先查找一个问题，建议会随当前资料更新。','empty'))
  for(const q of state.report?.next || []){const b=el('button',q,'quiet');b.onclick=()=>{$('#followup').value=q;$('#followup').focus()};next.append(b)}
}
$('#language').onchange=()=>{state.mode=$('#language').value;for(const s of document.querySelectorAll('.reading-mode'))s.value=state.mode;render()}
$('#font-size').onchange=()=>{document.documentElement.dataset.font=$('#font-size').value}
$('#followup-form').onsubmit=e=>{e.preventDefault();if(state.busy || !$('#followup-form').reportValidity())return;const next=$('#followup').value.trim();const combined=state.query ? state.query+'；追问：'+next:next;if(combined.length>100){status('上下文与追问超过100字，请缩短后再提交。',true);location.hash='work';return}$('#question').value=combined;location.hash='work';void run(false)}
$('#reveal-check').onclick=()=>{$('#check-answer').hidden=!$('#check-answer').hidden}
route()

$('#home-search').onsubmit=e=>{e.preventDefault();if(!$('#home-search').reportValidity())return;$('#question').value=$('#home-question').value;location.hash='work';void run(false)}

const cases = [
  '查图书馆借阅规定时，RAG 可以找出条款并解释借期。要完成续借，智能体还需要检查资格、请求确认，再查看操作结果。',
  '查旅行手册时，RAG 可以依据手册说明开放时间。要安排行程，智能体可以先查天气，再根据天气调整路线。'
]
let caseIndex = 0
$('#case-text').textContent = cases[0]
$('#another').onclick = () => {
  caseIndex = (caseIndex + 1) % cases.length
  $('#case-text').textContent = cases[caseIndex]
}
for (const button of document.querySelectorAll('[data-read]')) {
  button.onclick = () => {
    for (const choice of document.querySelectorAll('[data-read]')) {
      const selected = choice === button
      choice.setAttribute('aria-pressed', String(selected))
      document.getElementById(choice.dataset.read).hidden = !selected
    }
  }
}
$('#teach-form').onsubmit = async event => {
  event.preventDefault()
  const button = event.currentTarget.querySelector('button')
  if (button.disabled) return
  button.disabled = true
  const feedback = $('#teach-feedback')
  feedback.textContent = '正在核对免费额度并请求反馈…'
  try {
    const context = state.report ? reportText().slice(0, 4000) : '当前问题：' + (state.query || '尚未开始研究')
    const result = await api('/api/understanding', {answer: $('#teach').value.trim(), context})
    feedback.textContent = 'AI 反馈 · ' + result.feedback
  } catch (error) {
    feedback.textContent = '本次未生成反馈。' + error.message
  } finally {
    button.disabled = false
  }
}




