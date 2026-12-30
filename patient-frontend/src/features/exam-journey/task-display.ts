type DisplayTask = {
  exam_name?: string
  is_demo?: boolean | null
}

export function examTaskDisplayName(task?: DisplayTask | null) {
  if (task?.exam_name && task.exam_name !== '未配置检查项目') return task.exam_name
  return task?.is_demo ? '演示检查项目' : task?.exam_name || '检查项目'
}
