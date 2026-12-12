import { createRouter, createWebHistory } from 'vue-router';
import HomeView from './views/HomeView.vue';
import HitokotoView from './views/HitokotoView.vue';
import AiView from './views/AiView.vue';
import CloudMailView from './views/CloudMailView.vue';
import TimelineView from './views/TimelineView.vue';
import LinkCheckView from './views/LinkCheckView.vue';
import AdminView from './views/AdminView.vue';
import WallpaperView from './views/WallpaperView.vue';
import PricingView from './views/PricingView.vue';
import ConsoleView from './views/ConsoleView.vue';
import QuoteDetailView from './views/QuoteDetailView.vue';
import GalleryView from './views/GalleryView.vue';

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior() {
    return { top: 0 };
  },
  routes: [
    { path: '/', name: 'home', component: HomeView, meta: { title: 'API 文档中心' } },
    { path: '/hitokoto', name: 'hitokoto', component: HitokotoView, meta: { title: '随机一言 API' } },
    { path: '/wallpaper', name: 'wallpaper', component: WallpaperView, meta: { title: '壁纸轮换 API' } },
    { path: '/gallery', name: 'gallery', component: GalleryView, meta: { title: '壁纸图库' } },
    { path: '/pricing', name: 'pricing', component: PricingView, meta: { title: '价格与套餐' } },
    { path: '/console', name: 'console', component: ConsoleView, meta: { title: '开发者控制台' } },
    { path: '/quote/:id', name: 'quote-detail', component: QuoteDetailView, meta: { title: '句子详情' } },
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
