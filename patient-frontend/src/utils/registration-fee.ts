export function registrationFeeText(cents?: number, legacyYuan?: number) {
  const yuan = cents == null ? legacyYuan : cents / 100
  return yuan == null ? '' : '￥' + yuan.toFixed(2)
}
