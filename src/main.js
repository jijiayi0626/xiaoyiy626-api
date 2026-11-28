import { createApp } from 'vue';
import App from './App.vue';
import router from './router';
import { initTheme } from './composables/useTheme';
import './styles/base.css';
import './styles/components.css';
import './styles/views.css';

initTheme();

createApp(App).use(router).mount('#app');
