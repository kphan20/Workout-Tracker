'use strict';
// Actions builds pwa-release.js from the app and pinned framework before deployment.
importScripts('./pwa-release.js', './framework/pwa-worker.js');
PWAWorker.initialize({
  ...self.PWA_RELEASE,
  strategy: 'cache-first',
  offlineFallback: './index.html'
});
