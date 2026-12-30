import type { KnowledgeArticle } from '@/api/gateway-knowledge'

export function placeKnowledge(place: { id: string }, articles: KnowledgeArticle[]) {
  return articles.filter(article => ['SERVICE_HOURS', 'LOCATION'].includes(article.category))
    .filter(article => article.navigation_location_id === place.id)
    .sort((a, b) => b.updated_at_ms - a.updated_at_ms)
    .filter((article, index, matches) => matches.findIndex(item => item.category === article.category) === index)
}

// General wayfinding descriptions, not hospital-specific service or opening-hour promises.
export function placeDescription(name: string): string {
  const descriptions: [RegExp, string][] = [
    [/采血|抽血/, '用于抽血采样，请按检查安排前往。'],
    [/药房|取药/, '用于处方药品领取，请按处方和取药提示办理。'],
    [/挂号|收费|缴费/, '用于办理挂号、缴费等门诊手续。'],
    [/服务台|咨询台|导诊/, '可在此咨询就诊流程和院内地点。'],
    [/门诊大厅/, '门诊出入和通行区域，可在此辨认楼层与就诊方向。'],
    [/候诊|等候/, '用于候诊或等候检查，请留意叫号与现场提示。'],
    [/报告领取|取报告|报告打印/, '用于领取或打印检查报告。'],
    [/CT/i, 'CT影像检查地点，请按检查单上的安排前往。'],
    [/超声|B超|彩超/, '超声检查地点，请按检查单上的安排前往。'],
    [/磁共振|MRI/i, '磁共振检查地点，请按检查单上的安排前往。'],
    [/心电图/, '心电图检查地点，请按检查单上的安排前往。'],
    [/电梯/, '连接不同楼层的电梯通行区域。'],
    [/楼梯/, '连接不同楼层的楼梯通行区域。'],
    [/卫生间|洗手间/, '供如厕、洗手使用，请留意现场标识。'],
    [/护士站/, '病区护理工作站，可在此咨询病区事务。'],
    [/病房|病区入口/, '住院诊疗区域，进入前请留意病区管理与探视提示。'],
    [/诊室|诊疗室|门诊$/, '用于门诊或诊疗服务，请按就诊安排前往。'],
  ]
  return descriptions.find(([pattern]) => pattern.test(name))?.[1]
    ?? '具体服务内容请查看现场标识，或向工作人员咨询。'
}
