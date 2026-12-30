import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { aiGenerateRecord, aiGenerateRecordStream } from '@/api/doctor'

const AI_RECORD_FIELDS = ['chiefComplaint', 'presentIllness', 'pastHistory', 'physicalExamination', 'diagnosis', 'treatment']

export function useConsultationAiRecord({ registration, recordForm }) {
  // AI 相关状态
  const aiInputText = ref('')
  const aiGenerating = ref(false)
  const aiGeneratedRecord = ref(null)

  // AI 生成病历（SSE 流式）
  const handleAiGenerate = async () => {
    if (!aiInputText.value.trim()) {
      ElMessage.warning('请输入患者症状描述')
      return
    }
    aiGenerating.value = true
    aiGeneratedRecord.value = {
      chiefComplaint: '',
      presentIllness: '',
      pastHistory: '',
      physicalExamination: '',
      diagnosis: '',
      treatment: ''
    }
    try {
      const response = await aiGenerateRecordStream({
        patientId: registration.value?.patientId,
        inputText: aiInputText.value,
        inputType: 'symptom'
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        // 解析 SSE 事件（以 \n\n 分隔）
        while (true) {
          const idx = buffer.indexOf('\n\n')
          if (idx < 0) break
          const eventText = buffer.slice(0, idx)
          buffer = buffer.slice(idx + 2)
          let eventName = ''
          let eventData = ''
          for (const rawLine of eventText.split('\n')) {
            const line = rawLine.replace(/\r$/, '')
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim()
            } else if (line.startsWith('data:')) {
              eventData += line.slice(5).trim()
            }
          }
          if (eventName && eventData) {
            try {
              const data = JSON.parse(eventData)
              if (eventName === 'data' && data.field && data.char !== undefined) {
                if (!aiGeneratedRecord.value[data.field]) aiGeneratedRecord.value[data.field] = ''
                aiGeneratedRecord.value[data.field] += data.char
              }
              if (eventName === 'complete' && data.status === 'complete') {
                ElMessage.success('AI 病历生成完成')
              }
            } catch (e) {
              // 忽略解析失败的行
            }
          }
        }
      }
    } catch (e) {
      ElMessage.error('AI 流式生成失败：' + (e.message || '请检查后端服务'))
      // 降级为普通 API
      try {
        aiGenerating.value = true
        const res = await aiGenerateRecord({
          patientId: registration.value?.patientId,
          inputText: aiInputText.value,
          inputType: 'symptom'
        })
        aiGeneratedRecord.value = res.data
        ElMessage.success('AI 病历生成完成（降级模式）')
      } catch (e2) {
        ElMessage.error('降级调用也失败：' + (e2.message || '请检查后端服务'))
      }
    } finally {
      aiGenerating.value = false
    }
  }

  // 将AI生成的病历应用到表单
  const applyAiRecord = () => {
    if (!aiGeneratedRecord.value) return
    AI_RECORD_FIELDS.forEach(f => {
      if (aiGeneratedRecord.value[f]) {
        recordForm[f] = aiGeneratedRecord.value[f]
      }
    })
    ElMessage.success('AI 生成内容已应用到表单，请核对后保存')
  }

  return {
    aiInputText,
    aiGenerating,
    aiGeneratedRecord,
    handleAiGenerate,
    applyAiRecord
  }
}
