'use strict';
window.repbookStorage = repbookDatabase(PWA.storage.local());
PWA.install('./sw.js').catch(() => PWA.toast('Offline installation unavailable'));
