import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { gatewayRequest, GATEWAY_BASE_URL } from '@/utils/gateway-request'
import type { Patient } from '@/types/api'
interface Contact { display_name:string;phone:string;avatar_media_id:string }
interface Login { patient_token:string;patient_id:string;username?:string;is_initialized:boolean }
async function authenticate(path:string,data:Record<string,unknown>){
  const login=await gatewayRequest<Login>(path,'POST',data,undefined,false)
  uni.setStorageSync('gateway_patient_id',login.patient_id)
  uni.setStorageSync('gateway_patient_username',login.username || '')
  return {token:login.patient_token,patientId:login.patient_id,name:login.username || '',needCompleteInfo:!login.is_initialized}
}
export const gatewayAccountLogin=(account:string,password:string)=>authenticate('/v1/auth/patient/login',{username:account,password})
export const gatewayWxLogin=(code:string)=>authenticate('/v1/auth/patient/wechat',{code})
async function contact(){return (await gatewayRequest<{profile:Contact}>('/v1/ai-triage/profile')).profile}
function avatarFile(id:string):Promise<string>{
  if(!id) return Promise.resolve('')
  return new Promise((resolve)=>{uni.downloadFile({url:GATEWAY_BASE_URL+'/v1/media/images/'+encodeURIComponent(id),header:{Authorization:'Bearer '+uni.getStorageSync(PATIENT_TOKEN_KEY)},success:r=>resolve(r.statusCode===200?r.tempFilePath:''),fail:()=>resolve('')})})
}
export async function gatewayPatientInfo():Promise<Patient>{
  const [profile,identity]=await Promise.all([contact(),gatewayRequest<{profile:{patient_id:string}}>('/v1/records/profile')])
  if(!identity.profile.patient_id) throw new Error('患者资料缺少身份，请联系服务人员')
  return {id:identity.profile.patient_id,name:profile.display_name || uni.getStorageSync('gateway_patient_username') || '',phone:profile.phone,avatar:await avatarFile(profile.avatar_media_id)}
}
export async function gatewayUpdatePatient(data:Partial<Patient>):Promise<string>{
  const old=await contact()
  await gatewayRequest('/v1/ai-triage/profile','PUT',{display_name:data.name??old.display_name,phone:data.phone??old.phone,avatar_media_id:data.avatar?.startsWith('IMG_')?data.avatar:old.avatar_media_id})
  return '保存成功'
}
export function gatewayUploadAvatar(filePath:string):Promise<string>{
  return new Promise((resolve,reject)=>{uni.uploadFile({url:GATEWAY_BASE_URL+'/v1/media/images',filePath,name:'file',header:{Authorization:'Bearer '+uni.getStorageSync(PATIENT_TOKEN_KEY)},success:r=>{
    try{const body=JSON.parse(r.data); if(r.statusCode>=200 && r.statusCode<300 && body.code===0 && body.data?.media_id)resolve(body.data.media_id);else reject(new Error(body.msg || '头像上传失败'))}catch{reject(new Error('头像上传响应异常'))}
  },fail:()=>reject(new Error('头像上传失败，请重试'))})})
}
