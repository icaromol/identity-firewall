import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { initTheme } from '../../shared/theme';
import './style.css';
import App from './App.vue';

initTheme();
createApp(App).use(createPinia()).mount('#app');
