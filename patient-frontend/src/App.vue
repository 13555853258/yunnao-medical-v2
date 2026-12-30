<script setup lang="ts">
import { onLaunch, onShow, onHide } from "@dcloudio/uni-app";

onLaunch(() => {
  console.log("云脑诊疗患者端启动");
});
onShow(() => {
  console.log("App Show");
});
onHide(() => {
  console.log("App Hide");
});
</script>
<style>
@import "../../frontend-theme/tokens.css";

page {
  --patient-primary: #477F6B;
  --patient-primary-dark: #356554;
  --patient-page: #FFFFFF;
  --patient-ink: #202621;
  --patient-muted: #4D5751;
  --patient-line: #D5DAD6;
  --yn-canvas: #FFFFFF;
  --yn-paper: #FFFFFF;
  --yn-ink: #202621;
  --yn-muted: #4D5751;
  --yn-subtle: #68716C;
  --yn-line: #D5DAD6;
  --yn-rail: #E7EBE8;
  --yn-neutral: #F1F3F1;
  --yn-hover: #F7F8F7;
  --yn-teal-light: #E6F2EB;
  --yn-teal: #D4E9DC;
  --yn-teal-strong: #ADD3BB;
  --yn-teal-border: #B7C9BE;
  --yn-teal-mark: #477F6B;
  --yn-teal-ink: #202621;
  --yn-teal-text: #477F6B;
  --yn-focus: #477F6B;
  --yn-accent: #477F6B;
  --yn-accent-hover: #356554;
  --yn-accent-ink: #FFFFFF;
  --yn-radius-card: 8px;
  --yn-radius-dialog: 8px;
  --yn-edge: inset 0 0 0 1px var(--yn-line);
  --yn-floating-shadow: 0 4px 14px rgba(28, 52, 39, .07);
  --yn-overlay: rgba(18, 32, 24, .48);
  display: block;
  width: 100%;
  box-sizing: border-box;
  min-height: 100%;
  color: var(--yn-ink);
  background: var(--yn-canvas);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
}

/* Keep text and its chevron together inside the H5 navigator's link. */
.navigator-inline { display: inline-flex; align-items: center; gap: 6rpx; max-width: 100%; vertical-align: middle; }
.navigator-inline > text { min-width: 0; }
.navigator-inline > image { flex: none; }
button::after { border: 0; }
.avatar-symbol { display: block; width: 60%; height: 60%; }
.safe-bottom { padding-bottom: calc(32rpx + env(safe-area-inset-bottom)); }

/* The H5 runtime renders native-looking overlays outside page components. */
/* #ifdef H5 */
body .uni-modal {
  background: var(--yn-paper);
  color: var(--yn-ink);
  border-radius: var(--yn-radius-dialog);
  box-shadow: var(--yn-floating-shadow);
}

body .uni-modal__bd,
body .uni-modal__btn_default {
  color: var(--yn-muted);
}

body .uni-modal__ft::after,
body .uni-modal__btn::after {
  border-color: var(--yn-line);
}

body .uni-modal__btn_primary {
  background: #CC4D00;
  /* uni.showModal injects an inline text color on H5. */
  color: #FFFFFF !important;
  font-weight: 650;
}

body .uni-modal__btn_primary:active {
  background: #AD4000;
}

body .uni-modal__textarea {
  background: var(--yn-hover);
  color: var(--yn-ink);
}

body .uni-modal__mask {
  background: var(--yn-overlay);
}

uni-app :where(a, button, input, textarea, [tabindex]):focus-visible {
  outline: 2px solid var(--yn-focus);
  outline-offset: 3px;
}
/* #endif */

button[disabled] {
  background: var(--yn-neutral);
  color: var(--yn-subtle);
}
</style>
