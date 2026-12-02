/**
 * Is build ki pehchan — vite.config.ts build ke samay ghusata hai.
 * BUILD_ID date-based hai ("2026-12-02-1905" = 2 Dec 2026, 19:05 par
 * bana build). Settings → About me dikhta hai taaki owner phone par
 * dekh kar pakka kar sake ki naya version chal raha hai.
 */
export const BUILD_ID: string = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev';
export const APP_VERSION: string = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
export const BUILD_TIME: string = typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : '';
