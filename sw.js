'use strict';
// App-owned. Replace this file entirely for a custom worker.
importScripts('./pwa-release.js', './framework/pwa-worker.js');
PWAWorker.initialize({
  ...self.PWA_RELEASE,
  strategy: 'cache-first',
  offlineFallback: './index.html'
});
