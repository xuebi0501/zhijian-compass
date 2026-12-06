export function extractEvidence(sources, query) {
  const terms = [...new Set(query.toLowerCase().match(/[a-z]{2,}|[\u4e00-\u9fff]{2,}/g) || [])]
  const evidence = []
  for (const source of sources) {
    const text = typeof source.summary === 'string' ? source.summary : ''
    const sentences = text.match(/[^。！？\n]+[。！？]?/g) || []
    const ranked = sentences.map((quote, position) => ({
      quote: quote.trim(),
      score: terms.reduce((score, term) => score + (quote.toLowerCase().includes(term) ? 2 : 0), 0),
      position,
    })).filter(item => item.quote.length >= 18 && item.quote.length <= 700)
      .sort((a,b) => b.score - a.score || a.position - b.position)
    for (const item of ranked.slice(0,2)) {
      evidence.push({
        id: 'e' + (evidence.length + 1), sourceId: source.id, quote: item.quote,
        author: source.author, title: source.title,
        condition: /如果|适合|当|对于|场景|前提/.test(item.quote) ? '包含适用条件，请结合上下文' : '摘要未明确适用条件',
      })
    }
  }
  return evidence
}
export function sourceReport(sources, query, draft) {
  const excerpts = extractEvidence(sources, query)
  return {
    conclusion: '已整理 ' + sources.length + ' 条来源、' + excerpts.length + ' 段可定位摘录。先比较适用条件，再核对解释。',
    simpleConclusion: '先看每位作者具体说了什么，再判断这些经验是否适合你。',
    claims: excerpts.map((item,index) => ({
      id:'c'+index, title:(item.author || item.sourceId)+'的说法',
      detail:item.quote, simple:item.quote, type:'来源陈述', relation:'来源观点',
      evidence:[item.sourceId], quotes:[{sourceId:item.sourceId,text:item.quote}], condition:item.condition,
      verification:'摘录已匹配，陈述真实性待核实',
    })),
    excerpts,
    aiDraft: typeof draft === 'string' ? draft : '',
    knowledge: [],
    gaps:['不同作者可能讨论不同前提，暂不能据此认定矛盾。','来源摘要可能省略上下文，请打开原文核对。','摘录匹配仅证明出处，不证明陈述正确。'],
    next:['比较不同来源的适用条件','优先核对影响判断的原文','针对缺少的前提继续提问'],
  }
}
export function verifiedQuotes(quotes, sources) {
  return (Array.isArray(quotes)?quotes:[]).flatMap(item=>{
    const source=sources.find(source=>source.id===item.sourceId)
    if(typeof item.text !== 'string' || item.text.trim().length<12 || !source?.summary.includes(item.text.trim()))return []
    return [{sourceId:source.id,text:item.text.trim()}]
  })
}
