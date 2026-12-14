import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import { ElMessage } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import App from './App.vue'
import router from './router'
import './styles.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.use(ElementPlus, { locale: zhCn })
app.config.errorHandler = (error) => {
  console.error('[UI]', error)
  ElMessage.error(error instanceof Error ? error.message : '页面加载失败')
}
router.onError(error => {
  console.error('[router]', error)
  ElMessage.error('页面资源加载失败，请刷新重试')
})
app.mount('#app')
