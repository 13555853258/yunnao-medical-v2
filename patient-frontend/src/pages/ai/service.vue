<template>
  <view class="page">
    <view v-for="item in topics" :key="item.title" class="topic">
      <text class="title">{{ item.title }}</text>
      <text class="answer">{{ item.answer }}</text>
      <button v-if="item.url" class="action" @tap="open(item.url)">{{ item.link }}</button>
    </view>
  </view>
</template>

<script setup lang="ts">
const topics = [
  { title: '怎么挂号？', answer: '可以按科室选医生，查看出诊日期和余号后预约。需要科室建议时，从首页进入 AI 导诊。', url: '/pages/doctors/list', link: '预约挂号' },
  { title: '在哪里看预约或取消？', answer: '打开挂号记录，点进预约详情。待就诊的预约可以取消。', url: '/pages/registrations/list', link: '挂号记录' },
  { title: '处方开出后怎么取药？', answer: '先在我的处方查看发药状态，线下取药按院内药房窗口指引办理。已发药的处方可以查看用药指导。', url: '/pages/prescriptions/list', link: '我的处方' },
  { title: '在哪里查检查报告？', answer: '检验科出结果后，在检查报告列表打开对应报告。报告详情里提供通俗解读入口。', url: '/pages/reports/list', link: '检查报告' },
  { title: '如何缴费？', answer: '当前演示系统支持在线预约。线下就诊费用请按医院收费窗口或自助设备的指引办理。' },
]
function open(url: string) {
  uni.navigateTo({ url })
}
</script>

<style scoped>
.page{max-width:760px;margin:0 auto;padding:28rpx;color:var(--yn-teal-ink);background:var(--yn-canvas)}
.topic{padding:26rpx;margin-bottom:18rpx;border-radius:22rpx;background:var(--yn-paper);border:1px solid var(--yn-teal-border)}
.title,.answer{display:block}.title{font-size:30rpx;font-weight:750}.answer{margin-top:12rpx;color:var(--yn-teal-text);font-size:25rpx;line-height:1.65}
.action{margin-top:18rpx;border-radius:15rpx;background:var(--yn-neutral);color:var(--yn-teal-ink);font-size:24rpx}
</style>
