/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope;

// ไฟล์ของแอปถูก precache ไว้ เปิดได้แม้ออฟไลน์ (ข้อมูลจริงยังต้องต่อเน็ตเพื่อซิงก์)
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));

// อัปเดตเวอร์ชันใหม่ทันทีที่ deploy (registerType: autoUpdate)
self.addEventListener('install', () => { void self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });

// เฟส 4: push / notificationclick สำหรับ Web Push
