export interface VoiceNavigationIntent {
  origin?: string
  destination?: string
  unknownOrigin?: boolean
  unsupported?: boolean
}

/** Split explicit origin/destination expressions; no position inference or symptom routing. */
export function parseVoiceNavigation(text: string, expectingOrigin = false): VoiceNavigationIntent {
  const input = text.normalize('NFKC').trim().replace(/[\s，。！？、,.!?：:；;]/g, '')
  if (/我在哪|不知道.*(?:位置|哪)|不清楚.*(?:位置|哪)|找不到.*位置/.test(input)) return { unknownOrigin: true }
  if (!input || /(?:不|别)(?:想|要|用|需要)?(?:去|做|抽|到|在)|不要|不用|不是|或者|或|还是|和|以及|先.+(?:再|后)|然后|接着|再去/.test(input)) {
    return { unsupported: true }
  }
  const fromTo = input.match(/^(?:请|我)?从(.+?)(?:出发)?(?:到|去|前往)(.+)$/)
  if (fromTo) return { origin: fromTo[1], destination: fromTo[2] }
  const at = input.match(/^(?:我(?:现在|目前)?在|现在在|当前位置(?:是|在)|起点(?:是|在))(.+)$/)
  if (at) {
    const pair = at[1].match(/^(.+?)(?:我想去|我?要去|想去|带我去|前往|去|到)(.+)$/)
    return pair ? { origin: pair[1], destination: pair[2] } : { origin: at[1] }
  }
  if (/(?:想去|要去|带我去|前往|去|到)/.test(input)) return { destination: input }
  return expectingOrigin ? { origin: input } : { destination: input }
}
