<template><view>正在打开导航…</view></template>
<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
onLoad(()=>uni.redirectTo({url:'/pages/exam-journey/index?mode=normal'}))
</script>
