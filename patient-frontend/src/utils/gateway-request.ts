import { API_BASE_URL, requestGateway } from '@/utils/request'
import { USE_UNIFIED_GATEWAY, PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
export const GATEWAY_BASE_URL = import.meta.env.VITE_EXAM_API_BASE_URL || API_BASE_URL
export function gatewayRequest<T>(path: string, method: 'GET'|'POST'|'PUT' = 'GET', data?: Record<string,unknown>, operationId?: string, auth = true): Promise<T> {
  if (USE_UNIFIED_GATEWAY) return requestGateway<T>({ url: path, method, data, auth, requestId: method === 'GET' ? undefined : operationId || 'patient-' + Date.now() + '-' + Math.random().toString(36).slice(2) })
  return new Promise((resolve,reject)=>{
    const header: Record<string,string>={'Content-Type':'application/json'}
    const token=uni.getStorageSync(PATIENT_TOKEN_KEY)
    if(auth && token) header.Authorization=`Bearer ${token}`
    if(method!=='GET') header['X-Request-ID']=operationId || 'patient-'+Date.now()+'-'+Math.random().toString(36).slice(2)
    uni.request({url:GATEWAY_BASE_URL+path,method,data,header,success(response){
      const body=response.data as {code:number;msg:string;data:T}
      if(response.statusCode>=200 && response.statusCode<300 && body?.code===0) return resolve(body.data)
      if(response.statusCode===401){if(auth) uni.removeStorageSync(PATIENT_TOKEN_KEY); return reject(new Error(auth?'登录已过期，请重新登录':body?.msg || '账号或密码不正确'))}
      reject(new Error(body?.msg || '服务暂时不可用，请稍后重试'))
    },fail:()=>reject(new Error('无法连接网关，请检查服务地址'))})
  })
}
