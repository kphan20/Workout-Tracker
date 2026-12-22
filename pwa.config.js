'use strict';
window.repbookStorage = PWA.storage.local();
PWA.install('./sw.js').catch(() => PWA.toast('Offline installation unavailable'));
