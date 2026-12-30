<template>
  <div class="login-page">
    <div class="portal-topline">
      <div class="portal-inner"><span class="portal-contact"><el-icon><Phone /></el-icon>急救电话：120</span><span class="portal-contact"><el-icon><Clock /></el-icon>医疗服务时间：周一至周日 8:00-17:30</span><div class="portal-toplinks"><span>医院资讯</span><i></i><span>联系我们</span></div></div>
    </div>
    <header class="portal-navbar">
      <div class="portal-inner nav-inner">
        <a class="portal-brand" href="#"><span class="portal-brand-mark"><el-icon><FirstAidKit /></el-icon></span><strong>云脑医疗</strong><small>YUNNAO MEDICAL</small></a>
        <nav class="portal-nav" aria-label="医院门户导航"><a class="active" href="#">首页</a><a href="#services">智慧诊疗</a><a href="#services">科室导航</a><a href="#news">医院资讯</a><a href="#footer">关于我们</a></nav>
        <div class="portal-actions"><span class="doctor-entry">医生工作站</span><span class="patient-entry">患者入口</span></div>
      </div>
    </header>

    <main>
      <section class="portal-hero" id="login">
        <div class="portal-inner hero-inner">
          <div class="hero-copy">
            <p class="hero-eyebrow">YUNNAO MEDICAL DOCTOR WORKSTATION</p>
            <h1>智慧医疗，<br>让诊疗更高效</h1>
            <h2>云脑医疗医生工作站</h2>
            <p>汇聚医疗信息与临床服务能力，为医务人员提供便捷、智能的一体化工作平台。高效管理诊疗事务，协同守护患者健康。</p>
            <a class="hero-link" href="#services">了解平台服务 <el-icon><ArrowRight /></el-icon></a>
            <div class="hero-stats"><div><strong>智慧</strong><small>数字化诊疗</small></div><i></i><div><strong>高效</strong><small>一体化工作流</small></div><i></i><div><strong>安全</strong><small>医疗数据管理</small></div></div>
          </div>
          <section class="login-card" aria-label="医生登录">
            <div class="login-card-heading"><span class="login-card-icon"><el-icon><FirstAidKit /></el-icon></span><div><h2>{{ activeTab === 'login' ? '医生登录' : '申请医生账号' }}</h2><small>{{ activeTab === 'login' ? 'DOCTOR SIGN IN' : 'ACCOUNT APPLICATION' }}</small></div><el-button v-if="isDev && activeTab === 'login'" link type="primary" style="margin-left:auto" @click="fillDemo">填入演示账号</el-button></div>
            <div class="login-divider"></div>
            <el-tabs v-model="activeTab" class="login-tabs" stretch>
              <el-tab-pane label="医生登录" name="login">
                <el-form ref="loginFormRef" :model="loginForm" :rules="loginRules" class="login-form" label-position="top">
                  <el-form-item label="医生工号" prop="username"><el-input v-model="loginForm.username" placeholder="请输入您的医生工号" size="large" :prefix-icon="User" clearable /></el-form-item>
                  <el-form-item label="登录密码" prop="password"><el-input v-model="loginForm.password" type="password" placeholder="请输入登录密码" size="large" :prefix-icon="Lock" show-password @keyup.enter="handleLogin" /></el-form-item>
                  <el-form-item v-if="!unified" label="所属科室"><el-select v-model="department" class="department-select" placeholder="请选择所属科室" size="large"><el-option v-for="item in departments" :key="item" :label="item" :value="item" /></el-select></el-form-item>
                  <div class="form-meta"><el-checkbox v-model="remember">记住工号</el-checkbox><button type="button" class="forgot-link" @click="ElMessage.info('请联系院内信息部门重置密码')">忘记密码？</button></div>
                  <el-button class="submit-button" type="primary" size="large" :loading="loading" @click="handleLogin">登 录 <el-icon><ArrowRight /></el-icon></el-button>
                </el-form>
              </el-tab-pane>
              <el-tab-pane v-if="!unified" label="账号申请" name="register">
                <el-form ref="registerFormRef" :model="registerForm" :rules="registerRules" class="login-form" label-position="top">
                  <el-form-item label="医生工号" prop="username"><el-input v-model="registerForm.username" placeholder="请设置至少3位工号" size="large" :prefix-icon="User" /></el-form-item>
                  <el-form-item label="登录密码" prop="password"><el-input v-model="registerForm.password" type="password" placeholder="请设置至少6位密码" size="large" :prefix-icon="Lock" show-password /></el-form-item>
                  <el-form-item label="医生姓名"><el-input v-model="registerForm.name" placeholder="请输入真实姓名" size="large" :prefix-icon="Avatar" /></el-form-item>
                  <el-button class="submit-button" type="primary" size="large" :loading="loading" @click="handleRegister">提交账号申请 <el-icon><ArrowRight /></el-icon></el-button>
                </el-form>
              </el-tab-pane>
            </el-tabs>
          </section>
        </div>
      </section>
      <section class="portal-services" id="services"><div><strong>智慧诊疗</strong><span>统一临床工作入口</span></div><div><strong>一体化工作流</strong><span>排班、患者、病历协同</span></div><div><strong>医疗数据管理</strong><span>按权限访问诊疗信息</span></div><div><strong>院内服务</strong><span>工作时间 08:00—17:30</span></div></section>
      <section class="portal-news" id="news"><div class="section-heading"><div><small>INFORMATION CENTER</small><h2>医院资讯</h2></div><p>关注医院动态，掌握医疗前沿，及时了解工作通知。</p></div><div class="news-grid"><article><img src="/images/hospital-notice.jpg" alt="医院公告"><div><h3>医院公告</h3><p>门诊排班及诊疗服务安排</p></div></article><article><img src="/images/medical-news.jpg" alt="医疗资讯"><div><h3>医疗资讯</h3><p>智慧医疗建设与临床协作动态</p></div></article><article><img src="/images/doctor-updates.jpg" alt="医生工作动态"><div><h3>医生工作动态</h3><p>病例讨论与工作站功能更新</p></div></article></div></section>
    </main>
    <footer id="footer"><span>云脑医疗医生工作站</span><span>智慧医疗服务平台</span></footer>
  </div>
</template>
<script setup>
import { clearOnlineDrafts } from '../../utils/onlineDraft'
import { gateway, unified, tokenKey } from '../../api/online'
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowRight, Avatar, Clock, FirstAidKit, Lock, Phone, User } from '@element-plus/icons-vue'
import { doctorLogin, doctorRegister } from '../../api/doctor'
import { useDoctorStore, useRegistrationStore } from '../../stores'
import { useCaseAssistantStore } from '../../stores/caseAssistant'

const isDev = import.meta.env.DEV
const router = useRouter()
const doctorStore = useDoctorStore()
const regStore = useRegistrationStore()

const RESUMABLE_PATH = /^\/(online|outpatient|history|workbench|inventory|case-assistant|inpatient)(?:[/?]|$)/
const activeTab = ref('login'), loading = ref(false), remember = ref(true)
const loginFormRef = ref(), registerFormRef = ref()
const loginForm = reactive({ username: '', password: '' })
const department = ref('心血管内科')
const departments = ['心血管内科', '神经内科', '呼吸内科', '全科门诊']
const registerForm = reactive({ username: '', password: '', name: '' })

const loginRules = {
  username: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
}
const registerRules = {
  username: [{ required: true, message: '请输入账号', trigger: 'blur' }, { min: 3, message: '账号至少3位', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }, { min: 6, message: '密码至少6位', trigger: 'blur' }]
}

function fillDemo() {
  if (import.meta.env.DEV) Object.assign(loginForm, { username: unified ? 'doc_zhang' : 'doctor01', password: '123456' })
}

onMounted(() => {
  if (unified && router.currentRoute.value.query.expired === '1') {
    ElMessage.warning('登录已过期，请重新登录')
    const next = router.currentRoute.value.query.next
    const resume = typeof next === 'string' && RESUMABLE_PATH.test(next)
    router.replace(resume ? { path: '/login', query: { next } } : '/login')
  }
  const saved = localStorage.getItem('doctor_username')
  if (saved) loginForm.username = saved
})

const afterLoginSuccess = async () => {
  // 登录成功后预加载 store 数据，减少工作台白屏时间
  await doctorStore.fetchDoctorInfo()
  regStore.loadTodayRegistrations()
}

const handleLogin = async () => {
  if (!await loginFormRef.value.validate().catch(() => false)) return
  loading.value = true
  try {
    if (unified) {
      const { doctor_token } = await gateway('/auth/doctor/login', { method: 'POST', data: loginForm })
      if (!doctor_token) throw Error('未收到医生登录凭据')
      // 新账号登录时清理上一位医生在病历助手的会话与资料缓存，再写入新令牌。
      useCaseAssistantStore().clearSession()
      clearOnlineDrafts()
      sessionStorage.setItem(tokenKey, doctor_token)
    } else {
      const r = await doctorLogin(loginForm.username, loginForm.password)
      localStorage.setItem('token', r.data)
    }
    if (remember.value) localStorage.setItem('doctor_username', loginForm.username)
    else localStorage.removeItem('doctor_username')
    ElMessage.success('登录成功，欢迎回来')
    if (!unified) await afterLoginSuccess()
    const next = router.currentRoute.value.query.next
    const resume = unified && typeof next === 'string' && RESUMABLE_PATH.test(next)
    router.replace(resume ? next : '/')
  } catch (error) {
    if (unified) ElMessage.error(error.message)
    else throw error
  } finally {
    loading.value = false
  }
}

const handleRegister = async () => {
  if (!await registerFormRef.value.validate().catch(() => false)) return
  loading.value = true
  try {
    const r = await doctorRegister(registerForm.username, registerForm.password, registerForm.name)
    localStorage.setItem('token', r.data)
    ElMessage.success('注册成功，即将进入工作台')
    await afterLoginSuccess()
    router.push('/')
  } finally {
    loading.value = false
  }
}
</script>
<style scoped>
.login-page{min-height:100vh;background:#fff;color:var(--yn-ink);font-family:var(--yn-font-ui)}
.portal-inner{width:min(1180px,calc(100% - 64px));margin:0 auto}.portal-topline{height:38px;background:#287c39;color:rgba(255,255,255,.92);font-size:13px}.portal-topline .portal-inner{height:100%;display:flex;align-items:center;gap:28px}.portal-contact{display:inline-flex;align-items:center;gap:6px}.portal-contact .el-icon{font-size:15px}.portal-toplinks{display:flex;align-items:center;gap:10px;margin-left:auto}.portal-toplinks i{height:14px;border-left:1px solid rgba(255,255,255,.45)}
.portal-navbar{height:82px;background:#fff;border-bottom:1px solid var(--yn-line)}.nav-inner{display:flex;align-items:center;justify-content:space-between;height:100%;gap:28px}.portal-brand{display:flex;align-items:center;gap:10px;color:var(--yn-teal-ink);text-decoration:none;white-space:nowrap}.portal-brand-mark{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:#e9f5eb;color:#319347;font-size:25px;font-weight:800}.portal-brand-mark .el-icon{font-size:24px}.portal-brand strong{font-size:27px;font-weight:700;letter-spacing:1px}.portal-brand small{align-self:flex-end;margin:0 0 7px -4px;color:#9bb2a0;font-size:9px;letter-spacing:1.5px}.portal-nav{display:flex;align-items:center;gap:34px;height:100%;color:#39463e;font-size:16px}.portal-nav a{position:relative;display:flex;align-items:center;height:100%;color:inherit;text-decoration:none}.portal-nav a.active,.portal-nav a:hover{color:#318b43}.portal-nav a.active:after{position:absolute;bottom:17px;left:50%;width:28px;height:2px;background:#318b43;content:'';transform:translateX(-50%)}.portal-actions{display:flex;align-items:center;gap:12px;font-size:14px;white-space:nowrap}.doctor-entry,.patient-entry{padding:10px 18px;border-radius:24px}.doctor-entry{border:1px solid #69ae72;color:#318b43}.patient-entry{background:#4a9e50;color:#fff}
.portal-hero{position:relative;overflow:hidden;min-height:600px;background:linear-gradient(90deg,rgba(247,252,247,.94),rgba(247,252,247,.72)),url('/images/doctor-hero.jpg') center/cover no-repeat}.portal-hero:after{position:absolute;inset:0;background:linear-gradient(90deg,rgba(255,255,255,.55),transparent 65%);content:'';pointer-events:none}.hero-inner{position:relative;z-index:1;display:grid;grid-template-columns:minmax(0,1fr) 420px;align-items:center;gap:80px;min-height:600px;padding:60px 0}.hero-copy{max-width:620px;padding-left:30px}.hero-eyebrow{margin:0 0 24px;color:#4e9b59;font-size:12px;letter-spacing:2.5px}.hero-copy h1{margin:0;color:#327c3b;font-size:clamp(42px,5vw,64px);font-weight:700;line-height:1.25;letter-spacing:2px}.hero-copy h2{margin:22px 0 10px;color:#3e8f49;font-size:26px;font-weight:500}.hero-copy>p:not(.hero-eyebrow){max-width:560px;margin:0;color:#617468;font-size:17px;line-height:1.9}.hero-link{display:inline-flex;align-items:center;gap:20px;margin-top:28px;padding:12px 24px;border-radius:24px;background:#4b9f51;color:#fff;font-size:15px;font-weight:600;text-decoration:none}.hero-stats{display:flex;align-items:center;gap:24px;margin-top:48px;color:#3d8245}.hero-stats div{display:flex;flex-direction:column;gap:5px}.hero-stats strong{font-size:19px}.hero-stats small{color:#829687;font-size:12px}.hero-stats i{height:30px;border-left:1px solid #b6d1b9}
.login-card{width:100%;padding:28px 30px 22px;border:1px solid #d9e6db;border-radius:10px;background:rgba(255,255,255,.97);box-shadow:0 18px 45px rgba(42,101,49,.14);color:var(--yn-ink)}.login-card-heading{display:flex;align-items:center;gap:13px}.login-card-icon{display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:#e9f5eb;color:#4a9e50;font-size:24px}.login-card-icon .el-icon{font-size:24px}.login-card-heading h2{margin:0;color:#318b43;font-size:23px;font-weight:600}.login-card-heading small{display:block;margin-top:4px;color:#91ad96;font-size:10px;letter-spacing:1.5px}.login-divider{height:1px;margin:22px 0 18px;background:#e8eee9}.login-tabs :deep(.el-tabs__header){margin-bottom:22px}.login-tabs :deep(.el-tabs__item){height:42px;color:#7b887e;font-size:15px}.login-tabs :deep(.el-tabs__item.is-active){color:#318b43}.login-tabs :deep(.el-tabs__active-bar){height:2px;background:#4a9e50}.login-form :deep(.el-form-item){margin-bottom:17px}.login-form :deep(.el-form-item__label){padding-bottom:7px;color:#53645a;font-size:14px}.login-form :deep(.el-input__wrapper),.department-select :deep(.el-select__wrapper){min-height:45px;border-radius:4px;box-shadow:inset 0 0 0 1px #d5e1d7}.department-select{width:100%}.login-form :deep(.el-input__inner){font-size:14px}.form-meta{display:flex;align-items:center;justify-content:space-between;margin:2px 0 18px;color:#7b887e;font-size:13px}.form-meta :deep(.el-checkbox__label){font-size:13px}.forgot-link{padding:0;border:0;background:none;color:#4d9b57;font-size:13px;cursor:pointer}.submit-button{width:100%;height:46px;border:0;border-radius:24px;background:#4a9f50;font-size:15px;font-weight:600;letter-spacing:3px}.submit-button:hover{background:#388b42}
.portal-services{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));width:min(1180px,calc(100% - 64px));margin:-1px auto 0;border:1px solid var(--yn-line);background:#fff}.portal-services div{padding:22px;border-right:1px solid var(--yn-line)}.portal-services div:last-child{border-right:0}.portal-services strong,.portal-services span{display:block}.portal-services strong{color:#3f8749;font-size:15px}.portal-services span{margin-top:6px;color:#87958b;font-size:12px}.portal-news{width:min(1180px,calc(100% - 64px));margin:62px auto 70px}.section-heading{display:flex;align-items:flex-end;justify-content:space-between;margin-bottom:22px}.section-heading small{color:#83ad89;letter-spacing:2px}.section-heading h2{margin:5px 0 0;color:#334438;font-size:28px;font-weight:600}.section-heading p{margin:0;color:#96a49a;font-size:13px}.news-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.news-grid article{overflow:hidden;border:1px solid var(--yn-line);background:#fff}.news-grid img{display:block;width:100%;height:150px;object-fit:cover}.news-grid article div{padding:16px 18px}.news-grid h3{margin:0;color:#334438;font-size:19px;font-weight:500}.news-grid p{margin:7px 0 0;color:#87958b;font-size:13px}footer{display:flex;justify-content:center;gap:24px;padding:18px;text-align:center;border-top:1px solid var(--yn-line);color:#87958b;font-size:12px}
@media(max-width:1000px){.portal-nav{gap:16px}.portal-actions{display:none}.hero-inner{grid-template-columns:minmax(0,1fr) 390px;gap:32px}.hero-copy{padding-left:0}.portal-inner{width:min(100% - 36px,1180px)}}
@media(max-width:760px){.portal-topline{height:auto;padding:8px 0}.portal-topline .portal-inner{flex-wrap:wrap;gap:6px 15px;font-size:11px}.portal-toplinks{margin-left:0}.portal-navbar{height:auto}.nav-inner{flex-wrap:wrap;padding:14px 0 0}.portal-brand strong{font-size:22px}.portal-brand small{display:none}.portal-nav{order:3;width:100%;height:46px;gap:20px;overflow-x:auto;font-size:14px}.portal-nav a.active:after{bottom:5px}.portal-hero{min-height:auto}.hero-inner{display:flex;flex-direction:column;align-items:stretch;gap:30px;min-height:auto;padding:40px 0}.hero-copy{padding:0}.hero-copy h1{font-size:40px}.hero-copy h2{font-size:22px}.hero-copy>p:not(.hero-eyebrow){font-size:15px}.login-card{max-width:none}.portal-services{grid-template-columns:repeat(2,1fr)}.portal-services div:nth-child(2){border-right:0}.portal-services div:nth-child(-n+2){border-bottom:1px solid var(--yn-line)}.portal-news{margin-top:40px}.section-heading{display:block}.section-heading p{margin-top:8px}.news-grid{grid-template-columns:1fr}.portal-inner,.portal-services,.portal-news{width:calc(100% - 32px)}}
/* 登录页沿用门户布局，颜色收敛到白底和医院深绿色。 */
.login-page .portal-hero { background:linear-gradient(90deg,rgba(255,255,255,.96),rgba(255,255,255,.80)),url('/images/doctor-hero.jpg') center/cover no-repeat; }
.login-page .portal-hero:after { background:linear-gradient(90deg,rgba(255,255,255,.38),transparent 65%); }
.login-page .portal-brand-mark,.login-page .login-card-icon { border-radius:3px; background:#fff; border:1px solid #a9c6ae; color:#287c39; }
.login-page .portal-actions .doctor-entry,.login-page .portal-actions .patient-entry,.login-page .hero-link,.login-page .submit-button { border-radius:3px; }
.login-page .login-card { border-radius:3px; box-shadow:0 8px 24px rgba(0,73,41,.08); }

</style>



