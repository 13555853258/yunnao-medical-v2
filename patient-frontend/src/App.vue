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
  min-height: 100%;
  color: var(--yn-teal-ink);
  background: var(--yn-canvas);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
}
button::after { border: 0; }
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
  background: var(--yn-hover);
  font-weight: 650;
}

body .uni-modal__btn_primary:active {
  background: var(--yn-neutral);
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
