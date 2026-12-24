import { API_BASE_URL } from '@/utils/request'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'

export function uploadGatewayImage(filePath: string) {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY) as string
  if (!token) return Promise.reject(new Error('请先登录后再上传图片'))
  return new Promise<string>((resolve, reject) => {
    uni.uploadFile({
      url: API_BASE_URL + '/v1/media/images',
      filePath,
      name: 'file',
      header: { Authorization: 'Bearer ' + token },
      success: (response) => {
        try {
          const result = JSON.parse(response.data)
          if (response.statusCode === 200 && result.code === 0 && typeof result.data?.media_id === 'string') {
            resolve(result.data.media_id)
            return
          }
          reject(new Error(result.code === 40001 ? '请上传不超过 5 MB 的 JPG、PNG 或 WebP 图片' : result.msg || '图片上传失败'))
        } catch {
          reject(new Error('图片上传响应异常'))
        }
      },
      fail: () => reject(new Error('图片上传失败，请检查网络')),
    })
  })
}

export function downloadGatewayImage(mediaId: string) {
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY) as string
  if (!token || !mediaId) return Promise.resolve('')
  return new Promise<string>((resolve, reject) => {
    uni.downloadFile({
      url: API_BASE_URL + '/v1/media/images/' + encodeURIComponent(mediaId),
      header: { Authorization: 'Bearer ' + token },
      success: (response) => {
        if (response.statusCode === 200) resolve(response.tempFilePath)
        else {
          releaseGatewayImage(response.tempFilePath)
          reject(new Error('无法读取图片'))
        }
      },
      fail: () => reject(new Error('无法读取图片')),
    })
  })
}

export function releaseGatewayImage(path: string) {
  // #ifdef H5
  if (path.startsWith('blob:')) URL.revokeObjectURL(path)
  // #endif
}
