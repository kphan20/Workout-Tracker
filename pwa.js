'use strict';
window.PWA = (() => {
  const storageKey = name => name + ':' + location.pathname.replace(/index\.html$/, '');
  let timer;
  function toast(message) {
    const status = document.querySelector('#toast');
    status.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(() => { status.textContent = ''; }, 2800);
  }

  function navigation(tabs, icon = () => '') {
    const route = location.hash.slice(1);
    const page = tabs.includes(route) ? route : tabs[0];
    const nav = document.querySelector('nav');
    nav.replaceChildren(...tabs.map(id => {
      const link = document.createElement('a');
      link.href = '#' + id;
      if (id === page) {
        link.className = 'selected';
        link.setAttribute('aria-current', 'page');
      }
      link.innerHTML = icon(id);
      link.append(id[0].toUpperCase() + id.slice(1));
      return link;
    }));
    return page;
  }

  async function install() {
    if (!('serviceWorker' in navigator)) return;
    let controlled = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (controlled) location.reload();
      controlled = true;
    });
    const reg = await navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'});
    function notify() {
      if (!reg.waiting || !navigator.serviceWorker.controller) return;
      const banner = document.querySelector('aside');
      const reload = document.createElement('button');
      reload.dataset.action = 'update';
      reload.textContent = 'Reload now';
      reload.onclick = () => reg.waiting?.postMessage('activate');
      banner.replaceChildren('Update available ', reload);
      banner.hidden = false;
    }
    function watch() {
      reg.installing?.addEventListener('statechange', notify);
      notify();
    }
    watch();
    reg.addEventListener('updatefound', watch);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        reg.update().catch(() => {});
        notify();
      }
    });
  }
  install().catch(() => toast('Offline installation unavailable'));
  return {storageKey, toast, navigation};
})();
