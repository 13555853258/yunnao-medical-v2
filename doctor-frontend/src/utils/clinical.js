export function genderLabel(gender) {
  if (gender === 'MALE' || gender === '男') return '男'
  if (gender === 'FEMALE' || gender === '女') return '女'
  if (gender === 'OTHER' || gender === '其他') return '其他'
  return '未记录'
}
