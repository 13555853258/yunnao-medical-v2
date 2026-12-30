<template>

  <view class="page-shell"><view class="app-container teammate-app" :class="{ 'home-active': view==='home', 'ai-active': view==='ai', 'doctor-active': view==='doctor' }">
    <template v-if="view === 'home'">
      <view class="hero-header"><image class="hero-header-image" src="/static/teammate/R.jpg" mode="aspectFill" /><view class="hero-header-mask"></view><view class="hero-header-inner">
        <view class="status-bar" aria-hidden="true"></view>
        <view class="search-row"><view class="location"><image class="icon-svg" src="/static/teammate/icons/line-icon-001.svg" mode="aspectFit" />云脑医院<image class="icon-svg location-arrow" src="/static/teammate/icons/line-icon-016.svg" mode="aspectFit" /></view><view class="search-box"><input v-model="homeSearchText" placeholder="搜索医生、科室、疾病或服务" confirm-type="search" @confirm="submitHomeSearch"/><button aria-label="搜索" @tap="submitHomeSearch"><image class="icon-svg" src="/static/teammate/icons/line-icon-002.svg" mode="aspectFit" /></button></view><button class="message-btn" @tap="showToast('暂无新消息')"><image class="icon-svg" src="/static/teammate/icons/line-icon-003.svg" mode="aspectFit" /><text class="message-dot"></text></button></view>
        <view class="hero-title-box"><view class="hero-copy"><view class="html-p">云脑医疗，您身边的健康管家</view><view class="html-h1">健康服务<br/>从这里开始</view><text>便捷就医，让关怀触手可及</text></view></view>
      </view></view>
      <view class="main-content">
        <view v-if="homeServiceResults.length" class="quick-section">
          <view class="section-heading">
            <view class="html-h2">服务搜索结果</view>
            <button class="search-clear" @tap="homeSearchText = ''">清除</button>
          </view>
          <button v-for="service in homeServiceResults" :key="service.name" class="service-result" @tap="openFeature(service.name)">
            <text>{{ service.name }}</text>
            <text class="service-result-description">{{ service.desc }}</text>
          </button>
        </view>
        <template v-else>
        <PatientVisitGuidance v-if="consultInboxVisible && USE_UNIFIED_GATEWAY" @visit-change="currentVisit = $event" />
        <ConsultInbox v-if="consultInboxVisible" :visit="currentVisit" />
        <view class="core-services">
          <view class="section-heading"><view class="html-h2">核心服务</view></view>
          <view class="core-grid">
            <button class="core-card mint" @tap="openFeature('在线就诊')"><view class="core-content"><view class="core-card-top"><text class="core-label">专业医生在线服务</text><image class="icon-svg round-arrow" src="/static/icons/portal/arrow-up-right.svg" mode="aspectFit" aria-hidden="true" /></view><view class="html-h3">在线就诊</view><view class="html-p">在线咨询医生</view><view class="card-bottom-link">立即咨询<image class="icon-svg link-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view></button>
            <button class="core-card aqua" @tap="openFeature('AI 导诊')"><view class="core-content"><view class="core-card-top"><text class="core-label">智能分诊与就医建议</text><image class="icon-svg round-arrow" src="/static/icons/portal/arrow-up-right.svg" mode="aspectFit" aria-hidden="true" /></view><view class="html-h3">AI 导诊</view><view class="html-p">描述症状，获取就诊建议</view><view class="card-bottom-link">开始导诊<image class="icon-svg link-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view></view></button>
          </view>
        </view>
        <view class="quick-section"><view class="section-heading"><view class="html-h2">便捷服务</view></view><view class="quick-grid">
          <button v-for="service in quickServices" :key="service.name" class="quick-item" @tap="openFeature(service.name)">
            <view class="quick-icon" aria-hidden="true">
              <image v-if="service.icon" class="icon-svg" :src="service.icon" mode="aspectFit" />
            </view>
            <view class="html-strong">{{ service.name }}</view>
          </button>
          <button class="quick-item" @tap="openPostVisitFeedback">
            <view class="quick-icon" aria-hidden="true"><image class="icon-svg" src="/static/icons/portal/feedback.svg" mode="aspectFit" /></view>
            <view class="html-strong">就诊后反馈</view>
          </button>
        </view></view>
        <view v-if="feedbackExpanded" class="post-visit-feedback">
          <view class="section-heading"><view class="html-h2">就诊后反馈</view></view>
          <view v-if="feedbackCandidates.length" class="feedback-context">
            <view class="feedback-context-main"><text>{{ feedbackCandidates[0].doctorName }}</text><text class="feedback-dept">{{ feedbackCandidates[0].department }}</text></view>
            <text class="feedback-time">{{ feedbackCandidates[0].date }} {{ feedbackCandidates[0].timeSlot }}</text>
          </view>
          <text v-if="!feedbackCandidates.length" class="feedback-empty">完成一次就诊后，可以在这里评价导诊推荐是否合适。</text>
          <template v-else>
          <text class="feedback-question">这次导诊推荐的科室合适吗？</text>
          <view class="feedback-options">
            <button class="feedback-option" :class="{ active: feedbackChoice === true }"
              :disabled="feedbackBusy" @tap="feedbackChoice = true">合适</button>
            <button class="feedback-option" :class="{ active: feedbackChoice === false }"
              :disabled="feedbackBusy" @tap="feedbackChoice = false">不合适</button>
          </view>
          <textarea v-model="feedbackReason" class="feedback-reason" auto-height :maxlength="300"
            placeholder="补充原因（选填）" :disabled="feedbackBusy" />
          <button class="feedback-submit" :loading="feedbackBusy"
            :disabled="feedbackBusy || feedbackChoice === null" @tap="submitPostVisitFeedback">提交反馈</button>
          <text v-if="feedbackError" class="feedback-error" role="alert">{{ feedbackError }}</text>
          </template>
        </view>
        </template>
      </view>
      <view class="bottom-nav">
        <button class="active" @tap="goHome"><image class="icon-svg" src="/static/teammate/icons/line-icon-010.svg" mode="aspectFit" /><text>首页</text></button>
        <button @tap="openFeature('门诊/问诊病历')"><image class="icon-svg" src="/static/teammate/icons/line-icon-012.svg" mode="aspectFit" /><text>门诊/问诊病历</text></button>
        <button @tap="openFeature('个人中心')"><image class="icon-svg" src="/static/teammate/icons/line-icon-013.svg" mode="aspectFit" /><text>我的</text></button>
      </view>
    </template>

    <template v-else>
      <view class="subpage-header" :class="{ 'ai-subpage-header': view==='ai' }" :style="subpageHeaderStyle">
        <view class="subpage-status-spacer" :style="subpageStatusStyle"></view>
        <view class="subpage-nav-row" :style="subpageNavStyle">
          <button class="back-button" @tap="back" aria-label="返回"><image class="icon-svg back-arrow" src="/static/teammate/icons/line-icon-014.svg" mode="aspectFit" /></button>
          <view class="html-strong">{{ view==='departments' ? '预约挂号' : view==='ai' ? 'AI 导诊' : '医生主页' }}</view>
          <text class="header-placeholder"></text>
        </view>
      </view>

      <view v-if="view==='departments'" class="subpage-body departments-page">
        <view class="page-search"><image class="icon-svg" src="/static/teammate/icons/line-icon-015.svg" mode="aspectFit" /><input v-model="searchText" placeholder="搜索医生或科室" /></view>
        <view class="department-layout">
          <view class="category-list"><button v-for="category in categories" :key="category" :class="{active:selectedCategory===category}" @tap="selectCategory(category)"><text class="category-label">{{ category }}</text></button></view>
          <view class="department-list"><view class="department-hint">选择科室，查看对应医生</view>
            <view v-for="dept in visibleDepartments" :key="dept.name" class="department-group">
              <button class="department-row" :class="{expanded:expandedDepartment===dept.name}" @tap="toggleDepartment(dept)"><text>{{ dept.name }}</text><image class="icon-svg" src="/static/teammate/icons/line-icon-016.svg" mode="aspectFit" :class="{rotated:expandedDepartment===dept.name}" /></button>
              <view v-if="expandedDepartment===dept.name" class="doctor-list-inline">
                <button v-for="doctor in dept.doctors" :key="doctor.id" class="doctor-mini" @tap="openDoctor(doctor)">
                  <view class="doctor-avatar small">
                    <image v-if="doctor.avatar" :src="doctor.avatar"  mode="aspectFill" />
                    <image class="icon-svg" src="/static/teammate/icons/line-icon-017.svg" mode="aspectFit" v-else />
                  </view>
                  <view class="doctor-mini-info"><view class="html-strong">{{ doctor.name }} <text class="html-small">{{ doctor.title }}</text></view><text class="html-em">{{ doctor.specialty }}</text></view>
                  <image class="icon-svg mini-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
                </button>
              </view>
            </view>
            <view v-if="!visibleDepartments.length" class="empty-state">没有找到相关科室或医生</view>
          </view>
        </view>
      </view>

      <!-- ================= AI 导诊 ================= -->
      <view v-else-if="view==='ai'" class="subpage-body ai-guide-page" :style="aiGuidePageStyle">
        <scroll-view class="ai-chat-history" scroll-y :scroll-into-view="aiScrollAnchor">
          <view v-for="(message, index) in aiMessages" :key="index" class="ai-message" :class="message.role">
            <text class="ai-message-role">{{ message.role === 'patient' ? '你' : '导诊助手' }}</text>
            <text selectable class="ai-message-copy">{{ message.text }}</text>
          </view>

          <view v-if="aiError" class="ai-error" role="alert">
            <text>{{ aiError }}</text>
            <button :disabled="aiBusy || !symptomText.trim()" @tap="startAiGuide">重新发送</button>
            <button class="ai-error-manual" @tap="goDepartments">改用手动挂号</button>
          </view>

          <view v-if="aiStep==='result'" class="ai-result-content">
            <view v-if="aiSymptomSummary" class="ai-result-head">
              <view class="ai-result-label">本次症状与补充信息</view>
              <view class="ai-result-symptom">{{ aiSymptomSummary }}</view>
            </view>

            <view v-if="aiReply?.state==='URGENT'" class="ai-urgent-card" role="alert">
              <view class="ai-urgent-title">请优先寻求线下急救</view>
              <view class="ai-urgent-copy">线上导诊不能处理紧急情况。如相关症状正在发生或情况严重，请立即拨打 120 或前往最近的急诊，不要等待线上回复。</view>
              <button class="ai-restart-btn" @tap="startAiPage">重新开始导诊</button>
            </view>

            <template v-else>
              <view v-if="aiResult.dept" class="ai-recommend-dept">
                <text>推荐挂号科室：</text>
                <view class="html-strong">{{ aiResult.dept }}</view>
              </view>

              <view v-if="aiReply?.state==='NO_SLOTS'" class="ai-no-slots">
                当前没有匹配到可预约号源。你可以在下方补充其他就诊日期重新查询，或选择手动挂号。
                <button @tap="goDepartments">手动挂号</button>
              </view>

              <view v-if="aiReply?.state==='SELECT_SLOT'" class="ai-doctor-block">
                <view class="ai-block-title">可预约医生与时段</view>
                <view v-for="doctor in aiResult.doctors" :key="doctor.id" class="ai-doctor-card">
                  <view class="ai-doctor-top">
                    <view class="doctor-avatar medium">
                      <image v-if="doctor.avatar" :src="doctor.avatar" mode="aspectFill" />
                      <image class="icon-svg" src="/static/teammate/icons/line-icon-018.svg" mode="aspectFit" v-else />
                    </view>
                    <view class="ai-doctor-info">
                      <view class="html-strong">{{ doctor.name }} <text class="html-small">{{ doctor.title }}</text></view>
                      <view v-if="doctor.specialty" class="html-p">擅长：{{ doctor.specialty }}</view>
                    </view>
                  </view>
                  <view class="ai-slot-summary">
                    <view v-for="slot in doctor.triageSlots" :key="slot.slotId" class="ai-slot-row">
                      <view class="ai-slot-when"><text>{{ slot.date }}</text><text class="ai-slot-time">{{ slot.timeSlot }}</text></view><text>剩余 {{ slot.remaining }} 个号源</text>
                    </view>
                  </view>
                  <view class="ai-doctor-bottom">
                    <text v-if="doctor.introduction" class="ai-doctor-intro">{{ doctor.introduction }}</text>
                    <button class="ai-book-btn" @tap="bookDoctor(doctor)">选择时段</button>
                  </view>
                </view>
                <view v-if="!aiResult.doctors.length" class="empty-state">暂未查到可预约医生</view>
                <view class="ai-result-note">以下为当前查询到的号源。你可以在下方补充日期继续查询，或手动挂号查看其他医生。</view>
                <button class="ai-manual-btn" @tap="goDepartments">手动挂号</button>
              </view>
              <button class="ai-restart-btn" @tap="startAiPage">重新开始导诊</button>
            </template>
          </view>

          <view class="ai-tip html-p">导诊结果仅供参考，不替代医生面诊。</view>
          <view :id="aiScrollAnchor" class="ai-chat-tail"></view>
        </scroll-view>

        <view v-if="aiReply?.state!=='URGENT'" class="ai-chat-composer">
          <textarea
            v-model="symptomText"
            class="ai-composer-input"
            auto-height
            :maxlength="800"
            :disabled="aiBusy"
            :placeholder="aiReply?.state==='ASKING' ? '请回答导诊助手的问题' : '描述症状、持续时间，或补充就诊日期'"
          />
          <button class="ai-send-btn" :disabled="aiBusy || !symptomText.trim()" @tap="startAiGuide">
            <text class="ai-send-label">{{ aiBusy ? '正在发送' : aiMessages.some(message => message.role==='patient') ? '发送' : '开始导诊' }}</text>
          </button>
        </view>
      </view>

      <!-- 医生主页（含预约） -->
      <view v-else class="subpage-body doctor-page">
        <view class="doctor-profile-card">
          <view class="profile-top">
            <view class="doctor-avatar large">
              <image v-if="selectedDoctor?.avatar" :src="selectedDoctor.avatar"  mode="aspectFill" />
              <image class="icon-svg" src="/static/teammate/icons/line-icon-020.svg" mode="aspectFit" v-else />
            </view>
            <view class="profile-name"><view class="html-h2">{{ selectedDoctor?.name }}</view><text>{{ selectedDoctor?.title }}</text><view class="html-p">{{ selectedDoctor?.hospital }}</view></view>
          </view>
          <view class="profile-divider"></view>
          <view class="profile-detail"><view class="html-strong">擅长领域</view><view class="html-p">{{ selectedDoctor?.specialty }}</view></view>
          <view class="profile-detail"><view class="html-strong">医生简介</view><view class="html-p">{{ selectedDoctor?.intro }}</view></view>
        </view>

        <view class="booking-inline">
          <view class="update-note">号源信息以页面实时展示为准</view>
          <view class="date-strip">
            <button v-for="(date,i) in dateOptions" :key="date.full" :class="{selected:selectedDate===i}" @tap="selectedDate=i">
              <text class="html-small">{{ date.week }}</text><view class="html-strong">{{ date.date }}</view><text class="html-em">{{ dateStatus(i) }}</text>
            </button>
          </view>
          <view class="booking-filters">
            <button v-for="filter in ['全部时段','上午','下午']" :key="filter" :class="{active:selectedTime===filter}" @tap="selectedTime=filter">{{ filter }}<image v-if="filter!=='全部时段'" class="icon-svg filter-arrow" src="/static/teammate/icons/line-icon-016.svg" mode="aspectFit" aria-hidden="true" /></button>
          </view>
          <view class="booking-notice">请选择有号日期及就诊时段，提交后生成预约记录。</view>
          <view class="slot-list">
            <view class="slot-list-title"><view class="html-strong"><text>{{ selectedDoctor?.dept }}</text><text class="slot-dept-label">预约号源</text></view><text>{{ dateOptions[selectedDate]?.date }} {{ dateOptions[selectedDate]?.week }}</text></view>
            <view v-for="slot in filteredSlots" :key="slot.date+slot.period" class="slot-card">
              <view class="slot-main"><view class="html-strong">{{ slot.period }}门诊</view><text class="slot-remaining">{{ slot.left>0 ? `剩余 ${slot.left} 个号源` : '暂时约满' }}</text></view>
              <view v-if="selectedDoctor?.fee != null" class="slot-price">￥{{ selectedDoctor.fee }}</view>
              <button :disabled="slot.left===0" @tap="openBookingConfirmation(slot)">{{ slot.left>0 ? '立即预约' : '已约满' }}</button>
            </view>
            <view v-if="!filteredSlots.length" class="empty-state">该日期暂无此时段号源，请选择其他日期。</view>
          </view>
          <view class="booking-footnote html-p">温馨提示：号源和预约结果以当前医院系统为准。</view>
        </view>
      </view>

      <view v-if="view==='departments'" class="subpage-footer"><text>云脑医疗</text></view>
    </template>

    <view v-if="showBookingConfirm" class="modal-mask" @tap.self="showBookingConfirm=false"><view class="booking-modal"><view class="modal-handle"></view><view class="html-h3">确认预约信息</view><view class="modal-subtitle html-p">请核对本次挂号信息</view><view class="confirm-row"><text>就诊医生</text><view class="html-strong confirm-pair"><text>{{ selectedDoctor?.name }}</text><text>{{ selectedDoctor?.title }}</text></view></view><view class="confirm-row"><text>就诊科室</text><view class="html-strong">{{ selectedDoctor?.dept }}</view></view><view class="confirm-row"><text>就诊日期与时段</text><view class="html-strong confirm-pair"><text>{{ selectedSlot?.date }}</text><text>{{ selectedSlot?.timeSlot }}</text></view></view><view class="confirm-row"><text>挂号费用</text><view class="fee-text html-strong">{{ selectedDoctor?.fee == null ? "暂未提供" : "￥" + selectedDoctor.fee }}</view></view><view class="modal-actions"><button class="cancel-button" @tap="showBookingConfirm=false">再看看</button><button class="confirm-button" :disabled="bookingSubmitting" @tap="confirmBooking">{{ bookingSubmitting ? '提交中…' : '确认预约' }}</button></view></view></view>
    <view v-if="bookingDone" class="success-mask"><view class="success-card"><view class="success-check"><image class="icon-svg" src="/static/icons/portal/check.svg" mode="aspectFit" aria-hidden="true" /></view><view class="html-h3">预约提交成功</view><view class="html-p">已为您生成挂号记录</view><button @tap="bookingDone=false;view='home'">返回首页</button><button class="view-record" @tap="viewBookingRecord">完成</button></view></view>
    <transition name="toast"><view v-if="toast" class="toast">{{ toast }}</view></transition>
  </view></view>

</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import ConsultInbox from '@/components/ConsultInbox.vue'
import PatientVisitGuidance from '@/components/PatientVisitGuidance.vue'
import type { VisitAppointment } from '@/api/patient-visit-guidance'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { useTeammatePatientUi } from './teammate-patient-ui'

const consultInboxVisible = ref(false)
const currentVisit = ref<VisitAppointment>()
onShow(() => { consultInboxVisible.value = true })
onHide(() => { consultInboxVisible.value = false; currentVisit.value = undefined })

const systemInfo = uni.getSystemInfoSync() as {
  statusBarHeight?: number
  safeAreaInsets?: { top?: number }
}
const menuButton = typeof uni.getMenuButtonBoundingClientRect === 'function'
  ? uni.getMenuButtonBoundingClientRect()
  : undefined
const topSafeInset = Math.max(
  systemInfo.safeAreaInsets?.top || 0,
  systemInfo.statusBarHeight || menuButton?.top || 44,
)
const menuGap = Math.max(0, (menuButton?.top || topSafeInset + 6) - topSafeInset)
const subpageNavigationHeight = Math.max(58, (menuButton?.height || 32) + menuGap * 2)
const fullSubpageHeaderHeight = topSafeInset + subpageNavigationHeight
const subpageHeaderStyle = {
  height: `${fullSubpageHeaderHeight}px`,
}
const subpageStatusStyle = { height: `${topSafeInset}px` }
const subpageNavStyle = { height: `${subpageNavigationHeight}px` }
const aiGuidePageStyle = {
  height: `calc(100vh - ${fullSubpageHeaderHeight}px)`,
  minHeight: `calc(100vh - ${fullSubpageHeaderHeight}px)`,
}

const {
  view, homeSearchText, homeServiceResults, searchText, toast, selectedCategory, expandedDepartment, loading, selectedDoctor,
  selectedDate, selectedTime, selectedSlot, showBookingConfirm, bookingDone, bookingSubmitting, bookingRecord,
  feedbackCandidates, feedbackChoice, feedbackReason, feedbackBusy, feedbackError, feedbackExpanded, openPostVisitFeedback, submitPostVisitFeedback,
  symptomText, aiStep, aiBusy, aiError, aiMessages, aiReply, aiResult, aiSymptomSummary, aiScrollAnchor,
  categories, visibleDepartments, dateOptions, quickServices,
  filteredSlots, showToast, goDepartments, openFeature, openDoctor,
  startAiGuide, startAiPage, bookDoctor, toggleDepartment, dateStatus, openBookingConfirmation, confirmBooking,
  selectCategory, goHome, submitHomeSearch, back, viewBookingRecord,
} = useTeammatePatientUi()
</script>

<style scoped src="./teammate-style.css"></style>
