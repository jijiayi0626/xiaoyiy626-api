import { createRouter, createWebHistory } from 'vue-router';
import HomeView from './views/HomeView.vue';
import HitokotoView from './views/HitokotoView.vue';
import AiView from './views/AiView.vue';
import CloudMailView from './views/CloudMailView.vue';
import TimelineView from './views/TimelineView.vue';
import LinkCheckView from './views/LinkCheckView.vue';
import AdminView from './views/AdminView.vue';

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior() {
    return { top: 0 };
  },
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { title: 'API 文档中心' } },
    { path: '/hitokoto', name: 'hitokoto', component: HitokotoView, meta: { title: '随机一言 API' } },
    { path: '/ai', name: 'ai', component: AiView, meta: { title: 'AI 转发 API' } },
    { path: '/cloudmail', name: 'cloudmail', component: CloudMailView, meta: { title: 'Cloud Mail API' } },
    { path: '/timeline', name: 'timeline', component: TimelineView, meta: { title: 'Timeline 图片 API' } },
    { path: '/link-check', name: 'link-check', component: LinkCheckView, meta: { title: '链接隐私检测' } },
    { path: '/admin', name: 'admin', component: AdminView, meta: { title: '后台管理' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} — xiaoyiy626 API` : 'xiaoyiy626 API';
});

export default router;
